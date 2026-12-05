const PAVED = new Set(['asphalt', 'paved', 'concrete', 'paving_stones', 'sett', 'cobblestone']);
const ROADS = /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service)/;
const OPEN = new Set(['yes', 'permissive', 'designated']);
const CLOSED = new Set(['no', 'private', 'agricultural', 'forestry', 'delivery', 'customers', 'emergency', 'permit', 'psv', 'hov', 'military']);

export function parseTags(text = '') {
  return Object.fromEntries(text.split(/\s+/).filter((t) => t.includes('=')).map((t) => {
    const i = t.indexOf('=');
    return [t.slice(0, i), t.slice(i + 1)];
  }));
}

export function classifySurface(t) {
  if (t.surface) {
    if (PAVED.has(t.surface)) return 'paved';
    return t.highway === 'path' ? 'trail' : 'gravel';
  }
  if (ROADS.test(t.highway || '')) return 'paved';
  if (t.highway === 'track') return t.tracktype === 'grade1' ? 'paved' : 'gravel';
  if (t.highway === 'path' || t.highway === 'bridleway') return 'trail';
  return 'unknown';
}

// restricted: tagged or by way type closed to motor vehicles. check: not tagged, must be verified on site.
export function classifyAccess(t) {
  for (const key of ['motorcycle', 'motor_vehicle', 'vehicle']) {
    if (OPEN.has(t[key])) return 'open';
    if (t[key] === 'destination') return 'check';
    if (CLOSED.has(t[key])) return 'restricted';
  }
  if (CLOSED.has(t.access)) return 'restricted';
  // No ban is mapped here, but the way type is not meant for motor vehicles.
  if (['path', 'footway', 'cycleway', 'bridleway', 'pedestrian'].includes(t.highway)) return 'unmarked';
  if (t.highway === 'track') return 'check';
  return ROADS.test(t.highway || '') ? 'open' : 'check';
}

export function classifyBicycleAccess(t) {
  if (OPEN.has(t.bicycle) || ['destination', 'dismount', 'mtb'].includes(t.bicycle)) return 'open';
  if (['no', 'private', 'use_sidepath', 'permit'].includes(t.bicycle)) return 'restricted';
  if (OPEN.has(t.vehicle) || t.vehicle === 'destination') return 'open';
  if (CLOSED.has(t.vehicle) || CLOSED.has(t.access)) return 'restricted';
  return ['footway', 'pedestrian'].includes(t.highway) ? 'restricted' : 'open';
}

function haversine(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// BRouter message rows describe the way up to and including their end coordinate.
export function normalizeRoute(geojson, vehicle = 'emoto') {
  const accessOf = vehicle === 'pedelec' ? classifyBicycleAccess : classifyAccess;
  const feature = geojson?.features?.[0];
  const coords = feature?.geometry?.coordinates;
  const messages = feature?.properties?.messages;
  if (!coords?.length || !messages?.length) throw new Error('Leere Route');
  const head = messages[0];
  const [iLon, iLat, iTags] = ['Longitude', 'Latitude', 'WayTags'].map((n) => head.indexOf(n));
  const rows = messages.slice(1).map((r) => ({ lon: +r[iLon] / 1e6, lat: +r[iLat] / 1e6, tags: parseTags(r[iTags]) }));

  const cum = [0], surface = [], access = [];
  let row = 0;
  for (let i = 1; i < coords.length; i++) {
    cum.push(cum[i - 1] + haversine(coords[i - 1], coords[i]));
    const tags = rows[Math.min(row, rows.length - 1)]?.tags ?? {};
    surface.push(classifySurface(tags));
    access.push(accessOf(tags));
    const end = rows[row];
    if (end && Math.abs(end.lon - coords[i][0]) < 2e-6 && Math.abs(end.lat - coords[i][1]) < 2e-6) row++;
  }
  const totals = { surface: {}, access: {} };
  for (let i = 0; i < surface.length; i++) {
    const d = cum[i + 1] - cum[i];
    totals.surface[surface[i]] = (totals.surface[surface[i]] || 0) + d;
    totals.access[access[i]] = (totals.access[access[i]] || 0) + d;
  }
  return {
    coords: coords.map(([lon, lat, ele]) => [lon, lat, ele ?? null]),
    cum, surface, access, totals, distance: cum.at(-1),
  };
}

// Which route point belongs to which pin. The routing service inserts every pin (snapped to a way) as a route point.
function matchPins(route, points) {
  const idx = [0];
  for (let k = 1; k < points.length; k++) {
    let next = route.coords.length - 1;
    if (k < points.length - 1) {
      let best = Infinity;
      for (let i = idx[k - 1]; i < route.coords.length; i++) {
        const d = haversine(route.coords[i], points[k]);
        if (d < best) { best = d; next = i; }
        if (d < 3) break;
      }
    }
    idx.push(next);
  }
  return idx;
}

// Legs where the routed way is far longer than the straight line between two neighbouring pins.
// That usually means the map data has a gap there.
export function findDetours(route, points) {
  const idx = matchPins(route, points), out = [];
  for (let k = 1; k < points.length; k++) {
    const routed = route.cum[idx[k]] - route.cum[idx[k - 1]], beeline = haversine(route.coords[idx[k - 1]], route.coords[idx[k]]);
    if (!points[k - 1][2] && routed > 3 * beeline && routed - beeline > 250) out.push({ from: k - 1, routed, beeline });
  }
  return out;
}

// Pins that sit away from every mapped way: the route only reaches the nearest way, not the pin.
export function findFarPins(route, points, limit = 40) {
  const idx = matchPins(route, points), out = [];
  points.forEach((p, k) => {
    const d = haversine(route.coords[idx[k]], p);
    if (d > limit && !p[2] && !points[k - 1]?.[2]) out.push({ pin: k, distance: d });
  });
  return out;
}

// A pin with a third value starts a straight leg to the next pin. Everything between straight legs is routed as one group.
export function splitGroups(points) {
  const groups = [[points[0]]];
  for (let i = 1; i < points.length; i++) {
    if (points[i - 1][2]) groups.push([points[i]]); else groups.at(-1).push(points[i]);
  }
  return groups;
}

// Straight legs have no height data: fill in from the neighbours so they do not count as a drop to sea level.
function fillElevation(coords, cum) {
  const known = coords.map((c, i) => (c[2] === null ? -1 : i)).filter((i) => i >= 0);
  if (!known.length) return;
  coords.forEach((c, i) => {
    if (c[2] !== null) return;
    const before = known.findLast((k) => k < i), after = known.find((k) => k > i);
    if (before === undefined) c[2] = coords[after][2];
    else if (after === undefined) c[2] = coords[before][2];
    else c[2] = coords[before][2] + (coords[after][2] - coords[before][2]) * (cum[i] - cum[before]) / ((cum[after] - cum[before]) || 1);
  });
}

// Joins routed parts and single pins into one route. Every join is a straight leg of unknown surface.
export function joinParts(parts) {
  const coords = [], surface = [], access = [];
  for (const part of parts) {
    const first = part.coords[0];
    let skip = 0;
    if (coords.length) {
      if (haversine(coords.at(-1), first) < 1) skip = 1; else { surface.push('unknown'); access.push('check'); }
    }
    coords.push(...part.coords.slice(skip).map((c) => [...c]));
    surface.push(...part.surface); access.push(...part.access);
  }
  const cum = [0], totals = { surface: {}, access: {} };
  for (let i = 1; i < coords.length; i++) {
    const d = haversine(coords[i - 1], coords[i]);
    cum.push(cum[i - 1] + d);
    totals.surface[surface[i - 1]] = (totals.surface[surface[i - 1]] || 0) + d;
    totals.access[access[i - 1]] = (totals.access[access[i - 1]] || 0) + d;
  }
  fillElevation(coords, cum);
  return { coords, cum, surface, access, totals, distance: cum.at(-1) };
}

// Thins out a traced line (Douglas-Peucker). pts are [x, y] in any flat unit, tol in the same unit.
export function simplify(pts, tol) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length), stack = [[0, pts.length - 1]];
  keep[0] = keep[pts.length - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop(), [ax, ay] = pts[a], dx = pts[b][0] - ax, dy = pts[b][1] - ay, len = dx * dx + dy * dy;
    let worst = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const t = len ? Math.max(0, Math.min(1, ((pts[i][0] - ax) * dx + (pts[i][1] - ay) * dy) / len)) : 0;
      const d = Math.hypot(pts[i][0] - ax - t * dx, pts[i][1] - ay - t * dy);
      if (d > worst) { worst = d; at = i; }
    }
    if (worst > tol) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// A traced line between two pins, as a route part without surface or height data.
export function shapePart(shape) {
  return { coords: shape.map(([lon, lat]) => [lon, lat, null]), surface: Array(shape.length - 1).fill('unknown'), access: Array(shape.length - 1).fill('check') };
}
