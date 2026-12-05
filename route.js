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

// Legs where the routed way is far longer than the straight line between two neighbouring pins.
// That usually means the map data has a gap there. The service inserts every pin as a route point.
export function findDetours(route, points) {
  const out = [];
  let at = 0;
  for (let k = 1; k < points.length; k++) {
    let next = route.coords.length - 1;
    if (k < points.length - 1) {
      let best = Infinity;
      for (let i = at; i < route.coords.length; i++) {
        const d = haversine(route.coords[i], points[k]);
        if (d < best) { best = d; next = i; }
        if (d < 3) break;
      }
    }
    const routed = route.cum[next] - route.cum[at], beeline = haversine(route.coords[at], route.coords[next]);
    if (!points[k - 1][2] && routed > 3 * beeline && routed - beeline > 250) out.push({ from: k - 1, routed, beeline });
    at = next;
  }
  return out;
}
