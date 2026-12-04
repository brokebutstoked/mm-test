import { METRICS, STILL, analyze } from './motocheck.js';

const $ = (id) => document.getElementById(id);
const RUNS = 'motomaps.runs', PREFS = 'motomaps.check', MAX_RUNS = 10;

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function store(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* optional */ } }

const savedPrefs = load(PREFS, {});
const prefs = { unit: savedPrefs.unit === 'mph' ? 'mph' : 'kmh', target: [0, 1, 2, 3].includes(savedPrefs.target) ? savedPrefs.target : 1 };
let runs = Array.isArray(load(RUNS, [])) ? load(RUNS, []).filter((r) => r && typeof r.title === 'string' && r.times) : [];

let visible = false, watch = null, lock = null;
let state = 'idle'; // idle | armed | running | done
let samples = [], result = null, lastFix = null, lastSampleAt = 0, speed = null;

const fmtT = (s) => (Number.isFinite(s) ? `${s.toFixed(1).replace('.', ',')} s` : '–');
const fmtV = (v) => `${Math.round(v * METRICS[prefs.unit].perMs)} ${METRICS[prefs.unit].unit}`;
function fmtD(m) {
  if (prefs.unit === 'mph') return `${(m / 1609.344).toFixed(2).replace('.', ',')} mi`;
  return m >= 1000 ? `${(m / 1000).toFixed(2).replace('.', ',')} km` : `${Math.round(m)} m`;
}
const measuring = () => state === 'armed' || state === 'running';

function haversine(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

function onFix(pos) {
  const { latitude: lat, longitude: lon, accuracy, speed: gpsSpeed } = pos.coords;
  const t = pos.timestamp / 1000;
  if (lastFix && t <= lastFix.t) return;
  // Some devices report no speed. Then it is derived from the positions, which is much noisier.
  const derived = !(Number.isFinite(gpsSpeed) && gpsSpeed >= 0);
  speed = derived ? (lastFix ? haversine(lastFix, { lat, lon }) / (t - lastFix.t) : 0) : gpsSpeed;
  lastFix = { t, lat, lon };
  lastSampleAt = performance.now();

  $('c-gps').textContent = `GPS ±${Math.round(accuracy)} m${accuracy > 20 ? ' · ungenau, Messung unzuverlässig' : ''}${derived ? ' · Tempo aus Position geschätzt' : ''}`;
  $('c-gps').classList.toggle('error', accuracy > 20);

  if (measuring()) {
    samples.push({ t, v: speed });
    const r = analyze(samples);
    if (!r.started) samples = samples.slice(-2);
    else { state = 'running'; result = r; if (r.done) finish(); }
  }
  render();
}

function onGpsError(err) {
  $('c-gps').textContent = err.code === 1
    ? 'GPS ist blockiert. Erlaube den Standort für diese Seite in den Einstellungen.'
    : 'Kein GPS-Signal. Geh ins Freie und warte kurz.';
  $('c-gps').classList.add('error');
}

async function keepScreenOn() {
  try {
    if (watch !== null && !lock && document.visibilityState === 'visible') {
      lock = await navigator.wakeLock?.request('screen');
      lock?.addEventListener('release', () => { lock = null; });
    }
  } catch { /* unsupported or denied */ }
}

function syncGps() {
  const want = visible || measuring();
  if (want && watch === null) {
    if (!navigator.geolocation) { $('c-gps').textContent = 'Dieses Gerät bietet kein GPS im Browser.'; return; }
    watch = navigator.geolocation.watchPosition(onFix, onGpsError, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    keepScreenOn();
  } else if (!want && watch !== null) {
    navigator.geolocation.clearWatch(watch);
    watch = null; lastFix = null; speed = null;
    lock?.release().catch(() => {});
  }
}

function finish() {
  state = 'done';
  samples = [];
  render();
  syncGps();
}

function elapsedNow() {
  if (!result) return null;
  return state === 'running' ? result.elapsed + (performance.now() - lastSampleAt) / 1000 : result.elapsed;
}

function tile(label, value, extra = '') {
  const div = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
  dt.textContent = label; dd.textContent = value;
  if (extra) div.className = extra;
  div.append(dt, dd);
  return div;
}

function render() {
  const m = METRICS[prefs.unit], target = m.speeds[prefs.target], times = result?.times ?? {};
  $('c-speed').textContent = speed === null ? '–' : Math.round(speed * m.perMs);
  $('c-unit').textContent = m.unit;
  for (const b of $('unit').children) b.setAttribute('aria-pressed', b.dataset.unit === prefs.unit);
  $('targets').replaceChildren(...m.speeds.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = s.label; b.setAttribute('aria-pressed', i === prefs.target);
    b.addEventListener('click', () => { prefs.target = i; store(PREFS, prefs); render(); });
    return b;
  }));

  $('c-action').textContent = measuring() ? 'Stopp' : state === 'done' ? 'Neue Messung' : 'Messung starten';
  $('c-action').classList.toggle('stop', measuring());
  const hasTime = Object.keys(times).length > 0;
  $('c-state').textContent = state === 'armed'
    ? (speed === null ? 'Warte auf GPS …' : speed < STILL ? 'Bereit. Die Zeit startet, sobald du losfährst.' : 'Bitte anhalten. Die Messung startet aus dem Stand.')
    : state === 'running' ? 'Messung läuft. Endet automatisch, wenn du wieder stehst.'
    : state === 'done' ? (hasTime ? 'Messung beendet.' : 'Messung beendet, aber kein Messwert erreicht.')
    : 'Anhalten, „Messung starten“ tippen, dann losfahren.';

  $('c-hero-label').textContent = `${target.label} ${m.unit}`;
  $('c-hero').textContent = fmtT(times[target.key]);
  $('c-results').replaceChildren(
    ...m.speeds.map((s, i) => tile(`${s.label} ${m.unit}`, fmtT(times[s.key]), i === prefs.target ? 'on' : '')),
    ...m.dists.map((d) => tile(`Zeit bis ${d.label}`, fmtT(times[d.key]))),
    tile('Höchsttempo', result ? fmtV(result.vmax) : '–'),
    tile('Strecke', result ? fmtD(result.dist) : '–'),
    tile('Laufzeit', fmtT(elapsedNow())),
  );

  const full = runs.length >= MAX_RUNS;
  $('c-save').hidden = !(state === 'done' && hasTime);
  $('c-save-btn').disabled = full;
  $('c-save-msg').textContent = full && !$('c-save').hidden ? `${MAX_RUNS} von ${MAX_RUNS} Plätzen belegt. Lösche zuerst einen Lauf.` : '';
  renderTable();
}

function renderTable() {
  const m = METRICS[prefs.unit], cols = [...m.speeds.map((s) => ({ ...s, label: `${s.label} ${m.unit}` })), ...m.dists];
  $('c-count').textContent = `${runs.length}/${MAX_RUNS}`;
  $('c-empty').hidden = runs.length > 0;
  $('c-table-wrap').hidden = runs.length === 0;
  const head = document.createElement('tr');
  for (const text of ['Titel', ...cols.map((c) => c.label), 'Höchsttempo', '']) {
    const th = document.createElement('th'); th.textContent = text; head.append(th);
  }
  // Mark the best value of each column once there is something to compare.
  const best = {};
  for (const c of cols) {
    const values = runs.map((r) => r.times[c.key]).filter(Number.isFinite);
    if (values.length > 1) best[c.key] = Math.min(...values);
  }
  const speeds = runs.map((r) => r.vmax).filter(Number.isFinite);
  const bestV = speeds.length > 1 ? Math.max(...speeds) : null;
  const rows = runs.map((r) => {
    const tr = document.createElement('tr'), th = document.createElement('th'), date = document.createElement('small');
    date.textContent = new Date(r.date).toLocaleDateString('de-DE');
    th.append(r.title, date);
    tr.append(th);
    for (const c of cols) {
      const td = document.createElement('td');
      td.textContent = fmtT(r.times[c.key]);
      if (Number.isFinite(r.times[c.key]) && r.times[c.key] === best[c.key]) td.className = 'best';
      tr.append(td);
    }
    const v = document.createElement('td');
    v.textContent = Number.isFinite(r.vmax) ? fmtV(r.vmax) : '–';
    if (bestV !== null && r.vmax === bestV) v.className = 'best';
    const del = document.createElement('td'), btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'del'; btn.textContent = '✕'; btn.setAttribute('aria-label', `Lauf „${r.title}“ löschen`);
    btn.addEventListener('click', () => {
      if (!confirm(`Lauf „${r.title}“ löschen?`)) return;
      runs = runs.filter((x) => x.id !== r.id); store(RUNS, runs); render();
    });
    del.append(btn);
    tr.append(v, del);
    return tr;
  });
  $('c-table').replaceChildren(head, ...rows);
}

$('c-action').addEventListener('click', () => {
  if (measuring()) finish();
  else { state = 'armed'; samples = []; result = null; $('c-title').value = ''; syncGps(); render(); }
});
for (const b of $('unit').children) {
  b.addEventListener('click', () => { prefs.unit = b.dataset.unit; store(PREFS, prefs); render(); });
}
$('c-save-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (state !== 'done' || !result || runs.length >= MAX_RUNS) return;
  const title = $('c-title').value.trim() || `Lauf ${new Date().toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}`;
  runs.unshift({ id: Date.now(), title, date: Date.now(), times: result.times, vmax: result.vmax, dist: result.dist });
  store(RUNS, runs);
  state = 'idle'; result = null;
  render();
});
setInterval(() => { if (state === 'running' && visible) render(); }, 200);
document.addEventListener('visibilitychange', keepScreenOn);

export function showCheck(on) {
  visible = on;
  syncGps();
  if (on) render();
}
