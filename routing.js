import { buildProfile } from './profile.js';
import { normalizeRoute } from './route.js';

const BROUTER = 'https://brouter.de/brouter';
const profileIds = new Map();

async function profileId(options, signal, refresh) {
  const key = JSON.stringify(options);
  if (!refresh && profileIds.has(key)) return profileIds.get(key);
  const res = await fetch(`${BROUTER}/profile`, { method: 'POST', body: buildProfile(options), signal });
  const data = await res.json();
  if (data.error || !data.profileid) throw new Error('Das Routing-Profil wurde abgelehnt.');
  profileIds.set(key, data.profileid);
  return data.profileid;
}

export async function requestRoute({ points, direct, vehicle, allowRestricted, signal }, refresh = false) {
  const motorLegal = vehicle === 'emoto' && !allowRestricted;
  const openTrails = vehicle === 'emoto' && allowRestricted;
  const id = await profileId({ direct, motorLegal, openTrails }, signal, refresh);
  const lonlats = points.map(([lon, lat]) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join('|');
  // A pin with a third value starts a straight-line leg to the next pin (bridges a gap in the map data).
  const straight = points.map((p, i) => (p[2] && i < points.length - 1 ? i : -1)).filter((i) => i >= 0);
  const url = `${BROUTER}?lonlats=${encodeURIComponent(lonlats)}&profile=${encodeURIComponent(id)}&alternativeidx=0&format=geojson${straight.length ? `&straight=${straight.join(',')}` : ''}`;
  const res = await fetch(url, { signal });
  const text = await res.text();
  if (!res.ok || !text.trimStart().startsWith('{')) {
    if (!refresh && /profile/i.test(text)) return requestRoute({ points, direct, vehicle, allowRestricted, signal }, true);
    if (/island|not.*found|position/i.test(text)) throw new Error('Route nicht möglich. Liegen alle Punkte nahe an einem verbundenen Weg?');
    throw new Error('Der Routing-Dienst antwortet gerade nicht.');
  }
  return normalizeRoute(JSON.parse(text), vehicle);
}
