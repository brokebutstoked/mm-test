// MotoCheck: acceleration and distance timing from GPS speed samples. Pure logic, no DOM.
// A sample is { t: seconds, v: metres per second }.
export const STILL = 0.8;   // below this the bike counts as standing (GPS noise at rest)
export const LAUNCH = 1.5;  // crossing this starts a run
const MILE = 1609.344, MPH = 0.44704;

// Both unit systems are always measured, so saved runs can be compared in either one.
export const METRICS = {
  kmh: {
    unit: 'km/h', perMs: 3.6,
    speeds: [25, 50, 75, 100].map((n) => ({ key: `k${n}`, label: `0–${n}`, v: n / 3.6 })),
    dists: [[100, '100 m'], [500, '500 m'], [1000, '1 km']].map(([m, label]) => ({ key: `d${m}`, label, m })),
  },
  mph: {
    unit: 'mph', perMs: 1 / MPH,
    speeds: [15, 30, 45, 60].map((n) => ({ key: `m${n}`, label: `0–${n}`, v: n * MPH })),
    dists: [[8, '⅛ mi'], [4, '¼ mi'], [2, '½ mi']].map(([div, label]) => ({ key: `i${div}`, label, m: MILE / div })),
  },
};
const ALL_SPEEDS = [...METRICS.kmh.speeds, ...METRICS.mph.speeds];
const ALL_DISTS = [...METRICS.kmh.dists, ...METRICS.mph.dists];

// Speed is treated as linear between two samples. Times are seconds since launch.
export function analyze(samples) {
  let i = 1;
  while (i < samples.length && !(samples[i].v >= LAUNCH && samples[i - 1].v < LAUNCH)) i++;
  if (i >= samples.length) return { started: false };

  // The launch happened somewhere between the last standing sample and the first moving one.
  // Extend the acceleration of the next interval backwards to find where speed was zero.
  const first = samples[i], before = samples[i - 1], next = samples[i + 1];
  let t0 = before.t;
  if (next) {
    const a = (next.v - first.v) / (next.t - first.t);
    if (a > 0.2) t0 = Math.max(before.t, first.t - first.v / a);
  }

  const times = {};
  let dist = 0, vmax = 0, done = false, a = { t: t0, v: 0 }, end = first;
  for (let j = i; j < samples.length; j++) {
    const b = samples[j], dt = b.t - a.t;
    if (dt > 0) {
      const acc = (b.v - a.v) / dt;
      for (const s of ALL_SPEEDS) {
        if (times[s.key] === undefined && a.v < s.v && b.v >= s.v) times[s.key] = a.t + (s.v - a.v) / acc - t0;
      }
      const segment = (a.v + b.v) / 2 * dt;
      for (const d of ALL_DISTS) {
        if (times[d.key] !== undefined || dist + segment < d.m) continue;
        const need = d.m - dist;
        const tau = Math.abs(acc) < 1e-9 ? need / a.v : (-a.v + Math.sqrt(a.v * a.v + 2 * acc * need)) / acc;
        times[d.key] = a.t + tau - t0;
      }
      dist += segment;
    }
    vmax = Math.max(vmax, b.v);
    a = b; end = b;
    const complete = ALL_SPEEDS.every((s) => times[s.key] !== undefined) && ALL_DISTS.every((d) => times[d.key] !== undefined);
    if (complete || (b.v < STILL && b.t - t0 > 3)) { done = true; break; }
  }
  return { started: true, done, t0, times, dist, vmax, elapsed: end.t - t0 };
}

// The speed curve of a finished run for the diagram: [seconds since launch, m/s], thinned out to at most `max` points.
export function curve(samples, t0, elapsed, max = 120) {
  const pts = [[0, 0], ...samples.filter((s) => s.t > t0 && s.t <= t0 + elapsed + 1e-6).map((s) => [s.t - t0, s.v])];
  const step = Math.ceil(pts.length / max);
  return pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map(([t, v]) => [Math.round(t * 100) / 100, Math.round(v * 100) / 100]);
}
