// Physical range estimate. Results are estimates until calibrated against real rides.
const G = 9.81, AIR = 1.2, MIN_SPEED = 5 / 3.6, CHUNK_M = 50;
const SURFACE = {
  paved: { crr: 0.015, maxKmh: 200 },
  gravel: { crr: 0.03, maxKmh: 40 },
  trail: { crr: 0.05, maxKmh: 20 },
  unknown: { crr: 0.035, maxKmh: 30 },
};

export const PRESETS = {
  light: { type: 'emoto', name: 'Leichtes E-Moto (Beispiel)', voltage: 60, ah: 40, motorW: 6000, controllerA: 200, bikeKg: 55, riderKg: 80, speedKmh: 45, cda: 0.6, riderW: 0, regen: 0.15 },
  mid: { type: 'emoto', name: 'Starkes E-Moto (Beispiel)', voltage: 72, ah: 45, motorW: 12000, controllerA: 300, bikeKg: 75, riderKg: 80, speedKmh: 55, cda: 0.65, riderW: 0, regen: 0.2 },
  emtb: { type: 'pedelec', name: 'Pedelec / E-MTB 25 km/h (Beispiel)', voltage: 36, ah: 17.5, motorW: 600, controllerA: 20, bikeKg: 24, riderKg: 80, speedKmh: 22, cda: 0.55, riderW: 90, regen: 0 },
};

function force(v, grade, crr, mass, cda) {
  const a = Math.atan(grade);
  return mass * G * (crr * Math.cos(a) + Math.sin(a)) + 0.5 * AIR * cda * v * v;
}

function chunks(route) {
  const out = [];
  let start = 0;
  const weights = {};
  for (let i = 0; i < route.surface.length; i++) {
    const d = route.cum[i + 1] - route.cum[i];
    weights[route.surface[i]] = (weights[route.surface[i]] || 0) + d;
    const length = route.cum[i + 1] - route.cum[start];
    if (length >= CHUNK_M || i === route.surface.length - 1) {
      if (length > 0) {
        const cls = Object.entries(weights).sort((a, b) => b[1] - a[1])[0][0];
        out.push({ d: length, dh: (route.coords[i + 1][2] ?? 0) - (route.coords[start][2] ?? 0), cls, at: route.cum[start] });
      }
      start = i + 1;
      for (const k of Object.keys(weights)) delete weights[k];
    }
  }
  return out;
}

// socPct: how full the battery is at the start. The lowest 10 % stay untouched as a reserve.
export function simulate(route, bike, socPct = 100) {
  const mass = bike.bikeKg + bike.riderKg;
  const peakW = Math.min(bike.motorW, bike.voltage * bike.controllerA);
  const batteryWh = bike.voltage * bike.ah;
  const startWh = batteryWh * Math.max(0, Math.min(100, socPct)) / 100;
  const usableWh = Math.max(0, startWh - batteryWh * 0.1);
  const eta = 0.8;
  let wh = 0, seconds = 0, maxGrade = 0, tooSteepM = 0, firstTooSteep = null;

  for (const c of chunks(route)) {
    const grade = Math.max(-0.45, Math.min(0.45, c.dh / c.d));
    maxGrade = Math.max(maxGrade, grade);
    const s = SURFACE[c.cls] || SURFACE.unknown;
    const target = Math.max(MIN_SPEED, Math.min(bike.speedKmh, s.maxKmh) / 3.6);
    const available = peakW * eta + bike.riderW;
    let v = target;
    if (force(v, grade, s.crr, mass, bike.cda) * v > available) {
      let lo = MIN_SPEED, hi = target;
      if (force(lo, grade, s.crr, mass, bike.cda) * lo > available) {
        v = lo;
        tooSteepM += c.d;
        firstTooSteep ??= c.at;
      } else {
        for (let i = 0; i < 25; i++) {
          const mid = (lo + hi) / 2;
          if (force(mid, grade, s.crr, mass, bike.cda) * mid > available) hi = mid; else lo = mid;
        }
        v = lo;
      }
    }
    const t = c.d / v, F = force(v, grade, s.crr, mass, bike.cda), wheelW = F * v;
    seconds += t;
    if (wheelW > 0) wh += Math.max(0, wheelW - bike.riderW) * t / eta / 3600;
    else wh += wheelW * t * bike.regen / 3600;
  }

  wh = Math.max(0, wh);
  const pessimisticWh = wh * 1.25;
  const km = route.distance / 1000;
  const verdict = tooSteepM > 0 || wh > usableWh ? 'no' : pessimisticWh > usableWh ? 'tight' : 'ok';
  return {
    wh, pessimisticWh, batteryWh, usableWh, peakW, verdict, seconds, maxGrade, tooSteepM, firstTooSteep,
    whPerKm: km ? wh / km : 0,
    remainingPct: Math.max(0, (startWh - wh) / batteryWh * 100),
    rangeKm: wh > 0 ? usableWh / (wh / km) : Infinity,
  };
}
