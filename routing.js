import { t } from './i18n.js';
import { buildProfile } from './profile.js';
import { joinParts, normalizeRoute, shapePart, splitGroups } from './route.js';

const BROUTER = 'https://brouter.de/brouter';
const profileIds = new Map();
const routed = new Map(); // finished groups, so moving one pin does not ask for the whole tour again

async function profileId(options, signal, refresh) {
  const key = JSON.stringify(options);
  if (!refresh && profileIds.has(key)) return profileIds.get(key);
  const res = await fetch(`${BROUTER}/profile`, { method: 'POST', body: buildProfile(options), signal });
  const data = await res.json();
  if (data.error || !data.profileid) throw new Error(t('Das Routing-Profil wurde abgelehnt.'));
  profileIds.set(key, data.profileid);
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

// Pins joined by a straight leg are connected here in the app; only the stretches in between go to the routing service.
export async function requestRoute({ points, direct, vehicle, allowRestricted, signal }) {
  const options = { direct, motorLegal: vehicle === 'emoto' && !allowRestricted, openTrails: vehicle === 'emoto' && allowRestricted };
  const groups = splitGroups(points);
  const routedParts = await Promise.all(groups.map((group) => (group.length > 1
    ? routeGroup(group, options, vehicle, signal)
    : { coords: [[group[0][0], group[0][1], null]], surface: [], access: [] })));
  // A group's last pin may carry a traced line that leads to the next pin.
  const parts = routedParts.flatMap((part, i) => {
    const shape = groups[i].at(-1)[2];
    return Array.isArray(shape) && shape.length && i < groups.length - 1 ? [part, shapePart(shape)] : [part];
  });
  return parts.length === 1 ? parts[0] : joinParts(parts);
}
