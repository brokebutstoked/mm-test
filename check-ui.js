import { dec, locale, t } from './i18n.js';
import { METRICS, STILL, analyze, curve } from './motocheck.js';

const $ = (id) => document.getElementById(id);
const RUNS = 'motomaps.runs', PREFS = 'motomaps.check', MAX_RUNS = 10;

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function store(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* optional */ } }

const savedPrefs = load(PREFS, {});
const prefs = { unit: savedPrefs.unit === 'mph' ? 'mph' : 'kmh' };
let runs = Array.isArray(load(RUNS, [])) ? load(RUNS, []).filter((r) => r && typeof r.title === 'string' && r.times) : [];

let visible = false, watch = null, lock = null;
let state = 'idle'; // idle | armed | running | done
let samples = [], result = null, lastFix = null, lastSampleAt = 0, speed = null;

const fmtT = (s) => (Number.isFinite(s) ? `${dec(s)} s` : '–');
const fmtV = (v) => `${Math.round(v * METRICS[prefs.unit].perMs)} ${METRICS[prefs.unit].unit}`;
function fmtD(m) {
  if (prefs.unit === 'mph') return `${dec(m / 1609.344, 2)} mi`;
  return m >= 1000 ? `${dec(m / 1000, 2)} km` : `${Math.round(m)} m`;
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

  $('c-gps').textContent = `GPS ±${Math.round(accuracy)} m${accuracy > 20 ? t(' · ungenau, Messung unzuverlässig') : ''}${derived ? t(' · Tempo aus Position geschätzt') : ''}`;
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
    ? t('GPS ist blockiert. Erlaube den Standort für diese Seite in den Einstellungen.')
    : t('Kein GPS-Signal. Geh ins Freie und warte kurz.');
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
    if (!navigator.geolocation) { $('c-gps').textContent = t('Dieses Gerät bietet kein GPS im Browser.'); return; }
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
  if (result) result.curve = curve(samples, result.t0, result.elapsed);
  samples = [];
  render();
  syncGps();
}

function elapsedNow() {
  if (!result) return null;
  return state === 'running' ? result.elapsed + (performance.now() - lastSampleAt) / 1000 : result.elapsed;
}

function row(label, value, cls = '') {
  const div = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
  dt.textContent = label; dd.textContent = value;
  if (cls) div.className = cls;
  div.append(dt, dd);
  return div;
}
// Two columns side by side: speed targets on the left, distances on the right.
function columns(times) {
  const m = METRICS[prefs.unit], wrap = document.createElement('div');
  wrap.className = 'cols';
  const column = (title, items) => {
    const card = document.createElement('section'), h = document.createElement('h2'), dl = document.createElement('dl');
    card.className = 'card'; dl.className = 'rows'; h.textContent = title;
    dl.append(...items.map((it) => row(it.label, Number.isFinite(times[it.key]) ? fmtT(times[it.key]) : '–', Number.isFinite(times[it.key]) ? '' : 'open')));
    card.append(h, dl);
    return card;
  };
  wrap.append(column(t('Geschwindigkeit'), m.speeds), column(t('Distanz'), m.dists));
  return wrap;
}
// Diagram of a finished run: speed over time, with the reached speed targets as dots and the distances as dashed lines.
function chartCard(run) {
  const card = document.createElement('section'), h = document.createElement('h2'), canvas = document.createElement('canvas');
  card.className = 'card run-chart'; h.textContent = t('Tempo über die Zeit');
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', t('Tempo über die Zeit'));
  canvas._run = run;
  card.append(h, canvas);
  return card;
}
function drawCharts() {
  for (const c of document.querySelectorAll('.run-chart canvas')) drawChart(c, c._run);
}
function drawChart(c, run) {
  const w = c.clientWidth, h = c.clientHeight, pts = run.curve;
  if (!w || !h || !pts || pts.length < 2) return;
  const m = METRICS[prefs.unit], dpr = devicePixelRatio || 1, pad = { l: 34, r: 12, t: 22, b: 22 };
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#f28c28';
  const tMax = Math.max(pts.at(-1)[0], 1), top = Math.max(...pts.map((p) => p[1])) * m.perMs;
  const step = top <= 25 ? 5 : top <= 50 ? 10 : top <= 120 ? 20 : 50, vMax = Math.max(step, Math.ceil(top / step) * step);
  const x = (s) => pad.l + s / tMax * (w - pad.l - pad.r), y = (v) => pad.t + (1 - v / vMax) * (h - pad.t - pad.b), base = h - pad.b;
  c.width = w * dpr; c.height = h * dpr;
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  g.font = '11px system-ui'; g.lineWidth = 1;
  // grid: speed left, time below
  const lines = vMax / step > 6 ? step * 2 : step;
  for (let v = 0; v <= vMax; v += lines) {
    g.strokeStyle = '#343b40'; g.beginPath(); g.moveTo(pad.l, y(v)); g.lineTo(w - pad.r, y(v)); g.stroke();
    g.fillStyle = '#a2adb3'; g.textAlign = 'right'; g.fillText(String(v), pad.l - 6, y(v) + 4);
  }
  g.textAlign = 'left'; g.fillText(m.unit, 2, 11);
  for (let i = 0; i <= 4; i++) {
    const s = tMax * i / 4;
    g.textAlign = i === 0 ? 'left' : i === 4 ? 'right' : 'center';
    g.fillText(`${dec(s, tMax < 20 ? 1 : 0)} s`, x(s), h - 6);
  }
  // the curve
  g.beginPath(); g.moveTo(x(0), base);
  for (const [s, v] of pts) g.lineTo(x(s), y(v * m.perMs));
  g.lineTo(x(pts.at(-1)[0]), base); g.closePath();
  g.globalAlpha = 0.25; g.fillStyle = accent; g.fill(); g.globalAlpha = 1;
  g.beginPath();
  pts.forEach(([s, v], i) => (i ? g.lineTo(x(s), y(v * m.perMs)) : g.moveTo(x(s), y(v * m.perMs))));
  g.strokeStyle = accent; g.lineWidth = 2.5; g.lineJoin = 'round'; g.stroke();
  // distances: dashed lines, labels along the top and never on top of each other
  let lastLabel = -Infinity;
  g.lineWidth = 1;
  for (const d of m.dists) {
    const s = run.times[d.key];
    if (!Number.isFinite(s) || s > tMax) continue;
    g.strokeStyle = '#a2adb3'; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(x(s), pad.t); g.lineTo(x(s), base); g.stroke(); g.setLineDash([]);
    const width = g.measureText(d.label).width, left = Math.max(lastLabel + 6, Math.min(x(s) - width / 2, w - pad.r - width));
    g.fillStyle = '#e8edf0'; g.textAlign = 'left'; g.fillText(d.label, left, pad.t - 6);
    lastLabel = left + width;
  }
  // speed targets: a dot where the speed was reached
  for (const sp of m.speeds) {
    const s = run.times[sp.key];
    if (!Number.isFinite(s) || s > tMax) continue;
    const px = x(s), py = y(sp.v * m.perMs), label = `${sp.label.slice(2)} · ${dec(s)} s`;
    g.fillStyle = '#fff'; g.beginPath(); g.arc(px, py, 4, 0, 2 * Math.PI); g.fill();
    g.strokeStyle = accent; g.lineWidth = 2; g.stroke();
    const right = px + 8 + g.measureText(label).width > w - pad.r;
    g.textAlign = right ? 'right' : 'left';
    // a dark outline keeps the label readable where it crosses a line
    g.strokeStyle = '#1e2326'; g.lineWidth = 4; g.strokeText(label, px + (right ? -8 : 8), py + 14);
    g.fillStyle = '#fff'; g.fillText(label, px + (right ? -8 : 8), py + 14);
  }
}

const summary = (vmax, dist, elapsed) => [
  row(t('Höchsttempo'), Number.isFinite(vmax) ? fmtV(vmax) : '–'),
  row(t('Strecke'), Number.isFinite(dist) ? fmtD(dist) : '–'),
  ...(elapsed === undefined ? [] : [row(t('Dauer'), fmtT(elapsed))]),
];

function render() {
  const m = METRICS[prefs.unit], times = result?.times ?? {};
  $('c-speed').textContent = speed === null ? '–' : Math.round(speed * m.perMs);
  $('c-unit').textContent = m.unit;
  for (const b of document.querySelectorAll('.unit-seg button')) b.setAttribute('aria-pressed', b.dataset.unit === prefs.unit);
  $('c-action').textContent = measuring() ? t('Stopp') : state === 'done' ? t('Neue Messung') : t('Messung starten');
  $('c-action').classList.toggle('stop', measuring());
  const hasTime = Object.keys(times).length > 0;
  $('c-state').textContent = state === 'armed'
    ? (speed === null ? t('Warte auf GPS …') : speed < STILL ? t('Bereit. Die Zeit startet, sobald du losfährst.') : t('Bitte anhalten. Die Messung startet aus dem Stand.'))
    : state === 'running' ? t('Messung läuft. Endet automatisch, wenn du wieder stehst.')
    : state === 'done' ? (hasTime ? t('Messung beendet.') : t('Messung beendet, aber kein Messwert erreicht.'))
    : t('Anhalten, „Messung starten“ tippen, dann losfahren.');

  // Results only appear once there is a run to show.
  $('c-result').hidden = !result;
  if (result) {
    $('c-cols').replaceChildren(columns(times));
    $('c-run').replaceChildren(...summary(result.vmax, result.dist, elapsedNow()));
    // The diagram is drawn once the run is over and stays untouched while GPS values keep coming in.
    const shown = $('c-chart').firstChild?.querySelector('canvas');
    if (state !== 'done' || !result.curve) $('c-chart').replaceChildren();
    else if (shown?._run !== result || shown._unit !== prefs.unit) {
      $('c-chart').replaceChildren(chartCard(result));
      $('c-chart').querySelector('canvas')._unit = prefs.unit;
    }
    drawCharts();
  } else $('c-chart').replaceChildren();

  const full = runs.length >= MAX_RUNS;
  $('c-save').hidden = !(state === 'done' && hasTime);
  $('c-save-btn').disabled = full;
  $('c-save-msg').textContent = full && !$('c-save').hidden ? t('{n} von {n} Plätzen belegt. Lösche zuerst einen Lauf.', { n: MAX_RUNS }) : '';
  $('c-count').textContent = `${runs.length}/${MAX_RUNS}`;
}

// Saved runs: one narrow table per group, so it fits a phone without sideways scrolling.
let runsMode = 'speeds', openRun = null;
export function renderRuns() {
  const m = METRICS[prefs.unit];
  for (const b of document.querySelectorAll('.unit-seg button')) b.setAttribute('aria-pressed', b.dataset.unit === prefs.unit);
  for (const b of $('runs-mode').children) b.setAttribute('aria-pressed', b.dataset.mode === runsMode);
  $('c-empty').hidden = runs.length > 0;
  $('c-table').hidden = $('runs-hint').hidden = runs.length === 0;
  const cols = runsMode === 'speeds'
    ? m.speeds.map((s) => ({ label: s.label, get: (r) => r.times[s.key], fmt: fmtT, low: true }))
    : [...m.dists.map((d) => ({ label: d.label, get: (r) => r.times[d.key], fmt: fmtT, low: true })),
      { label: t('Max. {unit}', { unit: m.unit }), get: (r) => r.vmax, fmt: (v) => String(Math.round(v * m.perMs)), low: false }];
  const head = document.createElement('tr');
  for (const text of [runsMode === 'speeds' ? m.unit : t('Zeit bis'), ...cols.map((c) => c.label)]) {
    const th = document.createElement('th'); th.textContent = text; head.append(th);
  }
  // Mark the best value of each column once there is something to compare.
  const best = cols.map((c) => {
    const values = runs.map(c.get).filter(Number.isFinite);
    return values.length > 1 ? (c.low ? Math.min(...values) : Math.max(...values)) : null;
  });
  const rows = runs.flatMap((r) => {
    const tr = document.createElement('tr'), th = document.createElement('th'), date = document.createElement('small');
    tr.className = 'run'; tr.tabIndex = 0; tr.setAttribute('aria-expanded', openRun === r.id);
    date.textContent = new Date(r.date).toLocaleDateString(locale());
    th.append(r.title, date);
    tr.append(th);
    cols.forEach((c, i) => {
      const td = document.createElement('td'), v = c.get(r);
      td.textContent = Number.isFinite(v) ? c.fmt(v) : '–';
      if (Number.isFinite(v) && v === best[i]) td.className = 'best';
      tr.append(td);
    });
    const toggle = () => { openRun = openRun === r.id ? null : r.id; renderRuns(); };
    tr.addEventListener('click', toggle);
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    if (openRun !== r.id) return [tr];

    const detail = document.createElement('tr'), td = document.createElement('td'), dl = document.createElement('dl'), del = document.createElement('button');
    td.colSpan = cols.length + 1; td.className = 'detail'; dl.className = 'trio';
    dl.append(...summary(r.vmax, r.dist));
    del.type = 'button'; del.className = 'del'; del.textContent = t('Diesen Lauf löschen');
    del.addEventListener('click', () => {
      if (!confirm(t('Lauf „{title}“ löschen?', { title: r.title }))) return;
      runs = runs.filter((x) => x.id !== r.id); store(RUNS, runs); openRun = null; renderRuns(); render();
    });
    td.append(columns(r.times), ...(r.curve?.length > 1 ? [chartCard(r)] : []), dl, del); detail.append(td);
    return [tr, detail];
  });
  $('c-table').replaceChildren(head, ...rows);
  drawCharts();
}

$('c-action').addEventListener('click', () => {
  if (measuring()) finish();
  else { state = 'armed'; samples = []; result = null; $('c-title').value = ''; syncGps(); render(); }
});
for (const b of document.querySelectorAll('.unit-seg button')) {
  b.addEventListener('click', () => { prefs.unit = b.dataset.unit; store(PREFS, prefs); render(); renderRuns(); });
}
for (const b of $('runs-mode').children) {
  b.addEventListener('click', () => { runsMode = b.dataset.mode; renderRuns(); });
}
$('c-save-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (state !== 'done' || !result || runs.length >= MAX_RUNS) return;
  const title = $('c-title').value.trim() || t('Lauf {date}', { date: new Date().toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' }) });
  runs.unshift({ id: Date.now(), title, date: Date.now(), times: result.times, vmax: result.vmax, dist: result.dist, curve: result.curve });
  store(RUNS, runs);
  state = 'idle'; result = null;
  render();
});
setInterval(() => { if (state === 'running' && visible) render(); }, 200);
document.addEventListener('visibilitychange', keepScreenOn);
addEventListener('resize', drawCharts);

export function showCheck(on) {
  visible = on;
  syncGps();
  if (on) render();
}
