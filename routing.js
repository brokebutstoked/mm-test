import { t } from './i18n.js';
import { buildProfile } from './profile.js';
import { joinParts, normalizeRoute, shapePart, splitGroups } from './route.js';
import { ATTRIBUTES, costingFor, joinLegExtras, normalizeValhalla, routeBody, spursAtStops, totalSpur, tripShape, valhallaError } from './valhalla.js';

const BROUTER = 'https://brouter.de/brouter';
const VALHALLA = 'https://valhalla1.openstreetmap.de';
const MAX_LOCATIONS = 20; // per request on the public Valhalla server
const profileIds = new Map();
const routed = new Map(); // finished groups, so moving one pin does not ask for the whole tour again

// Uploading a profile takes the slow server up to a minute, so the answer is kept across app starts.
// If the server has forgotten it, routeGroup asks again with refresh.
const PROFILES = 'motomaps.brouterProfiles';
function storedProfiles() { try { return JSON.parse(localStorage.getItem(PROFILES)) || {}; } catch { return {}; } }
async function profileId(options, signal, refresh) {
  const text = buildProfile(options);
  if (!refresh && profileIds.has(text)) return profileIds.get(text);
  const stored = refresh ? null : storedProfiles()[text];
  if (stored) { profileIds.set(text, stored); return stored; }
  const res = await fetch(`${BROUTER}/profile`, { method: 'POST', body: text, signal });
  const data = await res.json();
  if (data.error || !data.profileid) throw new Error(t('Das Routing-Profil wurde abgelehnt.'));
  profileIds.set(text, data.profileid);
  try { localStorage.setItem(PROFILES, JSON.stringify({ ...storedProfiles(), [text]: data.profileid })); } catch { /* kept for this visit */ }
  return data.profileid;
}

// Waits, but stops at once when the request is no longer wanted.
const wait = (ms, signal) => new Promise((resolve, reject) => {
  const id = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(id); reject(new DOMException('aborted', 'AbortError')); }, { once: true });
});
export const isBusy = (status, text) => status === 429 || status === 503 || /watchdog|overload|too many|busy/i.test(text);

async function routeGroup(group, options, vehicle, signal, refresh = false, attempt = 0) {
  const id = await profileId(options, signal, refresh);
  const lonlats = group.map(([lon, lat]) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join('|');
  const key = `${JSON.stringify(options)}|${vehicle}|${lonlats}`;
  if (routed.has(key)) return routed.get(key);
  const url = `${BROUTER}?lonlats=${encodeURIComponent(lonlats)}&profile=${encodeURIComponent(id)}&alternativeidx=0&format=geojson`;
  const res = await fetch(url, { signal });
  const text = await res.text();
  if (!res.ok || !text.trimStart().startsWith('{')) {
    if (!refresh && /profile/i.test(text)) return routeGroup(group, options, vehicle, signal, true, attempt);
    // The free public server sheds load at busy times. Two calm retries usually get through.
    if (isBusy(res.status, text)) {
      if (attempt < 2) { await wait(2000 * (attempt + 1), signal); return routeGroup(group, options, vehicle, signal, refresh, attempt + 1); }
      throw new Error(t('Der Routing-Dienst ist gerade überlastet. Versuch es gleich noch einmal.'));
    }
    if (/island|not.*found|position/i.test(text)) throw Object.assign(new Error(t('Route nicht möglich. Liegen alle Punkte nahe an einem verbundenen Weg?')), { noWay: true });
    throw new Error(t('Der Routing-Dienst antwortet gerade nicht.'));
  }
  const part = normalizeRoute(JSON.parse(text), vehicle);
  if (routed.size > 200) routed.clear();
  routed.set(key, part);
  return part;
}

// The surface of one leg. Kept per leg, so after moving a pin only the changed legs are asked for again.
const legCache = new Map();
async function legEdges(line, costing, o, signal, attempt = 0) {
  const key = `${costing}|${JSON.stringify(o)}|${line}`;
  if (legCache.has(key)) return legCache.get(key);
  let answer = null;
  try {
    answer = await post('trace_attributes', { encoded_polyline: line, shape_match: 'edge_walk', costing, costing_options: { [costing]: o }, filters: { attributes: ATTRIBUTES, action: 'include' } }, signal);
  } catch (e) { if (e.name === 'AbortError') throw e; }
  // The free server holds back quick bursts; one calm retry usually gets through.
  if ((!answer || answer.res.status === 429 || answer.res.status >= 500) && attempt < 2) {
    await wait(1000 * (attempt + 1), signal);
    return legEdges(line, costing, o, signal, attempt + 1);
  }
  const edges = answer?.res.ok ? answer.json?.edges ?? null : null;
  if (edges) { if (legCache.size > 400) legCache.clear(); legCache.set(key, edges); }
  return edges;
}
// Runs tasks with at most n at the same time, to be gentle with the free server.
async function limited(tasks, n) {
  const out = Array(tasks.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, tasks.length) }, async () => {
    while (next < tasks.length) { const i = next++; out[i] = await tasks[i](); }
  }));
  return out;
}

// Fast routing for everyday use. Heights come with the route; the surface comes in one quick extra request per leg.
// If that fails the route is still shown, just without the surface.
async function post(path, body, signal) {
  // Sent as plain text so the browser needs no extra permission round trip first.
  const res = await fetch(`${VALHALLA}/${path}`, { method: 'POST', body: JSON.stringify(body), signal });
  let json = null;
  try { json = await res.json(); } catch { /* not JSON */ }
  return { res, json };
}
async function valhallaGroup(group, options, vehicle, signal, attempt = 0) {
  const key = `v|${JSON.stringify(options)}|${vehicle}|${group.map(([lon, lat]) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join('|')}`;
  if (routed.has(key)) return routed.get(key);
  const { res, json } = await post('route', routeBody(group, { ...options, vehicle }), signal);
  if (!res.ok || !json?.trip) {
    const why = valhallaError(res.status, json);
    if (why.busy) {
      if (attempt < 2) { await wait(1500 * (attempt + 1), signal); return valhallaGroup(group, options, vehicle, signal, attempt + 1); }
      throw new Error(t('Der Routing-Dienst ist gerade überlastet. Versuch es gleich noch einmal.'));
    }
    if (why.near) throw Object.assign(new Error(t('Ein Punkt liegt zu weit weg von jedem Weg. Setz ihn näher an einen Weg oder verbinde ihn direkt.')), { noWay: true });
    if (why.noWay) throw Object.assign(new Error(t('Route nicht möglich. Liegen alle Punkte nahe an einem verbundenen Weg?')), { noWay: true });
    if (why.tooFar) throw new Error(t('Die Punkte liegen zu weit auseinander. Setz Zwischenpunkte.'));
    throw new Error(t('Der Routing-Dienst antwortet gerade nicht.'));
  }
  let shape = tripShape(json.trip);
  // A pin next to the route makes it pop in and turn back. Then ask once more without turning at those pins,
  // so the route rides on along the way the pin sits on. The answer with less back and forth wins.
  const spurs = spursAtStops(shape);
  if (spurs.size) {
    const again = await post('route', routeBody(group, { ...options, vehicle }, new Set(spurs.keys())), signal).catch((e) => { if (e.name === 'AbortError') throw e; return null; });
    if (again?.res.ok && again.json?.trip) {
      const other = tripShape(again.json.trip);
      if (totalSpur(other.coords) < totalSpur(shape.coords) - 10) shape = other;
    }
  }
  const { costing, options: o } = costingFor({ ...options, vehicle });
  const legEdgeLists = await limited(shape.legs.map((leg) => () => legEdges(leg.shape, costing, o, signal)), 6);
  const extras = shape.legs.map((leg, i) => ({ edges: legEdgeLists[i], heights: leg.heights }));
  const { edges, heights } = joinLegExtras(shape, extras);
  const part = normalizeValhalla(shape, edges, heights, { vehicle, motorLegal: options.motorLegal });
  // A route with a missing surface or height is shown, but asked for again on the next change.
  if (extras.every((x) => x.edges && x.heights)) { if (routed.size > 200) routed.clear(); routed.set(key, part); }
  return part;
}
// The public server takes at most 20 points per request: longer groups go in pieces that share their end points.
function chunks(group) {
  const out = [];
  for (let i = 0; i < group.length - 1; i += MAX_LOCATIONS - 1) out.push(group.slice(i, i + MAX_LOCATIONS));
  return out;
}

// Pins joined by a straight leg are connected here in the app; only the stretches in between go to the routing service.
// Asphalt or gravel switched off: the slower BRouter service, whose profile can weigh the kinds of way.
// Otherwise the fast Valhalla service.
export async function requestRoute({ points, direct, vehicle, allowRestricted, avoidPaved = false, avoidUnpaved = false, signal }) {
  const options = { direct, motorLegal: vehicle === 'emoto' && !allowRestricted, openTrails: vehicle === 'emoto' && allowRestricted };
  const routeOne = avoidPaved || avoidUnpaved
    ? (group) => routeGroup(group, { ...options, avoidPaved, avoidUnpaved }, vehicle, signal)
    : async (group) => {
      const parts = await Promise.all(chunks(group).map((c) => valhallaGroup(c, options, vehicle, signal)));
      return parts.length === 1 ? parts[0] : joinParts(parts);
    };
  const groups = splitGroups(points);
  const routedParts = await Promise.all(groups.map((group) => (group.length > 1
    ? routeOne(group)
    : { coords: [[group[0][0], group[0][1], null]], surface: [], access: [] })));
  // A group's last pin may carry a traced line that leads to the next pin.
  const parts = routedParts.flatMap((part, i) => {
    const shape = groups[i].at(-1)[2];
    return Array.isArray(shape) && shape.length && i < groups.length - 1 ? [part, shapePart(shape)] : [part];
  });
  return parts.length === 1 ? parts[0] : joinParts(parts);
}
