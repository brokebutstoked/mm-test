import { lang, locale, setLang, t } from './i18n.js';
import { PRESETS, simulate } from './energy.js';
import { requestRoute } from './routing.js';
import { bearing, findDetours, findFarPins, insertPoint, kindOfSurface, legAt, simplify } from './route.js';
import { announceAt, arrowSvg, clock, describeHint, nextHint, shownDistance, spokenDistance, zoomForSpeed } from './nav.js';
import { showCheck, renderRuns } from './check-ui.js';
import { initPlaces } from './places.js';
import { encodeTrip, tripFromText } from './share.js';
import { bestInsert, initSearch } from './search.js';

const $ = (id) => document.getElementById(id);
const COLORS = { paved: '#6f8fa8', gravel: '#f28c28', trail: '#d6483b', unknown: '#a58bd1' };
const LABELS = { paved: t('Asphalt/befestigt'), gravel: t('Feld-/Schotterweg'), trail: t('Pfad'), unknown: t('Unbekannt') };
const FIELDS = [['voltage', t('Spannung (V)')], ['ah', t('Akku (Ah)')], ['motorW', t('Motor Spitze (W)')], ['controllerA', t('Controller (A)')], ['bikeKg', t('Bike (kg)')], ['riderKg', t('Fahrer + Gepäck (kg)')], ['speedKmh', t('Reisetempo (km/h)')], ['riderW', t('Eigenes Treten (W)')]];
const STORE = 'motomaps.bike';
const TRIP = 'motomaps.trip';
const RIDE = 'motomaps.ride';
const SOC = 'motomaps.soc';

const map = L.map('map', { zoomControl: false }).setView([51.1, 10.4], 6);
// The map opens where it was left, so the search also finds nearby places first.
const VIEW = 'motomaps.view';
let mapShown = false; // the map screen has been shown once (until then its size is unknown)
try { const v = JSON.parse(localStorage.getItem(VIEW)); if (v && Math.abs(v.lat) <= 85 && Math.abs(v.lon) <= 180 && v.zoom >= 2 && v.zoom <= 19) map.setView([v.lat, v.lon], v.zoom); } catch { /* first visit */ }
const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' });
const topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 19, maxNativeZoom: 17, subdomains: 'abc', attribution: '© OpenStreetMap, SRTM, © OpenTopoMap (CC-BY-SA)' });
// Satellite with roads and place names on top, so the rider knows where they are.
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const satellite = L.layerGroup([
  L.tileLayer(`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 19, attribution: 'Luftbild © Esri, Maxar, Earthstar Geographics' }),
  L.tileLayer(`${ESRI}/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 19, opacity: 0.7 }),
  L.tileLayer(`${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 19 }),
]);
const LAYERS = { [t('Topo (zeigt Feldwege)')]: topo, [t('Satellit')]: satellite, [t('Straßenkarte')]: osm };
const LAYER = 'motomaps.layer';
let startLayer = topo;
try { startLayer = LAYERS[localStorage.getItem(LAYER)] || topo; } catch { /* default */ }
startLayer.addTo(map);
L.control.layers(LAYERS).addTo(map);
map.on('baselayerchange', (e) => { try { localStorage.setItem(LAYER, e.name); } catch { /* optional */ } });
L.control.zoom({ position: 'topright' }).addTo(map);

// "Where am I?": a button under the zoom buttons shows the own position as a blue dot.
const meDot = L.circleMarker([0, 0], { radius: 8, color: '#fff', weight: 3, fillColor: '#2f8cff', fillOpacity: 1, interactive: false });
const meRange = L.circle([0, 0], { radius: 1, weight: 1, color: '#2f8cff', fillOpacity: 0.12, interactive: false });
function locateMe() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) { status(t('Dieses Gerät bietet kein GPS im Browser.'), true); return resolve(null); }
    status(t('Suche deinen Standort …'));
    navigator.geolocation.getCurrentPosition((pos) => {
      const at = [pos.coords.latitude, pos.coords.longitude];
      meDot.setLatLng(at).addTo(map); meRange.setLatLng(at).setRadius(pos.coords.accuracy).addTo(map);
      status('');
      resolve(at);
    }, (err) => {
      status(err.code === 1 ? t('GPS ist blockiert. Erlaube den Standort für diese Seite in den Einstellungen.') : t('Standort gerade nicht verfügbar.'), true);
      resolve(null);
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
  });
}
const LocateControl = L.Control.extend({
  onAdd() {
    const box = L.DomUtil.create('div', 'leaflet-bar leaflet-control locate-btn'), b = L.DomUtil.create('button', '', box);
    b.type = 'button'; b.textContent = '◎'; b.title = t('Mein Standort'); b.setAttribute('aria-label', t('Mein Standort'));
    L.DomEvent.disableClickPropagation(box);
    b.addEventListener('click', async () => { const at = await locateMe(); if (at) map.setView(at, Math.max(map.getZoom(), 15)); });
    return box;
  },
});
new LocateControl({ position: 'topright' }).addTo(map);
// The topo server is a volunteer service and sometimes down. Without it, show the street map instead of a grey screen.
let topoLoaded = false, topoErrors = 0;
function topoFallback() { if (!topoLoaded && map.hasLayer(topo)) { map.removeLayer(topo); osm.addTo(map); } }
topo.on('tileload', () => { topoLoaded = true; });
topo.on('tileerror', () => { if (++topoErrors >= 3) topoFallback(); });
setTimeout(topoFallback, 6000);

map.on('moveend', () => {
  if (nav || !mapShown) return;
  const c = map.getCenter();
  try { localStorage.setItem(VIEW, JSON.stringify({ lat: +c.lat.toFixed(4), lon: +c.lng.toFixed(4), zoom: Math.round(map.getZoom()) })); } catch { /* optional */ }
});

const routeLayer = L.layerGroup().addTo(map);
const pinLayer = L.layerGroup().addTo(map);
const cursor = L.circleMarker([0, 0], { radius: 6, color: '#fff', fillColor: '#111', fillOpacity: 1 });
// progress: how far the route has been ridden, { i, lat, lon, along, ridden, seconds }. It survives closing the app.
let progress = null;
let points = [], route = null, requestId = 0, controller = null, bike = loadBike();

// How full the battery is right now. Kept between visits, because it rarely is exactly 100 %.
let soc = 100;
try { const saved = Number(localStorage.getItem(SOC)); if (saved >= 5 && saved <= 100) soc = saved; } catch { /* default */ }
function renderSoc() { $('soc').value = soc; $('soc-out').textContent = `${soc} %`; }
$('soc').addEventListener('input', () => {
  soc = Number($('soc').value);
  renderSoc(); renderStats();
  try { localStorage.setItem(SOC, soc); } catch { /* optional */ }
});
renderSoc();

function loadBike() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (saved && FIELDS.every(([k]) => Number.isFinite(saved[k]))) {
      return { ...PRESETS.light, ...saved, type: saved.type === 'pedelec' ? 'pedelec' : 'emoto' };
    }
  } catch { /* storage unavailable */ }
  return { ...PRESETS.light };
}
function saveBike() { try { localStorage.setItem(STORE, JSON.stringify(bike)); } catch { /* optional */ } }
function status(text, error = false) { $('status').textContent = text; $('status').classList.toggle('error', error); }

function renderAccessCard() {
  const pedelec = bike.type === 'pedelec', risk = !pedelec && $('risk').checked;
  $('vehicle').value = bike.type;
  $('risk-label').hidden = pedelec;
  $('access-card').className = `info-card${pedelec ? ' pedelec' : risk ? ' risk' : ''}`;
  $('card-title').textContent = pedelec ? t('Pedelec: Feldwege frei') : risk ? t('Wanderwege und gesperrte Wege aktiv') : t('Wanderwege und gesperrte Wege werden gemieden');
  $('ways-sum').textContent = t('Wege: {state}', { state: pedelec ? t('Feldwege frei') : risk ? t('auch Wanderwege, eigenes Risiko') : t('nur erlaubte') });
  $('card-text').textContent = pedelec
    ? t('Die Route nutzt auch Wege, die für Kraftfahrzeuge gesperrt sind. Wege mit Fahrradverbot bleiben ausgeschlossen. Beachte die Schilder vor Ort.')
    : risk
      ? t('Die Route nutzt auch Wanderwege und für Kfz gesperrte Wege (gestrichelt markiert). Was erlaubt ist, hängt vom Land und den Schildern vor Ort ab. Wo es verboten ist, drohen Bußgeld und Probleme mit der Versicherung.')
      : t('Viele Wander-, Feld- und Waldwege sind nur für Fußgänger, Pedelecs und Fahrräder gedacht. Für dein E-Moto lässt die Route sie deshalb aus. Wenn ein Weg bei dir erlaubt ist, kannst du ihn hier freischalten.');
}

function setVehicle(type) {
  const changed = bike.type !== type;
  bike.type = type;
  if (type === 'pedelec') $('risk').checked = false;
  renderAccessCard();
  return changed;
}

// A finished route can be locked on purpose. Then nothing on the map changes it by accident.
// Folding the menu away does not lock anything.
const LOCK = 'motomaps.locked';
let editing = true;
try { editing = localStorage.getItem(LOCK) !== 'yes'; } catch { /* default: editing */ }
function setEditing(on) {
  editing = on;
  $('edit-state').hidden = on;
  $('lock').textContent = on ? t('🔒 Strecke sichern') : t('✎ Wieder bearbeiten');
  document.body.classList.toggle('locked', !on);
  if (!on && $('freehand').checked) { $('freehand').checked = false; $('tool-note').textContent = ''; }
  try { localStorage.setItem(LOCK, on ? 'no' : 'yes'); } catch { /* optional */ }
  map.closePopup();
  renderPins();
}
$('lock').addEventListener('click', () => setEditing(!editing));
$('edit-chip').addEventListener('click', () => { setEditing(true); note(t('Du kannst die Strecke wieder ändern.')); });

// A short message on the map that goes away by itself.
let noteTimer = 0;
function note(text, ms = 5000) {
  $('tool-note').textContent = text;
  clearTimeout(noteTimer);
  if (text) noteTimer = setTimeout(() => { $('tool-note').textContent = ''; }, ms);
}
const lockedNote = () => note(t('Strecke ist gesichert. Tippe auf „✎ Bearbeiten“, um sie zu ändern.'), 4000);

// A small card at a spot on the map with buttons: [{ label, primary, run }].
function choose(latlng, title, actions) {
  const box = document.createElement('div'), head = document.createElement('strong');
  box.className = 'place-pop'; head.textContent = title; box.append(head);
  for (const a of actions) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = a.label;
    if (a.primary) b.className = 'primary';
    b.addEventListener('click', () => { map.closePopup(); a.run(); });
    box.append(b);
  }
  L.popup({ minWidth: 220, autoPanPaddingTopLeft: [10, 80], autoPanPaddingBottomRight: [64, 80] }).setLatLng(latlng).setContent(box).openOn(map);
}

// Tapping a pin: delete it, or choose how the stretch after it is ridden.
function pinMenu(i) {
  if (!editing) return lockedNote();
  const last = i === points.length - 1, p = points[i];
  const title = i === 0 ? t('Start (Punkt 1)') : last ? t('Ziel (Punkt {n})', { n: i + 1 }) : t('Punkt {n}', { n: i + 1 });
  const actions = [];
  if (!last) {
    actions.push(p[2]
      ? { label: t('Bis Punkt {n}: wieder dem Weg folgen', { n: i + 2 }), run: () => { p.length = 2; update(); } }
      : { label: t('Bis Punkt {n}: Luftlinie', { n: i + 2 }), run: () => { p[2] = true; update(); } });
  }
  actions.push({ label: t('Punkt löschen'), run: () => removePin(i) });
  choose([p[1], p[0]], title, actions);
}
function removePin(i) {
  points.splice(i, 1);
  if (points.length) points.at(-1).length = 2;
  update();
}

function renderPins() {
  pinLayer.clearLayers();
  points.forEach((p, i) => {
    // The touch area is larger than the visible dot, so a finger finds it.
    const icon = L.divIcon({ className: '', html: `<div class="pin-hit"><div class="pin">${i + 1}</div></div>`, iconSize: [44, 44], iconAnchor: [22, 22] });
    const m = L.marker([p[1], p[0]], { icon, draggable: editing, title: editing ? t('Ziehen zum Verschieben, antippen für mehr') : '' }).addTo(pinLayer);
    m.on('dragend', () => { const g = m.getLatLng(); points[i] = points[i][2] ? [g.lng, g.lat, points[i][2]] : [g.lng, g.lat]; update(); });
    m.on('click', () => pinMenu(i));
    m.on('contextmenu', () => { if (editing) removePin(i); });
  });
}

async function update() {
  renderPins();
  controller?.abort();
  const id = ++requestId;
  if (points.length < 2) {
    route = null; setProgress(null); routeLayer.clearLayers(); map.removeLayer(cursor);
    $('result').hidden = true; $('more-box').hidden = true; $('intro').hidden = false; $('chart-wrap').hidden = true; map.invalidateSize();
    saveTrip(); renderGaps();
    status(points.length ? t('Setze einen weiteren Punkt.') : '');
    return;
  }
  controller = new AbortController();
  status(t('Route wird berechnet …'));
  try {
    const avoidPaved = !$('paved-ok').checked, avoidUnpaved = !$('unpaved-ok').checked;
    if (avoidPaved || avoidUnpaved) status(avoidPaved ? t('Suche Wege ohne Asphalt … das dauert bis zu 30 Sekunden.') : t('Suche Wege ohne Schotter … das dauert bis zu 30 Sekunden.'));
    const data = await requestRoute({ points, direct: $('direct').checked, avoidPaved, avoidUnpaved, vehicle: bike.type, allowRestricted: bike.type === 'emoto' && $('risk').checked, signal: controller.signal });
    if (id !== requestId) return;
    route = data; setProgress(null); status('');
    // Where no other way connects, the unwanted kind is still used: say so.
    const unpavedM = (data.totals.surface.gravel ?? 0) + (data.totals.surface.trail ?? 0), pavedM = data.totals.surface.paved ?? 0;
    if (avoidUnpaved && unpavedM > 50) note(t('Ganz ohne Schotter geht es hier nicht. Die Route nutzt ihn nur, wo es sein muss ({km} km).', { km: fmt(unpavedM / 1000, 1) }), 7000);
    if (avoidPaved && pavedM > 50) note(t('Ganz ohne Asphalt geht es hier nicht. Die Route nutzt ihn nur, wo es sein muss ({km} km).', { km: fmt(pavedM / 1000, 1) }), 7000); drawRoute(); renderStats(); saveTrip(); renderGaps();
  } catch (err) {
    if (err.name === 'AbortError' || id !== requestId) return;
    const legalOnly = bike.type === 'emoto' && !$('risk').checked;
    const offline = err instanceof TypeError ? t('Keine Verbindung zum Routing-Dienst.') : err.message;
    // The hint about legal ways only fits when the service found no way at all, not when it is down or busy.
    const slow = (!$('paved-ok').checked || !$('unpaved-ok').checked) && !err.noWay ? t(' Mit beiden Wegarten an geht es schnell.') : '';
    status(`${offline}${legalOnly && err.noWay ? t(' Eventuell gibt es hier keine für E-Motos erlaubte Verbindung.') : ''}${slow}`, true);
  }
}

// Map data sometimes lacks a short link between two ways. Offer to bridge such a leg with a straight line.
function renderGaps() {
  const box = $('gaps');
  box.replaceChildren();
  if (!route) return;
  const dist = (m) => (m >= 1000 ? `${fmt(m / 1000, 1)} km` : `${fmt(m)} m`);
  const card = (text, label, onClick) => {
    const p = document.createElement('p'), b = document.createElement('button');
    p.className = 'warn'; p.textContent = text;
    b.type = 'button'; b.textContent = label; b.addEventListener('click', onClick);
    p.append(b); box.append(p);
  };
  const connect = (i) => { points[i][2] = true; update(); };
  let shown = 0;
  for (const g of findDetours(route, points)) {
    if (shown++ >= 3) break;
    card(t('Zwischen Punkt {a} und {b} kennt die Karte keine direkte Verbindung: {air} Luftlinie, aber {route} Route.', { a: g.from + 1, b: g.from + 2, air: dist(g.beeline), route: dist(g.routed) }),
      t('Direkt verbinden (Luftlinie)'), () => connect(g.from));
  }
  for (const f of findFarPins(route, points)) {
    if (shown++ >= 3) break;
    card(t('Punkt {a} liegt {d} neben dem nächsten Weg der Karte. Die Route erreicht ihn deshalb nicht.', { a: f.pin + 1, d: dist(f.distance) }),
      t('Direkt verbinden (Luftlinie)'), () => connect(Math.max(0, f.pin - 1)));
  }
  // Straight legs, one card per connected run of pins.
  for (let i = 0; i < points.length - 1; i++) {
    if (!points[i][2]) continue;
    let end = i;
    while (end < points.length - 1 && points[end][2]) end++;
    const from = i, to = end;
    card(to - from > 1
      ? t('Punkt {a} bis {b} sind von Hand verbunden (Luftlinie oder gezeichnet). Ob dort wirklich ein Weg ist, weiß die Karte nicht.', { a: from + 1, b: to + 1 })
      : t('Punkt {a} und {b} sind von Hand verbunden (Luftlinie oder gezeichnet). Ob dort wirklich ein Weg ist, weiß die Karte nicht.', { a: from + 1, b: to + 1 }),
      t('Wieder dem Wegenetz folgen'), () => { for (let k = from; k < to; k++) points[k].length = 2; update(); });
    i = end;
  }
}

function setProgress(next) {
  progress = next;
  try {
    if (!next || !route) localStorage.removeItem(RIDE);
    else localStorage.setItem(RIDE, JSON.stringify({ ...next, dist: route.distance }));
  } catch { /* stays for this visit only */ }
}
// What is still ahead: the whole route, or the part after the ridden stretch.
function routeAhead() {
  if (!progress) return route;
  const i = progress.i, start = route.cum[i];
  return { coords: route.coords.slice(i), cum: route.cum.slice(i).map((c) => c - start), surface: route.surface.slice(i), distance: route.distance - start };
}
function renderProgress() {
  $('ride-progress').hidden = !progress;
  $('nav-start').textContent = progress ? t('Fahrt fortsetzen') : t('Fahrt starten');
  if (progress) $('ride-text').textContent = t('{done} km sind gefahren. Distanz, Fahrzeit und Akku gelten für die restlichen {left} km.', { done: fmt(progress.along / 1000, 1), left: fmt((route.distance - progress.along) / 1000, 1) });
}

// from: { i, lat, lon } draws only what lies ahead of that spot on segment i (the ridden part disappears).
function drawRoute(from = progress) {
  routeLayer.clearLayers();
  const base = from ? from.i : 0, all = route.coords.map((c) => [c[1], c[0]]);
  const latlngs = from ? [[from.lat, from.lon], ...all.slice(base + 1)] : all;
  const surface = route.surface.slice(base), access = route.access.slice(base), wide = nav ? 2 : 1;
  L.polyline(latlngs, { color: '#111', weight: 8 * wide, opacity: 0.55, interactive: false }).addTo(routeLayer);
  // An invisible, finger-wide line on top catches taps on the route (see pinOnLine).
  if (!nav) L.polyline(latlngs, { opacity: 0, weight: 28, bubblingMouseEvents: false }).on('click', pinOnLine).addTo(routeLayer);
  let start = 0;
  for (let i = 1; i <= surface.length; i++) {
    if (i === surface.length || surface[i] !== surface[start]) {
      L.polyline(latlngs.slice(start, i + 1), { color: COLORS[surface[start]], weight: 5 * wide, interactive: false }).addTo(routeLayer);
      start = i;
    }
  }
  if (bike.type !== 'emoto') return;
  start = -1;
  for (let i = 0; i <= access.length; i++) {
    const closed = access[i] === 'restricted' || access[i] === 'unmarked';
    if (closed && start < 0) start = i;
    if (!closed && start >= 0) {
      L.polyline(latlngs.slice(start, i + 1), { color: '#fff', weight: 2 * wide, dashArray: '6 7', interactive: false }).addTo(routeLayer);
      start = -1;
    }
  }
}

function elevationGain(coords) {
  let up = 0, down = 0, ref = coords[0][2] ?? 0;
  for (const c of coords) {
    const d = (c[2] ?? ref) - ref;
    if (Math.abs(d) >= 3) { if (d > 0) up += d; else down -= d; ref = c[2]; }
  }
  return { up, down };
}
const fmt = (n, digits = 0) => n.toLocaleString(locale(), { maximumFractionDigits: digits, minimumFractionDigits: digits });
function fmtTime(s) { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; }

function renderStats() {
  if (!route) return;
  const ahead = routeAhead(), r = simulate(ahead, bike, soc), e = elevationGain(ahead.coords);
  renderProgress();
  $('result').hidden = false; $('more-box').hidden = false; $('intro').hidden = true; $('chart-wrap').hidden = false; map.invalidateSize();
  const v = $('verdict');
  v.className = `verdict ${r.verdict}`;
  v.textContent = r.tooSteepM > 0
    ? t('Nicht machbar: {m} m zu steil für diesen Motor (ab km {km})', { m: fmt(r.tooSteepM), km: fmt(r.firstTooSteep / 1000, 1) })
    : r.verdict === 'no' ? t('Akku reicht nicht: ca. {km} km Reichweite bei {soc} % Akku', { km: fmt(r.rangeKm), soc })
    : r.verdict === 'tight' ? t('Knapp: Bei Kälte oder Matsch reicht der Akku evtl. nicht')
    : t('Machbar, auch mit 25 % Mehrverbrauch');
  $('s-dist').textContent = `${fmt(ahead.distance / 1000, 1)} km`;
  $('s-time').textContent = fmtTime(r.seconds);
  $('s-up').textContent = `${fmt(e.up)} m`;
  $('s-down').textContent = `${fmt(e.down)} m`;
  $('s-wh').textContent = `${fmt(r.wh)} Wh`;
  $('s-left').textContent = `${fmt(r.remainingPct)} %`;

  const bar = $('surface-bar'), legend = $('legend');
  bar.replaceChildren(); legend.replaceChildren();
  for (const [k, m] of Object.entries(route.totals.surface).sort((a, b) => b[1] - a[1])) {
    const seg = document.createElement('span');
    seg.style.cssText = `flex:${m};background:${COLORS[k]}`;
    bar.append(seg);
    const li = document.createElement('li'), dot = document.createElement('i');
    dot.style.background = COLORS[k];
    li.append(dot, `${LABELS[k]} ${fmt(m / 1000, 1)} km`);
    legend.append(li);
  }
  const restricted = route.totals.access.restricted || 0, check = route.totals.access.check || 0, unmarked = route.totals.access.unmarked || 0;
  $('access').hidden = restricted + check + unmarked < 1;
  $('access').textContent = bike.type === 'pedelec'
    ? t('Zufahrt prüfen: {km} km sind auch für Fahrräder eingeschränkt.', { km: fmt(restricted / 1000, 1) })
    : restricted + unmarked >= 1
      ? t('Vor Ort prüfen: {closed} km sind ausdrücklich für Kfz gesperrt, {trail} km sind Wanderwege ohne Eintrag, bei {open} km ist es unklar.', { closed: fmt(restricted / 1000, 1), trail: fmt(unmarked / 1000, 1), open: fmt(check / 1000, 1) })
      : t('Schilder beachten: Bei {km} km ist nicht eingetragen, ob E-Motos erlaubt sind.', { km: fmt(check / 1000, 1) });
  drawChart();
}

function chartScale() {
  const c = $('chart'), w = c.clientWidth, h = c.clientHeight, pad = { l: 46, r: 10, t: 10, b: 22 };
  const eles = route.coords.map((p) => p[2] ?? 0);
  const min = Math.min(...eles), max = Math.max(...eles), span = Math.max(20, max - min);
  return { w, h, pad, min: min - span * 0.08, max: max + span * 0.08,
    x: (d) => pad.l + d / route.distance * (w - pad.l - pad.r),
    y(e) { return pad.t + (1 - (e - this.min) / (this.max - this.min)) * (h - pad.t - pad.b); } };
}

function drawChart(hover = null) {
  const c = $('chart'), s = chartScale(), dpr = devicePixelRatio || 1;
  c.width = s.w * dpr; c.height = s.h * dpr;
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  g.font = '11px system-ui'; g.fillStyle = '#a2adb3'; g.strokeStyle = '#343b40';
  for (let i = 0; i <= 3; i++) {
    const e = s.min + (s.max - s.min) * i / 3, y = s.y(e);
    g.beginPath(); g.moveTo(s.pad.l, y); g.lineTo(s.w - s.pad.r, y); g.stroke();
    g.fillText(`${fmt(e)} m`, 4, y + 4);
  }
  for (let i = 0; i <= 4; i++) {
    const d = route.distance * i / 4;
    g.textAlign = i === 0 ? 'left' : i === 4 ? 'right' : 'center';
    g.fillText(`${fmt(d / 1000, 1)} km`, s.x(d), s.h - 6);
  }
  g.textAlign = 'left';
  const base = s.h - s.pad.b;
  for (let i = 0; i < route.surface.length; i++) {
    const x0 = s.x(route.cum[i]), x1 = s.x(route.cum[i + 1]);
    g.fillStyle = COLORS[route.surface[i]];
    g.beginPath(); g.moveTo(x0, base); g.lineTo(x0, s.y(route.coords[i][2] ?? 0)); g.lineTo(x1, s.y(route.coords[i + 1][2] ?? 0)); g.lineTo(x1, base); g.fill();
  }
  if (hover !== null) {
    const p = route.coords[hover], x = s.x(route.cum[hover]);
    g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(x, s.pad.t); g.lineTo(x, base); g.stroke();
    const label = `${fmt(route.cum[hover] / 1000, 2)} km · ${fmt(p[2] ?? 0)} m`;
    g.fillStyle = '#fff'; g.textAlign = x > s.w - 130 ? 'right' : 'left';
    g.fillText(label, x + (x > s.w - 130 ? -6 : 6), s.pad.t + 11);
  }
}

$('chart').addEventListener('pointermove', (ev) => {
  if (!route) return;
  const s = chartScale(), rect = $('chart').getBoundingClientRect();
  const d = Math.max(0, Math.min(1, (ev.clientX - rect.left - s.pad.l) / (s.w - s.pad.l - s.pad.r))) * route.distance;
  let lo = 0, hi = route.cum.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (route.cum[m] < d) lo = m + 1; else hi = m; }
  const p = route.coords[lo];
  cursor.setLatLng([p[1], p[0]]).addTo(map);
  drawChart(lo);
});
$('chart').addEventListener('pointerleave', () => { map.removeLayer(cursor); if (route) drawChart(); });
addEventListener('resize', () => { if (route) drawChart(); });

function exportGpx() {
  const pts = route.coords.map(([lon, lat, ele]) => `<trkpt lat="${lat}" lon="${lon}">${ele === null ? '' : `<ele>${ele}</ele>`}</trkpt>`).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="MotoMaps" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>MotoMaps Tour</name><trkseg>${pts}</trkseg></trk></gpx>`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([xml], { type: 'application/gpx+xml' }));
  a.download = 'motomaps-tour.gpx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function renderBikeForm() {
  $('bike-form').replaceChildren(...FIELDS.map(([key, text]) => {
    const label = document.createElement('label'), input = document.createElement('input');
    input.type = 'number'; input.min = '0'; input.step = 'any'; input.value = bike[key];
    input.addEventListener('input', () => {
      const n = Number(input.value);
      if (input.value === '' || !Number.isFinite(n) || n < 0) return;
      if (n === 0 && key !== 'riderW') return;
      bike[key] = n; $('preset').value = ''; saveBike(); renderStats();
    });
    label.append(text, input);
    return label;
  }));
}

function saveTrip() {
  try {
    if (!route) localStorage.removeItem(TRIP);
    else localStorage.setItem(TRIP, JSON.stringify({ points, route, vehicle: bike.type, direct: $('direct').checked, avoidPaved: !$('paved-ok').checked, avoidUnpaved: !$('unpaved-ok').checked, risk: $('risk').checked }));
  } catch { /* route stays in memory */ }
}

function restoreTrip() {
  try {
    const saved = JSON.parse(localStorage.getItem(TRIP));
    if (!saved?.route?.coords?.length || saved.vehicle !== bike.type) return;
    points = saved.points; route = saved.route;
    $('direct').checked = saved.direct === true;
    $('paved-ok').checked = !(saved.avoidPaved ?? saved.offroad); // "offroad" came from the version before
    $('unpaved-ok').checked = !saved.avoidUnpaved;
    $('risk').checked = saved.risk === true;
    try {
      const ride = JSON.parse(localStorage.getItem(RIDE));
      if (ride && Math.abs(ride.dist - route.distance) < 1 && ride.i >= 0 && ride.i < route.coords.length - 1 && ride.along < route.distance - 25) progress = ride;
    } catch { /* no ride in progress */ }
    renderAccessCard(); renderPins(); drawRoute(); renderStats(); renderGaps();
    if (!route.hints || !route.kind) update(); // saved by an older version: fetch turn instructions and way kinds
  } catch { /* start empty */ }
}

// Sharing: the link carries pins and options, the other phone calculates the same route from them.
function shareNote(text) {
  $('share-note').textContent = text; $('share-note').hidden = !text;
  if (text) setTimeout(() => { if ($('share-note').textContent === text) shareNote(''); }, 8000);
}
function shareTrip() {
  if (!route) return;
  const code = encodeTrip({ points, direct: $('direct').checked, avoidPaved: !$('paved-ok').checked, avoidUnpaved: !$('unpaved-ok').checked, risk: $('risk').checked, vehicle: bike.type });
  const url = `${location.origin}${location.pathname}?r=${code}`;
  const text = t('MotoMaps Strecke: {km} km, ca. {time} Fahrzeit', { km: fmt(route.distance / 1000, 1), time: fmtTime(simulate(route, bike, soc).seconds) });
  if (navigator.share) return navigator.share({ title: t('MotoMaps Strecke'), text, url }).catch(() => {});
  navigator.clipboard?.writeText(url).then(() => shareNote(t('Link zur Strecke kopiert. Füge ihn in eine Nachricht ein.')), () => prompt(t('Link zur Strecke:'), url));
}
// Returns false when the text holds no route or the rider keeps their own.
function openShared(text) {
  const trip = tripFromText(text);
  if (!trip) { alert(t('In diesem Link steckt keine lesbare Strecke.')); return false; }
  const same = JSON.stringify(trip.points) === JSON.stringify(points);
  if (points.length >= 2 && !same && !confirm(t('Geteilte Strecke öffnen? Deine jetzige Strecke mit {n} Punkten wird ersetzt.', { n: points.length }))) return false;
  if (nav) stopNav();
  points = trip.points; route = null;
  $('direct').checked = trip.direct;
  $('paved-ok').checked = !trip.avoidPaved;
  $('unpaved-ok').checked = !trip.avoidUnpaved;
  $('risk').checked = trip.risk;
  // The route only matches when it is calculated for the same kind of vehicle.
  if (setVehicle(trip.vehicle)) { $('vehicle').value = trip.vehicle; $('preset').value = ''; saveBike(); }
  setEditing(false);
  history.replaceState(null, '', `${location.pathname}#map`);
  showScreen();
  map.fitBounds(points.map((p) => [p[1], p[0]]), { padding: [30, 30] });
  update();
  return true;
}

// Live ride: GPS position on the planned route.
const METERS_PER_DEG = 111320;
let nav = null;

function nearestOnRoute(lat, lon, from, to) {
  const kx = Math.cos(lat * Math.PI / 180) * METERS_PER_DEG;
  let best = { d: Infinity, i: 0, t: 0 };
  for (let i = from; i < to; i++) {
    const a = route.coords[i], b = route.coords[i + 1];
    const ax = (a[0] - lon) * kx, ay = (a[1] - lat) * METERS_PER_DEG;
    const dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * METERS_PER_DEG;
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < best.d) best = { d, i, t };
  }
  const a = route.coords[best.i], b = route.coords[best.i + 1];
  return { ...best, along: route.cum[best.i] + best.t * (route.cum[best.i + 1] - route.cum[best.i]), lat: a[1] + best.t * (b[1] - a[1]), lon: a[0] + best.t * (b[0] - a[0]) };
}

function locate(lat, lon) {
  const last = route.coords.length - 1;
  if (nav.index !== null) {
    const near = nearestOnRoute(lat, lon, Math.max(0, nav.index - 15), Math.min(last, nav.index + 250));
    if (near.d <= 60) return near;
  }
  return nearestOnRoute(lat, lon, 0, last);
}

function energyFrom(index) {
  const start = route.cum[index];
  if (route.distance - start < 1 || index >= route.surface.length) return 0;
  return simulate({ coords: route.coords.slice(index), cum: route.cum.slice(index).map((c) => c - start), surface: route.surface.slice(index), distance: route.distance - start }, bike).wh;
}

const NAV_TILT = 40, NAV_ANCHOR = 0.68, VOICE = 'motomaps.voice';
function say(text) {
  if (!nav?.sound || !('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = locale();
  speechSynthesis.speak(u);
}

// Lays the oversized map square so that the rider sits at the anchor point, turned and tilted.
function layoutNavMap() {
  const main = mapEl.parentElement, w = main.clientWidth, h = main.clientHeight;
  const size = Math.round(Math.max(1600, Math.min(2400, 2.4 * Math.max(w, h))));
  Object.assign(mapEl.style, { width: `${size}px`, height: `${size}px`, left: `${w / 2 - size / 2}px`, top: `${h * NAV_ANCHOR - size / 2}px` });
  map.invalidateSize({ animate: false });
}
function turnNavMap() { nav.shownRot = nav.rot; mapEl.style.transform = `perspective(1600px) rotateX(${NAV_TILT}deg) rotateZ(${-nav.rot}deg)`; }

// Looking around during the ride: a swipe moves the map and stops it from following, "Neu zentrieren" brings the ride view back.
function setFree(on) {
  if (!nav || nav.free === on) return;
  nav.free = on;
  $('nav-recenter').hidden = !on;
  document.querySelector('.nav-me').hidden = on;
  map.stop();
  if (on) { if (nav.pos) nav.dot.setLatLng(nav.pos).addTo(map); return; }
  map.removeLayer(nav.dot);
  turnNavMap();
  if (nav.pos) map.setView(nav.pos, navZoom(), { animate: false });
}
// Moves the turned and tilted map so that it follows the finger on the screen.
function panNavMap(dx, dy) {
  const a = nav.shownRot * Math.PI / 180, py = dy / Math.cos(NAV_TILT * Math.PI / 180);
  map.panBy([-(dx * Math.cos(a) - py * Math.sin(a)), -(dx * Math.sin(a) + py * Math.cos(a))], { animate: false });
}

// The rider can zoom by hand. That shifts the automatic, speed-based zoom until "Auto" is tapped.
const navZoom = () => Math.max(12, Math.min(19, nav.zoom + nav.zoomShift));
function shiftNavZoom(shift) {
  if (!nav) return;
  nav.zoomShift = Math.max(12 - nav.zoom, Math.min(19 - nav.zoom, Math.round(shift * 4) / 4));
  $('nav-zauto').hidden = nav.zoomShift === 0;
  map.setView(map.getCenter(), navZoom(), { animate: true, duration: 0.3 });
}
$('nav-zin').addEventListener('click', () => shiftNavZoom(nav.zoomShift + 1));
$('nav-zout').addEventListener('click', () => shiftNavZoom(nav.zoomShift - 1));
$('nav-zauto').addEventListener('click', () => shiftNavZoom(0));
// Two fingers anywhere on the ride view: pinch to zoom.
let pinch = null, swipeNav = null;
const spread = (ev) => Math.hypot(ev.touches[0].clientX - ev.touches[1].clientX, ev.touches[0].clientY - ev.touches[1].clientY);
document.querySelector('main').addEventListener('touchstart', (ev) => {
  if (!nav) return;
  if (ev.touches.length === 2) { pinch = { d: spread(ev), shift: nav.zoomShift }; swipeNav = null; }
  // One finger on the map itself, not on the buttons and cards of the ride view.
  else if (ev.touches.length === 1 && !ev.target.closest('#nav')) swipeNav = { x: ev.touches[0].clientX, y: ev.touches[0].clientY, moving: false };
}, { passive: true });
document.querySelector('main').addEventListener('touchmove', (ev) => {
  if (nav && swipeNav && ev.touches.length === 1) {
    const x = ev.touches[0].clientX, y = ev.touches[0].clientY;
    // A small wobble of the thumb is not a swipe.
    if (!swipeNav.moving && Math.hypot(x - swipeNav.x, y - swipeNav.y) < 12) return;
    ev.preventDefault();
    if (!swipeNav.moving) { swipeNav.moving = true; setFree(true); }
    panNavMap(x - swipeNav.x, y - swipeNav.y);
    swipeNav.x = x; swipeNav.y = y;
    return;
  }
  if (!nav || !pinch || ev.touches.length !== 2) return;
  ev.preventDefault();
  const shift = Math.round((pinch.shift + Math.log2(spread(ev) / pinch.d)) * 4) / 4;
  if (shift !== nav.zoomShift) shiftNavZoom(shift);
}, { passive: false });
document.querySelector('main').addEventListener('touchend', () => { pinch = null; swipeNav = null; }, { passive: true });
document.querySelector('main').addEventListener('touchcancel', () => { pinch = null; swipeNav = null; }, { passive: true });
$('nav-recenter').addEventListener('click', () => setFree(false));

function showHint(near, speed) {
  const found = nextHint(route.hints ?? [], route.cum, near.along), left = Math.max(0, route.distance - near.along);
  // The way the turn leads onto: the stretch right after the turning point.
  const onto = found && (route.kind?.[found.hint.index] ?? kindOfSurface(route.surface[found.hint.index]));
  const d = found && describeHint(found.hint, onto);
  $('nav-icon').innerHTML = arrowSvg(d);
  $('nav-dist').textContent = shownDistance(found ? found.distance : left);
  $('nav-text').textContent = left < 25 ? t('Ziel erreicht') : d ? d.text : t('Der Route bis zum Ziel folgen');
  if (left < 25) { if (!nav.said.has('end')) { nav.said.add('end'); say(t('Du hast dein Ziel erreicht.')); } return; }
  if (!d) return;
  const at = announceAt(speed), key = found.hint.index, lower = d.text[0].toLowerCase() + d.text.slice(1);
  if (found.distance <= at.now) {
    if (!nav.said.has(`${key}:now`)) { nav.said.add(`${key}:now`).add(`${key}:early`); say(t('Jetzt {text}.', { text: lower })); }
  } else if (found.distance <= at.early && !nav.said.has(`${key}:early`)) {
    nav.said.add(`${key}:early`);
    say(t('In {dist} {text}.', { dist: spokenDistance(found.distance), text: lower }));
  }
}

function onFix(pos) {
  if (!nav) return;
  const { latitude: lat, longitude: lon, accuracy, speed, heading } = pos.coords;
  const v = Number.isFinite(speed) && speed >= 0 ? speed : 0;
  const near = locate(lat, lon);
  nav.index = near.i;
  if (nav.last) { const step = map.distance(nav.last, [lat, lon]); if (step > 3 && step < 500) { nav.ridden += step; nav.last = [lat, lon]; } } else nav.last = [lat, lon];

  const limit = Math.max(35, accuracy + 15);
  nav.offCount = near.d > limit ? nav.offCount + 1 : 0;
  const off = nav.offCount >= 2;
  if (off && !nav.wasOff) { navigator.vibrate?.([250, 120, 250]); say(t('Du bist abseits der Route.')); }
  nav.wasOff = off;

  // Direction of travel: along the route while on it, otherwise what the GPS reports.
  const seg = Math.min(near.i, route.coords.length - 2);
  const target = !off ? bearing(route.coords[seg], route.coords[seg + 1]) : Number.isFinite(heading) && v > 1.5 ? heading : nav.rot;
  nav.rot += ((target - nav.rot + 540) % 360) - 180;
  nav.pos = [lat, lon];
  const zoom = zoomForSpeed(v);
  if (Math.abs(zoom - nav.zoom) >= 0.25 || !nav.placed) nav.zoom = zoom;
  // While the rider looks around, the map stays where they put it and only the position dot moves.
  if (nav.free) nav.dot.setLatLng(nav.pos);
  else {
    turnNavMap();
    map.setView(nav.pos, navZoom(), { animate: nav.placed, duration: 0.9, easeLinearity: 1 });
  }
  nav.placed = true;

  // The ridden part of the line disappears, and stays gone when the app is closed and opened again.
  const left = Math.max(0, route.distance - near.along);
  if (!off) {
    drawRoute(near);
    const seen = { i: near.i, lat: near.lat, lon: near.lon, along: near.along, ridden: nav.ridden, seconds: (Date.now() - nav.startedAt) / 1000 };
    if (left < 25) setProgress(null);
    else if (!progress || Math.abs(near.along - nav.savedAlong) >= 30) { nav.savedAlong = near.along; setProgress(seen); }
    else progress = seen;
  }

  $('nav-left').textContent = left >= 1000 ? `${fmt(left / 1000, 1)} km` : `${fmt(left)} m`;
  $('nav-speed').textContent = Number.isFinite(speed) && speed >= 0 ? `${fmt(speed * 3.6)} km/h` : '–';
  if (nav.statsAlong === null || Math.abs(near.along - nav.statsAlong) >= 100 || left < 25) {
    nav.statsAlong = near.along;
    $('nav-wh').textContent = `${fmt(energyFrom(near.i))} Wh`;
  }
  showHint(near, v);

  $('nav-warn').hidden = !off;
  if (off) {
    $('nav-warn').textContent = t('Abseits der Route: {m} m', { m: fmt(near.d) });
    nav.line.setLatLngs([[lat, lon], [near.lat, near.lon]]).addTo(map);
  } else map.removeLayer(nav.line);
  $('nav-msg').textContent = t('GPS-Genauigkeit ca. {m} m · © OpenStreetMap', { m: fmt(accuracy) });
}

function onGpsError(err) {
  if (!nav) return;
  $('nav-msg').textContent = err.code === 1
    ? t('GPS ist blockiert. Erlaube den Standort für diese Seite in den Einstellungen.')
    : t('Kein GPS-Signal. Die Route bleibt sichtbar.');
}

async function keepScreenOn() {
  try { if (nav && !nav.lock) { nav.lock = await navigator.wakeLock?.request('screen'); nav.lock?.addEventListener('release', () => { if (nav) nav.lock = null; }); } } catch { /* unsupported or denied */ }
}

const NAV_HANDLERS = ['dragging', 'touchZoom', 'doubleClickZoom', 'scrollWheelZoom', 'boxZoom', 'keyboard'];
function renderSound() {
  $('nav-sound').textContent = nav.sound ? t('Ansagen: an') : t('Ansagen: aus');
  $('nav-sound').setAttribute('aria-pressed', nav.sound);
}

function startNav() {
  if (!route) return;
  if (!navigator.geolocation) return status(t('Dieses Gerät bietet kein GPS im Browser.'), true);
  let sound = true;
  try { sound = localStorage.getItem(VOICE) !== 'off'; } catch { /* default on */ }
  nav = {
    index: progress?.i ?? null, offCount: 0, wasOff: false, statsAlong: null, savedAlong: progress?.along ?? 0, lock: null, sound, said: new Set(),
    rot: bearing(route.coords[progress?.i ?? 0], route.coords[(progress?.i ?? 0) + 1]), zoom: 17, zoomShift: 0, placed: false,
    // A ride that was interrupted goes on where it stopped, clock included.
    startedAt: Date.now() - (progress?.seconds ?? 0) * 1000, ridden: progress?.ridden ?? 0, last: null,
    line: L.polyline([], { color: '#ff5a4d', weight: 6, dashArray: '4 8' }),
    free: false, pos: null, shownRot: 0, dot: L.circleMarker([0, 0], { radius: 11, color: '#fff', weight: 3, fillColor: '#2f8cff', fillOpacity: 1, interactive: false }),
  };
  $('nav-recenter').hidden = true; document.querySelector('.nav-me').hidden = false;
  // Spoken inside the tap, which is what phones require before a page may talk.
  say(t('Navigation gestartet.'));
  document.body.classList.add('navigating');
  map.removeLayer(pinLayer); map.removeLayer(cursor); map.removeLayer(meDot); map.removeLayer(meRange);
  for (const h of NAV_HANDLERS) map[h].disable();
  map.options.zoomSnap = 0;
  $('nav').hidden = false; $('nav-warn').hidden = true; $('nav-msg').textContent = t('Suche GPS …');
  $('nav-text').textContent = t('Suche GPS …'); $('nav-dist').textContent = '–'; $('nav-icon').innerHTML = arrowSvg(null);
  for (const id of ['nav-left', 'nav-speed', 'nav-wh']) $(id).textContent = '–';
  $('nav-clock').textContent = clock(progress?.seconds ?? 0);
  $('nav-zauto').hidden = true;
  renderSound();
  layoutNavMap(); turnNavMap();
  map.setView(progress ? [progress.lat, progress.lon] : [route.coords[0][1], route.coords[0][0]], nav.zoom, { animate: false });
  drawRoute();
  nav.timer = setInterval(() => { if (nav) $('nav-clock').textContent = clock((Date.now() - nav.startedAt) / 1000); }, 1000);
  nav.watch = navigator.geolocation.watchPosition(onFix, onGpsError, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
  keepScreenOn();
}

function stopNav() {
  if (!nav) return;
  navigator.geolocation.clearWatch(nav.watch);
  clearInterval(nav.timer);
  nav.lock?.release().catch(() => {});
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  map.removeLayer(nav.line); map.removeLayer(nav.dot);
  const seconds = (Date.now() - nav.startedAt) / 1000, ridden = nav.ridden;
  if (progress) setProgress({ ...progress, ridden, seconds });
  nav = null;
  document.body.classList.remove('navigating');
  for (const k of ['width', 'height', 'left', 'top', 'transform']) mapEl.style[k] = '';
  for (const h of NAV_HANDLERS) map[h].enable();
  map.options.zoomSnap = 1;
  $('nav').hidden = true;
  pinLayer.addTo(map);
  map.invalidateSize({ animate: false });
  drawRoute(); renderStats();
  map.fitBounds(routeAhead().coords.map((c) => [c[1], c[0]]), { padding: [30, 30], animate: false });
  status(t('Fahrt beendet: {km} km in {time}', { km: fmt(ridden / 1000, 1), time: clock(seconds) }));
}

$('nav-start').addEventListener('click', startNav);
$('nav-stop').addEventListener('click', stopNav);
$('ride-reset').addEventListener('click', () => { setProgress(null); drawRoute(); renderStats(); map.fitBounds(route.coords.map((c) => [c[1], c[0]]), { padding: [30, 30] }); });
// Closing the app in the middle of a ride must not lose the last metres.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && nav && progress) setProgress({ ...progress, ridden: nav.ridden, seconds: (Date.now() - nav.startedAt) / 1000 }); });
$('nav-sound').addEventListener('click', () => {
  if (!nav) return;
  nav.sound = !nav.sound;
  try { localStorage.setItem(VOICE, nav.sound ? 'on' : 'off'); } catch { /* optional */ }
  renderSound();
  if (nav.sound) say(t('Ansagen sind an.')); else speechSynthesis?.cancel();
});
addEventListener('resize', () => { if (nav) layoutNavMap(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepScreenOn(); });

$('preset').append(new Option(t('Eigene Werte'), ''), ...Object.entries(PRESETS).map(([k, p]) => new Option(t(p.name), k)));
$('preset').addEventListener('change', (e) => {
  if (!e.target.value) return;
  const preset = PRESETS[e.target.value], changed = bike.type !== preset.type;
  bike = { ...preset };
  setVehicle(preset.type); saveBike(); renderBikeForm();
  if (changed) update(); else renderStats();
});
$('vehicle').addEventListener('change', (e) => {
  if (setVehicle(e.target.value)) { $('preset').value = ''; saveBike(); update(); }
});
$('risk').addEventListener('change', () => { renderAccessCard(); update(); });
// Freehand drawing: hold a finger on the map, then drag to trace a way. A short tap still sets a single pin.
const HOLD_MS = 400, MAX_PINS = 150;
let stroke = null, strokeEndedAt = 0;
const mapEl = $('map');
function strokePoint(ev) {
  const r = mapEl.getBoundingClientRect();
  return [ev.clientX - r.left, ev.clientY - r.top];
}
function endStroke(commit) {
  if (!stroke) return;
  clearTimeout(stroke.timer);
  const s = stroke;
  stroke = null;
  if (!s.line) return;
  map.removeLayer(s.line);
  mapEl.classList.remove('drawing');
  map.dragging.enable();
  strokeEndedAt = Date.now();
  const px = simplify(s.px, 3).slice(0, 400);
  if (!commit || px.length < 2 || Math.hypot(px.at(-1)[0] - px[0][0], px.at(-1)[1] - px[0][1]) + px.length < 12) return;
  if (points.length >= MAX_PINS) return status(t('Maximal {n} Punkte.', { n: MAX_PINS }), true);
  const traced = px.map((p) => { const g = map.containerPointToLatLng(p); return [g.lng, g.lat]; });
  // The line leads from the last pin through the traced points to a new pin at its end.
  if (!points.length) points.push(traced.shift());
  const end = traced.pop();
  points.at(-1)[2] = traced.length ? traced : true;
  points.push(end);
  update();
}
mapEl.addEventListener('pointerdown', (ev) => {
  if (stroke) return endStroke(false); // a second finger: this is a pinch, not a drawing
  if (nav || !$('freehand').checked || !ev.isPrimary || ev.button !== 0 || ev.target.closest('.leaflet-control, .leaflet-marker-icon, .back')) return;
  const start = strokePoint(ev);
  stroke = { id: ev.pointerId, px: [start], line: null, timer: setTimeout(() => {
    if (!stroke) return;
    map.dragging.disable();
    mapEl.classList.add('drawing');
    stroke.line = L.polyline([map.containerPointToLatLng(start)], { color: '#a58bd1', weight: 5, interactive: false }).addTo(map);
    navigator.vibrate?.(30);
  }, HOLD_MS) };
});
addEventListener('pointermove', (ev) => {
  if (!stroke || ev.pointerId !== stroke.id) return;
  const p = strokePoint(ev);
  if (!stroke.line) {
    // Moving before the hold time is up means panning the map.
    if (Math.hypot(p[0] - stroke.px[0][0], p[1] - stroke.px[0][1]) > 8) endStroke(false);
    return;
  }
  ev.preventDefault();
  stroke.px.push(p);
  stroke.line.addLatLng(map.containerPointToLatLng(p));
}, { passive: false });
addEventListener('pointerup', (ev) => { if (stroke && ev.pointerId === stroke.id) endStroke(true); });
addEventListener('pointercancel', (ev) => { if (stroke && ev.pointerId === stroke.id) endStroke(false); });
// While a line is being drawn the page must not scroll or select text.
mapEl.addEventListener('touchmove', (ev) => { if (stroke?.line) ev.preventDefault(); }, { passive: false });
mapEl.addEventListener('contextmenu', (ev) => { if ($('freehand').checked) ev.preventDefault(); });

function addPin(lng, lat) {
  if (nav) return;
  if (!editing) return lockedNote();
  if (points.length >= MAX_PINS) return status(t('Maximal {n} Punkte.', { n: MAX_PINS }), true);
  if ($('freehand').checked && points.length) points.at(-1)[2] = true;
  points.push([lng, lat]); update();
}
const places = initPlaces(map, { addRoutePin: addPin });

// A place found by the search becomes a start, a destination or a stop. The route stays editable as usual.
// Room is left for the search bar at the top and the buttons at the right.
function showWholeRoute() { if (points.length > 1) map.fitBounds(points.map((p) => [p[1], p[0]]), { paddingTopLeft: [30, 70], paddingBottomRight: [60, 70] }); }
function usePlace(change) {
  if (points.length >= MAX_PINS) return status(t('Maximal {n} Punkte.', { n: MAX_PINS }), true);
  setEditing(true); change(); search.clear(); showWholeRoute(); update();
}
function actionsFor(place) {
  const p = [place.lon, place.lat];
  if (!points.length) {
    return [
      { label: t('Route von meinem Standort'), primary: true, run: async () => {
        const me = await locateMe();
        if (me) usePlace(() => { points = [[me[1], me[0]], p]; });
      } },
      { label: t('Hier starten'), run: () => usePlace(() => { points = [p]; }) },
    ];
  }
  return [
    { label: t('Als Ziel anhängen'), primary: true, run: () => usePlace(() => { points.push(p); }) },
    ...(points.length >= 2 ? [{ label: t('Als Zwischenstopp einfügen'), run: () => usePlace(() => {
      insertPoint(points, bestInsert(points, p[0], p[1]), p[0], p[1]);
    }) }] : []),
    { label: t('Als Start setzen'), run: () => usePlace(() => { points.unshift(p); }) },
  ];
}
const search = initSearch(map, { actionsFor });
// A tap that only closes an open card does nothing else.
let popupClosedAt = 0;
map.on('popupclose', () => { popupClosedAt = Date.now(); });
const flat = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos(b[1] * Math.PI / 180), a[1] - b[1]);
map.on('click', (e) => {
  if (nav || Date.now() - strokeEndedAt < 500 || Date.now() - popupClosedAt < 300 || places.consumeClick(e.latlng)) return;
  const p = [e.latlng.lng, e.latlng.lat];
  // With a route in place a tap can mean a detour or a new destination: ask, and offer the likelier one first.
  if (points.length < 2 || !editing || $('freehand').checked) return addPin(p[0], p[1]);
  if (points.length >= MAX_PINS) return status(t('Maximal {n} Punkte.', { n: MAX_PINS }), true);
  const k = bestInsert(points, p[0], p[1]);
  const detour = flat(points[k - 1], p) + flat(p, points[k]) - flat(points[k - 1], points[k]), onward = flat(points.at(-1), p);
  const via = { label: t('Umweg über diesen Punkt'), run: () => { insertPoint(points, k, p[0], p[1]); update(); } };
  const end = { label: t('Als neues Ziel anhängen'), run: () => addPin(p[0], p[1]) };
  const first = detour <= onward ? via : end;
  first.primary = true;
  choose(e.latlng, t('Punkt setzen'), first === via ? [via, end] : [end, via]);
});
// Tapping the route line puts a new pin right there, in the right place of the order. Then it can be dragged.
function pinOnLine(e) {
  L.DomEvent.stopPropagation(e);
  if (nav || !route) return;
  if (!editing) return lockedNote();
  if (points.length >= MAX_PINS) return status(t('Maximal {n} Punkte.', { n: MAX_PINS }), true);
  const { lng, lat } = e.latlng;
  insertPoint(points, legAt(route, points, lng, lat), lng, lat);
  note(t('Neuer Punkt gesetzt. Zieh ihn auf den Weg, den du fahren willst.'));
  update();
}
$('direct').addEventListener('change', update);
// Asphalt and gravel can each be switched off, but not both: some way is always needed.
for (const [id, other] of [['paved-ok', 'unpaved-ok'], ['unpaved-ok', 'paved-ok']]) {
  $(id).addEventListener('change', () => {
    if (!$(id).checked && !$(other).checked) { $(other).checked = true; note(t('Eine Wegart muss bleiben. Die andere ist wieder an.')); }
    else if (!$('paved-ok').checked) note(t('Ohne Asphalt sucht ein langsamerer Dienst nach Feld- und Schotterwegen.'));
    else if (!$('unpaved-ok').checked) note(t('Ohne Schotter sucht ein langsamerer Dienst nach Asphaltstraßen.'));
    else note('');
    update();
  });
}
$('freehand').addEventListener('change', () => {
  $('tool-note').textContent = $('freehand').checked ? t('Freihand: Tippen setzt eine gerade Linie. Halten und ziehen zeichnet den Weg nach.') : '';
  if ($('freehand').checked) setTimeout(() => { $('tool-note').textContent = ''; }, 6000);
});
for (const id of ['undo', 'undo-menu']) $(id).addEventListener('click', () => { points.pop(); if (points.length) points.at(-1).length = 2; update(); });
$('clear').addEventListener('click', () => {
  if (points.length > 2 && !confirm(t('Alle {n} Punkte und die Route löschen?', { n: points.length }))) return;
  points = []; update();
});
$('gpx').addEventListener('click', exportGpx);
$('share-trip').addEventListener('click', shareTrip);
$('open-shared').addEventListener('click', () => {
  const text = prompt(t('Füge hier den Link ein, den du bekommen hast:'));
  if (text) openShared(text);
});
renderBikeForm();
renderAccessCard();
restoreTrip();
setEditing(editing);

// Phone: the menu is a bottom sheet. Swipe down for a full-screen map, swipe up to bring it back to half height.
const panel = document.querySelector('.panel');
let swipe = null;
function setSheet(open) {
  panel.classList.toggle('collapsed', !open);
  $('sheet-handle').setAttribute('aria-expanded', open);
  if (!open) panel.scrollTop = 0;
}
$('sheet-handle').addEventListener('click', () => setSheet(panel.classList.contains('collapsed')));
panel.addEventListener('touchstart', (e) => {
  // A swipe down only closes the sheet when its content is already scrolled to the top.
  swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY, atTop: panel.scrollTop <= 0 };
}, { passive: true });
panel.addEventListener('touchend', (e) => {
  if (!swipe) return;
  const dx = e.changedTouches[0].clientX - swipe.x, dy = e.changedTouches[0].clientY - swipe.y, start = swipe;
  swipe = null;
  if (Math.abs(dy) < 40 || Math.abs(dy) < Math.abs(dx)) return;
  const collapsed = panel.classList.contains('collapsed');
  if (collapsed && dy < 0) setSheet(true);
  else if (!collapsed && dy > 0 && start.atTop) setSheet(false);
}, { passive: true });
panel.addEventListener('transitionend', (e) => {
  if (e.target !== panel || e.propertyName !== 'height') return;
  map.invalidateSize();
  if (route && !nav) drawChart();
});

// Screens follow the address (#map, #check, #runs), so the phone's back gesture works too.
const SCREENS = ['home', 'map', 'check', 'runs'];
function showScreen() {
  const wanted = location.hash.slice(1), name = SCREENS.includes(wanted) ? wanted : 'home';
  if (nav && name !== 'map') stopNav();
  for (const s of SCREENS) $(`view-${s}`).hidden = s !== name;
  showCheck(name === 'check');
  if (name === 'runs') renderRuns();
  if (name === 'map') {
    // The map is created while hidden and only learns its real size here.
    map.invalidateSize();
    if (route) {
      if (!mapShown) map.fitBounds(routeAhead().coords.map((c) => [c[1], c[0]]), { padding: [30, 30] });
      drawChart();
    }
    mapShown = true;
  }
  document.querySelector(`#view-${name}`).scrollTop = 0;
}
addEventListener('hashchange', showScreen);
showScreen();
// Opened through a shared link: load that route and drop the code from the address.
if (new URLSearchParams(location.search).has('r')) {
  if (!openShared(location.search)) history.replaceState(null, '', location.pathname + location.hash);
}

// The deploy step replaces this stamp, so the start screen shows which version is running.
const BUILD = '28.12.2026 07:37';
$('version').textContent = BUILD.startsWith('BUILD') ? t('Lokale Entwicklungsversion') : t('Version vom {build}', { build: BUILD });
// Fetches every file of the app fresh from the server, past all caches. Routes, spots and runs stay untouched.
$('refresh-app').addEventListener('click', async () => {
  $('refresh-app').disabled = true;
  $('refresh-app').textContent = t('Wird aktualisiert …');
  try {
    const files = ['./', 'style.css', 'app.js', 'check-ui.js', 'motocheck.js', 'i18n.js', 'places.js', 'share.js', 'search.js', 'nav.js', 'energy.js', 'routing.js', 'valhalla.js', 'route.js', 'profile.js', 'sw.js', 'manifest.webmanifest'];
    await Promise.all(files.map((f) => fetch(f, { cache: 'reload' })));
    for (const reg of await navigator.serviceWorker?.getRegistrations() ?? []) await reg.unregister();
    for (const key of await caches.keys()) await caches.delete(key);
    location.replace(`${location.pathname}?v=${Date.now()}`);
  } catch {
    $('refresh-app').disabled = false;
    $('refresh-app').textContent = t('Keine Verbindung. Erneut versuchen');
  }
});
// Language choice on the start screen. Every text is set while the page loads, so a change reloads it.
for (const b of $('lang').children) {
  b.setAttribute('aria-pressed', b.dataset.lang === lang);
  b.addEventListener('click', () => { if (b.dataset.lang !== lang) { setLang(b.dataset.lang); location.reload(); } });
}
if (new URLSearchParams(location.search).has('v')) history.replaceState(null, '', location.pathname + location.hash);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
