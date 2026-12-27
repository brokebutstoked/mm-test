// Place search at the top of the map. Photon (OpenStreetMap data, made for search while typing) answers first;
// Nominatim is only asked when Photon fails and the rider pressed Enter, as its rules require.
import { lang, t } from './i18n.js';

const MIN_CHARS = 3, WAIT_MS = 350, TIMEOUT_MS = 7000;

// "37.1, -8.7" or "37.1 -8.7" is taken as a position directly.
export function parseCoords(text) {
  const m = String(text).trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]), lon = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { name: `${lat}, ${lon}`, detail: t('Koordinaten'), lat, lon };
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((p) => {
    const key = `${p.name}|${p.detail}`;
    if (!p.name || !Number.isFinite(p.lat) || !Number.isFinite(p.lon) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function parsePhoton(json) {
  return dedupe((json?.features ?? []).map((f) => {
    const p = f.properties ?? {}, [lon, lat] = f.geometry?.coordinates ?? [];
    const street = [p.street, p.housenumber].filter(Boolean).join(' ');
    const name = p.name || street || p.city || '';
    const town = [p.postcode, p.city || p.locality || p.district].filter(Boolean).join(' ');
    const detail = [street && street !== name ? street : '', town !== name ? town : '', p.country].filter(Boolean).join(', ');
    return { name, detail, lat: Number(lat), lon: Number(lon) };
  }));
}

export function parseNominatim(json) {
  return dedupe((Array.isArray(json) ? json : []).map((r) => {
    const parts = String(r.display_name ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const name = r.name || parts[0] || '';
    return { name, detail: parts.filter((s) => s !== name).slice(0, 3).join(', '), lat: Number(r.lat), lon: Number(r.lon) };
  }));
}

// Where a stop fits best into the route: the leg it lengthens least. Hand-drawn legs are only used when nothing else exists.
export function bestInsert(points, lon, lat) {
  const kx = Math.cos(lat * Math.PI / 180);
  const d = (a, b) => Math.hypot((a[0] - b[0]) * kx, a[1] - b[1]);
  let best = 1, cost = Infinity;
  for (const allowDrawn of [false, true]) {
    for (let i = 1; i < points.length; i++) {
      if (!allowDrawn && Array.isArray(points[i - 1][2])) continue;
      const c = d(points[i - 1], [lon, lat]) + d([lon, lat], points[i]) - d(points[i - 1], points[i]);
      if (c < cost) { cost = c; best = i; }
    }
    if (cost < Infinity) break;
  }
  return best;
}

async function getJson(url, signal) {
  const timer = new AbortController(), stop = () => timer.abort();
  signal.addEventListener('abort', stop);
  const id = setTimeout(stop, TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: timer.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally { clearTimeout(id); signal.removeEventListener('abort', stop); }
}

// actionsFor(place) returns the buttons shown for a found place: [{ label, primary, run }].
export function initSearch(map, { actionsFor }) {
  const $ = (id) => document.getElementById(id);
  const input = $('search'), list = $('search-results');
  const pin = L.marker([0, 0], { icon: L.divIcon({ className: '', html: '<div class="search-pin"></div>', iconSize: [24, 24], iconAnchor: [12, 30], popupAnchor: [0, -28] }), zIndexOffset: 800 });
  let controller = null, timer = null, results = [];

  function show(items, message = '') {
    results = items;
    list.replaceChildren(...items.map((p, i) => {
      const li = document.createElement('li'), b = document.createElement('button'), strong = document.createElement('strong'), small = document.createElement('small');
      b.type = 'button'; strong.textContent = p.name; small.textContent = p.detail;
      b.append(strong, small);
      b.addEventListener('click', () => pick(i));
      li.append(b);
      return li;
    }));
    if (message) { const li = document.createElement('li'); li.className = 'note'; li.textContent = message; list.append(li); }
    list.hidden = !items.length && !message;
  }

  async function search(text, submitted) {
    controller?.abort();
    const q = text.trim();
    const coords = parseCoords(q);
    if (coords) return show([coords]);
    if (q.length < MIN_CHARS) return show([]);
    controller = new AbortController();
    const signal = controller.signal;
    // Only a rough position (about 10 km) goes along, so nearby places come first.
    const c = map.getCenter(), near = `&lat=${c.lat.toFixed(1)}&lon=${c.lng.toFixed(1)}&zoom=${Math.min(14, Math.round(map.getZoom()))}`;
    const language = lang === 'en' ? 'en' : 'de';
    if (submitted) show([], t('Suche …'));
    try {
      const found = parsePhoton(await getJson(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lang=${language}${near}`, signal));
      if (signal.aborted) return;
      show(found, found.length ? '' : t('Nichts gefunden. Versuch es mit Ort und Straße.'));
    } catch (err) {
      if (signal.aborted) return; // a newer search took over, or the field was cleared
      if (!submitted) return show([], t('Suche gerade nicht erreichbar. Drück Enter, um es erneut zu versuchen.'));
      try {
        const found = parseNominatim(await getJson(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&limit=6&accept-language=${language}`, signal));
        if (!signal.aborted) show(found, found.length ? '' : t('Nichts gefunden. Versuch es mit Ort und Straße.'));
      } catch {
        if (!signal.aborted) show([], t('Die Suche ist gerade nicht erreichbar. Prüfe die Verbindung.'));
      }
    }
  }

  function pick(i) {
    const p = results[i];
    if (!p) return;
    input.value = p.name; input.blur(); show([]);
    const box = document.createElement('div'), title = document.createElement('strong'), sub = document.createElement('span');
    box.className = 'place-pop'; title.textContent = p.name; sub.textContent = p.detail;
    box.append(title, sub);
    for (const a of actionsFor(p)) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = a.label;
      if (a.primary) b.className = 'primary';
      b.addEventListener('click', () => { map.closePopup(); a.run(); });
      box.append(b);
    }
    // The place sits low enough that its card opens below the search bar.
    map.setView([p.lat, p.lon], Math.max(map.getZoom(), 14), { animate: false });
    pin.setLatLng([p.lat, p.lon]).addTo(map).bindPopup(box, { minWidth: 220, autoPanPaddingTopLeft: [10, 80], autoPanPaddingBottomRight: [10, 80] }).openPopup();
  }

  function clear() {
    controller?.abort(); clearTimeout(timer);
    input.value = ''; show([]); map.removeLayer(pin);
    $('search-clear').hidden = true;
  }

  input.addEventListener('input', () => {
    $('search-clear').hidden = !input.value;
    clearTimeout(timer);
    timer = setTimeout(() => search(input.value, false), WAIT_MS);
  });
  $('search-form').addEventListener('submit', (e) => {
    e.preventDefault(); clearTimeout(timer);
    if (results.length && input.value.trim()) return pick(0);
    search(input.value, true);
  });
  $('search-clear').addEventListener('click', clear);
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') clear(); });
  // A tap on the map closes the list but keeps the text.
  map.on('click', () => show([]));
  return { clear };
}
