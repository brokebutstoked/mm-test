// A route travels inside a link as ?r=…: the pins, the hand-drawn legs and the routing options.
// The receiving phone calculates the same route from them. Pure logic, no DOM.
const VEHICLES = ['emoto', 'pedelec'], SCALE = 1e5, MAX_PINS = 150, MAX_SHAPE = 400, VERSION = 1;

function toBase64Url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64Url(text) {
  const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

// Flags byte: 1 direct, 2 own risk, 4 and 8 vehicle, 16 no asphalt, 32 no gravel.
export function encodeTrip({ points, direct, risk, vehicle, avoidPaved = false, avoidUnpaved = false }) {
  const out = [VERSION, (direct ? 1 : 0) | (risk ? 2 : 0) | (Math.max(0, VEHICLES.indexOf(vehicle)) << 2) | (avoidPaved ? 16 : 0) | (avoidUnpaved ? 32 : 0)];
  const num = (n) => { while (n >= 128) { out.push(n % 128 + 128); n = Math.floor(n / 128); } out.push(n); };
  const signed = (n) => num(n < 0 ? -2 * n - 1 : 2 * n);
  let lat = 0, lon = 0;
  // Each position is stored as the step from the one before, which keeps the link short.
  const pos = (p) => {
    const la = Math.round(p[1] * SCALE), lo = Math.round(p[0] * SCALE);
    signed(la - lat); signed(lo - lon); lat = la; lon = lo;
  };
  for (const p of points) {
    pos(p);
    const shape = Array.isArray(p[2]) ? p[2] : null;
    num(shape ? shape.length + 2 : p[2] ? 1 : 0); // 0 follows the ways, 1 straight line, otherwise a traced line
    if (shape) shape.forEach(pos);
  }
  return toBase64Url(out);
}

// Returns null for anything that is not a complete, plausible route.
export function decodeTrip(text) {
  let bytes;
  try { bytes = fromBase64Url(String(text)); } catch { return null; }
  if (bytes.length < 4 || bytes[0] !== VERSION) return null;
  const flags = bytes[1], vehicle = VEHICLES[(flags >> 2) & 3];
  if (flags >= 64) return null; // made by a newer version
  if (!vehicle) return null;
  let at = 2, lat = 0, lon = 0, bad = false;
  const num = () => {
    let n = 0, mul = 1;
    for (let k = 0; k < 6; k++) {
      if (at >= bytes.length) { bad = true; return 0; }
      const b = bytes[at++];
      n += (b % 128) * mul; mul *= 128;
      if (b < 128) return n;
    }
    bad = true; return 0;
  };
  const signed = () => { const n = num(); return n % 2 ? -(n + 1) / 2 : n / 2; };
  const pos = () => {
    lat += signed(); lon += signed();
    if (Math.abs(lat) > 90 * SCALE || Math.abs(lon) > 180 * SCALE) bad = true;
    return [lon / SCALE, lat / SCALE];
  };
  const points = [];
  while (at < bytes.length && !bad) {
    if (points.length >= MAX_PINS) return null;
    const p = pos(), kind = num();
    if (kind === 1) p.push(true);
    else if (kind >= 2) {
      if (kind - 2 > MAX_SHAPE) return null;
      const shape = [];
      for (let k = 0; k < kind - 2 && !bad; k++) shape.push(pos());
      p.push(shape.length ? shape : true);
    }
    points.push(p);
  }
  if (bad || points.length < 2) return null;
  points.at(-1).length = 2; // the last pin has no leg after it
  return { points, direct: Boolean(flags & 1), avoidPaved: Boolean(flags & 16), avoidUnpaved: Boolean(flags & 32), risk: Boolean(flags & 2) && vehicle === 'emoto', vehicle };
}

// Accepts a whole link or just the part after "r=".
export function tripFromText(text) {
  const s = String(text ?? '').trim(), m = s.match(/[?&]r=([\w-]+)/);
  return decodeTrip(m ? m[1] : s);
}
