// Valhalla routing (the free FOSSGIS server for OpenStreetMap): fast, answers in about a second.
// Pure helpers to build requests and turn answers into the app's route format. No DOM, no network.

import { fillElevation } from './route.js';

// Encoded polylines with 6 decimals, as Valhalla sends and accepts them.
export function decodePolyline6(text) {
  const out = [];
  let i = 0, lat = 0, lon = 0;
  const next = () => {
    let result = 0, shift = 0, b;
    do { b = text.charCodeAt(i++) - 63; result |= (b & 31) << shift; shift += 5; } while (b >= 32);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < text.length) { lat += next(); lon += next(); out.push([lon / 1e6, lat / 1e6]); }
  return out;
}
export function encodePolyline6(coords) {
  let out = '', lat = 0, lon = 0;
  const put = (n) => {
    let v = n < 0 ? ~(n << 1) : n << 1;
    while (v >= 32) { out += String.fromCharCode((32 | (v & 31)) + 63); v >>>= 5; }
    out += String.fromCharCode(v + 63);
  };
  for (const [lo, la] of coords) {
    const a = Math.round(la * 1e6), o = Math.round(lo * 1e6);
    put(a - lat); put(o - lon); lat = a; lon = o;
  }
  return out;
}

// Which way profile fits the vehicle and the ways the rider allowed.
// E-moto, legal ways only: the motorcycle profile keeps to ways open to motor vehicles.
// E-moto at own risk, and pedelec: the mountain bike profile, which also takes tracks and paths.
// Valhalla cannot be told to leave out asphalt or gravel (exclude_unpaved had no effect on the public server,
// tested 2026-12-28), so those choices go to BRouter instead (see routing.js).
export function costingFor({ direct, motorLegal, vehicle }) {
  if (vehicle === 'emoto' && motorLegal) return { costing: 'motorcycle', options: { use_highways: 0, use_tolls: 0.5, use_trails: 1, shortest: Boolean(direct) } };
  return { costing: 'bicycle', options: { bicycle_type: 'Mountain', use_roads: vehicle === 'emoto' ? 0.3 : 0.5, avoid_bad_surfaces: 0, cycling_speed: 25, shortest: Boolean(direct) } };
}

const ELEVATION_STEP = 30; // metres between two height values

// Heights sampled every `step` metres along a leg, spread onto the leg's points by their distance.
export function pointHeights(pts, elevation, step = ELEVATION_STEP) {
  if (!Array.isArray(elevation) || !elevation.length) return null;
  let along = 0;
  return pts.map((p, j) => {
    if (j) along += haversine(pts[j - 1], p);
    const x = Math.min(along / step, elevation.length - 1), k = Math.floor(x), f = x - k;
    const a = elevation[k], b = elevation[Math.min(k + 1, elevation.length - 1)];
    if (!Number.isFinite(a)) return Number.isFinite(b) ? b : null;
    return Number.isFinite(b) ? a + (b - a) * f : a;
  });
}

// through: pins (by index) where the route must not turn around, so it rides on instead of in and back out.
export function routeBody(group, options, through = new Set()) {
  const { costing, options: o } = costingFor(options);
  return {
    locations: group.map(([lon, lat], i) => ({ lon, lat, type: through.has(i) ? 'break_through' : 'break' })),
    costing, costing_options: { [costing]: o },
    directions_type: 'maneuvers', units: 'kilometers',
    elevation_interval: ELEVATION_STEP, // heights come along with the route, no extra request
  };
}
export const ATTRIBUTES = ['edge.surface', 'edge.use', 'edge.begin_shape_index', 'edge.end_shape_index'];

const TRAIL_USE = new Set(['path', 'footway', 'cycleway', 'bridleway', 'pedestrian', 'mountain_bike', 'sidewalk', 'steps', 'pedestrian_crossing']);
function surfaceOf(edge) {
  if (!edge?.surface) return 'unknown';
  if (/^paved/.test(edge.surface)) return 'paved';
  if (edge.surface === 'path' || edge.surface === 'impassable' || TRAIL_USE.has(edge.use)) return 'trail';
  return 'gravel';
}
function kindOf(surface, edge) {
  if (surface === 'paved') return 'asphalt';
  if (surface === 'trail') return 'pfad';
  if (surface === 'gravel') return edge.use === 'track' ? 'feldweg' : 'dirt';
  return 'unknown';
}
// The motorcycle profile only uses ways open to motor vehicles; tracks are still worth a look at the signs.
// The bike profile also takes paths, which are not meant for motor vehicles.
function accessOf(edge, vehicle, motorLegal) {
  if (vehicle === 'pedelec') return 'open';
  if (!edge) return 'check';
  if (TRAIL_USE.has(edge.use)) return motorLegal ? 'check' : 'unmarked';
  return edge.use === 'track' ? 'check' : 'open';
}

// Valhalla manoeuvre types as the turn commands the navigation knows (see nav.js).
const TURN = { 9: 6, 10: 5, 11: 7, 12: 15, 13: 10, 14: 4, 15: 2, 16: 3, 18: 9, 19: 8, 20: 9, 21: 8, 23: 9, 24: 8, 37: 9, 38: 8 };

function haversine(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// The legs of a trip as one line, with each manoeuvre's position on it.
// legs: where each leg's own points sit on that line (point j of a leg is point offset + j of the line).
export function tripShape(trip) {
  const coords = [], maneuvers = [], legs = [];
  for (const leg of trip?.legs ?? []) {
    const pts = decodePolyline6(leg.shape ?? '');
    const skip = coords.length && pts.length && haversine(coords.at(-1), pts[0]) < 0.5 ? 1 : 0;
    const offset = coords.length - skip;
    for (const m of leg.maneuvers ?? []) maneuvers.push({ ...m, at: m.begin_shape_index + offset });
    legs.push({ shape: leg.shape ?? '', offset, count: pts.length, heights: pointHeights(pts, leg.elevation, leg.elevation_interval ?? ELEVATION_STEP) });
    coords.push(...pts.slice(skip));
  }
  return { coords, maneuvers, legs };
}

// Surface and height come per leg (the service cannot match a line that turns around at a stop).
// extras[i] = { edges, heights } for leg i, either may be null. Returns them on the joined line.
export function joinLegExtras(shape, extras) {
  const edges = [], heights = Array(shape.coords.length).fill(null);
  shape.legs.forEach((leg, i) => {
    for (const e of extras[i]?.edges ?? []) edges.push({ ...e, begin_shape_index: e.begin_shape_index + leg.offset, end_shape_index: e.end_shape_index + leg.offset });
    const h = extras[i]?.heights;
    if (Array.isArray(h) && h.length === leg.count) h.forEach((v, j) => { if (Number.isFinite(v)) heights[leg.offset + j] = v; });
  });
  return { edges, heights };
}

// Out and back: how far the route runs along the same line on both sides of point `at`.
export function spurLength(coords, at) {
  let len = 0;
  for (let k = 1; at - k >= 0 && at + k < coords.length && haversine(coords[at - k], coords[at + k]) < 5; k++) len += haversine(coords[at - k], coords[at - k + 1]);
  return len;
}
// All back and forth on a line, in metres.
export function totalSpur(coords) {
  let sum = 0;
  for (let i = 1; i < coords.length - 1; i++) if (haversine(coords[i - 1], coords[i + 1]) < 3) sum += spurLength(coords, i);
  return sum;
}
// Stops (pin indexes of the group) where the route only pops in and turns back, longer than `min` metres.
export function spursAtStops(shape, min = 30) {
  const out = new Map();
  shape.legs.forEach((leg, i) => { if (i > 0) { const len = spurLength(shape.coords, leg.offset); if (len > min) out.set(i, len); } });
  return out;
}

// trip: Valhalla's answer. edges: from trace_attributes (may be missing). heights: one per shape point (may be missing).
export function normalizeValhalla({ coords: line, maneuvers }, edges, heights, { vehicle = 'emoto', motorLegal = true } = {}) {
  if (line.length < 2) throw new Error('Leere Route');
  const bySegment = Array(line.length - 1).fill(null);
  for (const e of edges ?? []) {
    for (let i = Math.max(0, e.begin_shape_index); i < Math.min(e.end_shape_index, bySegment.length); i++) bySegment[i] = e;
  }
  const coords = line.map(([lon, lat], i) => [lon, lat, Number.isFinite(heights?.[i]) ? heights[i] : null]);
  const cum = [0], surface = [], access = [], kind = [], totals = { surface: {}, access: {} };
  for (let i = 1; i < coords.length; i++) {
    const d = haversine(coords[i - 1], coords[i]), e = bySegment[i - 1];
    cum.push(cum[i - 1] + d);
    const s = surfaceOf(e), a = accessOf(e, vehicle, motorLegal);
    surface.push(s); kind.push(kindOf(s, e)); access.push(a);
    totals.surface[s] = (totals.surface[s] || 0) + d;
    totals.access[a] = (totals.access[a] || 0) + d;
  }
  fillElevation(coords, cum); // a leg without heights takes them from its neighbours
  const hints = [];
  for (const m of maneuvers) {
    if (!(m.at > 0 && m.at < coords.length - 1)) continue;
    if (m.type === 26) hints.push({ index: m.at, cmd: 13, exit: m.roundabout_exit_count ?? 0, angle: 0 });
    else if (TURN[m.type]) hints.push({ index: m.at, cmd: TURN[m.type], exit: 0, angle: 0 });
  }
  return { coords, cum, surface, access, kind, totals, distance: cum.at(-1), hints };
}

// Error codes: 171 no way near a point, 442 no connection, 154/155 too far apart.
export function valhallaError(status, json) {
  const code = json?.error_code;
  if (status === 429 || status >= 500) return { busy: true };
  if (code === 171) return { noWay: true, near: true };
  if (code === 442 || code === 443) return { noWay: true };
  if (code === 154 || code === 155) return { tooFar: true };
  return {};
}
