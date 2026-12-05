// Places on the map: public points of interest from OpenStreetMap and the rider's own spots.
const $ = (id) => document.getElementById(id);
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const PREFS = 'motomaps.places', SPOTS = 'motomaps.spots', MIN_ZOOM = 12, MAX_SPOTS = 200;

const CATS = {
  food: { label: 'Cafés & Restaurants', icon: '☕', color: '#b5651d', filter: '["amenity"~"^(cafe|restaurant|fast_food|pub|bar)$"]' },
  fuel: { label: 'Tankstellen', icon: '⛽', color: '#d6483b', filter: '["amenity"="fuel"]' },
  charge: { label: 'Ladestationen', icon: '⚡', color: '#3fae6a', filter: '["amenity"="charging_station"]' },
  shop: { label: 'Supermärkte', icon: '🛒', color: '#2f8cff', filter: '["shop"~"^(supermarket|convenience)$"]' },
  view: { label: 'Aussichtspunkte', icon: '🔭', color: '#8a5cd0', filter: '["tourism"="viewpoint"]' },
};
const KINDS = { cafe: 'Café', restaurant: 'Restaurant', fast_food: 'Imbiss', pub: 'Kneipe', bar: 'Bar', fuel: 'Tankstelle', charging_station: 'Ladestation', supermarket: 'Supermarkt', convenience: 'Kleiner Laden', viewpoint: 'Aussichtspunkt' };
const SPOT_TYPES = { hill: ['⛰️', 'Hillclimb'], view: ['🔭', 'Aussicht'], track: ['🏁', 'Strecke'], meet: ['📍', 'Treffpunkt'], warn: ['⚠️', 'Achtung'], other: ['⭐', 'Sonstiges'] };

function categoryOf(tags) {
  if (tags.amenity === 'fuel') return 'fuel';
  if (tags.amenity === 'charging_station') return 'charge';
  if (tags.tourism === 'viewpoint') return 'view';
  if (tags.shop) return 'shop';
  return 'food';
}

// Overpass answer -> plain list. Names come from strangers and are only ever used as text.
export function parsePlaces(json) {
  const seen = new Set(), out = [];
  for (const el of json?.elements ?? []) {
    const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon, tags = el.tags ?? {};
    const id = `${el.type}/${el.id}`;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || seen.has(id)) continue;
    seen.add(id);
    const kind = KINDS[tags.amenity] || KINDS[tags.shop] || KINDS[tags.tourism] || 'Ort';
    out.push({ id, lat, lon, cat: categoryOf(tags), kind, name: String(tags.name || kind).slice(0, 80), hours: tags.opening_hours ? String(tags.opening_hours).slice(0, 120) : '' });
  }
  return out;
}

// A spot travels in a link as ?spot=lat,lon,type,name
export function spotToQuery(s) { return `${s.lat.toFixed(5)},${s.lon.toFixed(5)},${s.type},${encodeURIComponent(s.name)}`; }
export function spotFromQuery(text) {
  const parts = String(text || '').split(',');
  if (parts.length < 4) return null;
  const lat = Number(parts[0]), lon = Number(parts[1]), type = parts[2];
  let name = parts.slice(3).join(',');
  try { name = decodeURIComponent(name); } catch { /* keep as typed */ }
  name = name.trim().slice(0, 40);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || !SPOT_TYPES[type] || !name) return null;
  return { lat, lon, type, name };
}

export function initPlaces(map, { addRoutePin }) {
  const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
  const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* optional */ } };
  const saved = load(PREFS, {});
  const prefs = { cats: Array.isArray(saved.cats) ? saved.cats.filter((c) => CATS[c]) : [], spots: saved.spots !== false };
  let spots = (Array.isArray(load(SPOTS, [])) ? load(SPOTS, []) : []).filter((s) => s && Number.isFinite(s.lat) && Number.isFinite(s.lon) && SPOT_TYPES[s.type] && typeof s.name === 'string');
  const poiLayer = L.layerGroup().addTo(map), spotLayer = L.layerGroup();
  let fetched = null, places = [], request = null, timer = null, placing = false;
  const failedAt = {};

  const note = (text) => { $('places-note').textContent = text; };
  const icon = (symbol, color, cls) => L.divIcon({ className: '', html: `<div class="${cls}" style="border-color:${color}">${symbol}</div>`, iconSize: cls === 'spot' ? [34, 34] : [26, 26], iconAnchor: cls === 'spot' ? [17, 17] : [13, 13] });
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
  const button = (text, onClick, cls) => { const b = el('button', text, cls); b.type = 'button'; b.addEventListener('click', onClick); return b; };

  function drawPlaces() {
    poiLayer.clearLayers();
    for (const p of places) {
      if (!prefs.cats.includes(p.cat)) continue;
      const c = CATS[p.cat], box = el('div', '', 'place-pop');
      box.append(el('strong', p.name), el('span', p.kind));
      if (p.hours) box.append(el('span', `Geöffnet: ${p.hours}`));
      box.append(button('Als Routenpunkt setzen', () => { map.closePopup(); addRoutePin(p.lon, p.lat); }));
      L.marker([p.lat, p.lon], { icon: icon(c.icon, c.color, 'poi'), title: p.name }).bindPopup(box).addTo(poiLayer);
    }
  }

  async function refresh() {
    if (!prefs.cats.length) { request?.abort(); places = []; fetched = null; drawPlaces(); return note(''); }
    if (map.getZoom() < MIN_ZOOM) { poiLayer.clearLayers(); return note('Zoome näher heran, um Orte zu sehen.'); }
    drawPlaces();
    // What is already loaded is enough when it covers this view and every ticked category.
    if (fetched && prefs.cats.every((c) => fetched.cats.includes(c)) && fetched.bounds.contains(map.getBounds())) return note('');
    request?.abort();
    const mine = request = new AbortController(), bounds = map.getBounds().pad(0.4);
    const box = `(${bounds.getSouth().toFixed(5)},${bounds.getWest().toFixed(5)},${bounds.getNorth().toFixed(5)},${bounds.getEast().toFixed(5)})`;
    const cats = [...prefs.cats];
    const query = `[out:json][timeout:20];(${prefs.cats.map((c) => `nwr${CATS[c].filter}${box};`).join('')});out center 400;`;
    note('Orte werden geladen …');
    // A server that just failed is skipped for five minutes, unless none is left.
    const fresh = OVERPASS.filter((u) => !(Date.now() - (failedAt[u] || 0) < 300000));
    for (const url of fresh.length ? fresh : OVERPASS) {
      // These are free volunteer servers: give each a few seconds, then try the next one.
      const attempt = new AbortController(), stop = () => attempt.abort(), timeout = setTimeout(stop, 9000);
      mine.signal.addEventListener('abort', stop);
      try {
        const res = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: query }), signal: attempt.signal });
        if (!res.ok) { failedAt[url] = Date.now(); continue; }
        const found = parsePlaces(await res.json());
        if (mine.signal.aborted) return;
        places = found;
        fetched = { cats, bounds };
        drawPlaces();
        return note(places.length >= 400 ? 'Sehr viele Orte hier. Zoome näher heran, um alle zu sehen.' : places.length ? '' : 'Keine passenden Orte in diesem Ausschnitt eingetragen.');
      } catch {
        if (mine.signal.aborted) return;
        failedAt[url] = Date.now();
      } finally {
        clearTimeout(timeout);
        mine.signal.removeEventListener('abort', stop);
      }
    }
    if (request === mine) note('Die Orte konnten gerade nicht geladen werden. Verschiebe die Karte, um es erneut zu versuchen.');
  }
  const refreshSoon = () => { clearTimeout(timer); timer = setTimeout(refresh, 700); };

  function saveSpots() { store(SPOTS, spots); drawSpots(); }
  function shareSpot(s) {
    const url = `${location.origin}${location.pathname}?spot=${spotToQuery(s)}`;
    if (navigator.share) return navigator.share({ title: `MotoMaps Spot: ${s.name}`, url }).catch(() => {});
    navigator.clipboard?.writeText(url).then(() => note('Link zum Spot kopiert.'), () => prompt('Link zum Spot:', url));
  }
  function spotPopup(s) {
    const box = el('div', '', 'place-pop'), name = el('input'), type = el('select');
    name.type = 'text'; name.maxLength = 40; name.value = s.name; name.setAttribute('aria-label', 'Name des Spots');
    type.setAttribute('aria-label', 'Art des Spots');
    type.append(...Object.entries(SPOT_TYPES).map(([k, [symbol, label]]) => new Option(`${symbol} ${label}`, k, false, k === s.type)));
    const row = el('div', '', 'row');
    row.append(
      button('Speichern', () => { s.name = name.value.trim().slice(0, 40) || 'Mein Spot'; s.type = type.value; map.closePopup(); saveSpots(); }, 'primary'),
      button('Teilen', () => shareSpot({ ...s, name: name.value.trim() || s.name, type: type.value })),
    );
    box.append(name, type, row,
      button('Als Routenpunkt setzen', () => { map.closePopup(); addRoutePin(s.lon, s.lat); }),
      button('Spot löschen', () => { if (confirm(`Spot „${s.name}“ löschen?`)) { spots = spots.filter((x) => x.id !== s.id); map.closePopup(); saveSpots(); } }, 'del'));
    return box;
  }
  function drawSpots(openId = null) {
    spotLayer.clearLayers();
    if (prefs.spots) spotLayer.addTo(map); else map.removeLayer(spotLayer);
    for (const s of spots) {
      const m = L.marker([s.lat, s.lon], { icon: icon(SPOT_TYPES[s.type][0], '#f28c28', 'spot'), title: s.name, zIndexOffset: 500 }).bindPopup(() => spotPopup(s), { minWidth: 220 }).addTo(spotLayer);
      if (s.id === openId && prefs.spots) m.openPopup();
    }
    $('spot-count').textContent = spots.length ? `(${spots.length})` : '';
  }
  function addSpot(spot) {
    if (spots.length >= MAX_SPOTS) { note(`Maximal ${MAX_SPOTS} Spots.`); return null; }
    const s = { id: Date.now(), ...spot };
    spots.push(s);
    prefs.spots = true; $('spots-on').checked = true; store(PREFS, prefs);
    store(SPOTS, spots);
    drawSpots(s.id);
    return s;
  }
  function setPlacing(on) {
    placing = on;
    $('spot-add').textContent = on ? 'Abbrechen' : '+ Spot';
    $('spot-add').classList.toggle('active', on);
    note(on ? 'Tippe auf die Karte, wo dein Spot liegen soll.' : '');
  }

  // Menu
  $('place-cats').replaceChildren(...Object.entries(CATS).map(([key, c]) => {
    const label = el('label', '', 'check'), input = el('input');
    input.type = 'checkbox'; input.checked = prefs.cats.includes(key); input.autocomplete = 'off';
    input.addEventListener('change', () => {
      prefs.cats = Object.keys(CATS).filter((k) => (k === key ? input.checked : prefs.cats.includes(k)));
      store(PREFS, prefs); refresh();
    });
    label.append(input, `${c.icon} ${c.label}`);
    return label;
  }));
  $('spots-on').checked = prefs.spots;
  $('spots-on').addEventListener('change', () => { prefs.spots = $('spots-on').checked; store(PREFS, prefs); drawSpots(); });
  $('spot-add').addEventListener('click', () => setPlacing(!placing));
  $('places-toggle').addEventListener('click', () => {
    const open = $('places-pop').hidden;
    $('places-pop').hidden = !open;
    $('places-toggle').setAttribute('aria-expanded', open);
  });
  map.on('moveend', refreshSoon);
  drawSpots();
  refresh();

  // A spot someone shared arrives in the address. Ask before keeping it.
  const shared = spotFromQuery(new URLSearchParams(location.search).get('spot'));
  if (new URLSearchParams(location.search).has('spot')) history.replaceState(null, '', `${location.pathname}#map`);
  if (shared && confirm(`Spot „${shared.name}“ (${SPOT_TYPES[shared.type][1]}) zu deiner Karte hinzufügen?`)) {
    const s = addSpot(shared);
    if (s) map.setView([s.lat, s.lon], 15);
  }

  return {
    // A tap on the map places the spot instead of a route pin.
    consumeClick(latlng) {
      if (!placing) return false;
      setPlacing(false);
      addSpot({ lat: latlng.lat, lon: latlng.lng, type: 'hill', name: 'Mein Spot' });
      return true;
    },
  };
}
