import { dec, t } from './i18n.js';

// Turn-by-turn guidance: pure helpers, no DOM. Hints are { index, cmd, exit, angle } on route points.
const ORDINALS = [t('erste'), t('zweite'), t('dritte'), t('vierte'), t('fünfte'), t('sechste'), t('siebte'), t('achte')];
// Command numbers as the routing service sends them: 2-4 left, 5-7 right, 8/9 keep, 13/14 roundabout.
const TURNS = {
  2: [t('Links'), -90], 3: [t('Leicht links'), -40], 4: [t('Scharf links'), -140],
  5: [t('Rechts'), 90], 6: [t('Leicht rechts'), 40], 7: [t('Scharf rechts'), 140],
};
const KEEP = { 8: [t('Links halten'), -22], 9: [t('Rechts halten'), 22] };
// What kind of way the turn leads onto. Street names are deliberately left out.
const ONTO = { asphalt: t('die Asphaltstraße'), dirt: t('die Schotterpiste'), feldweg: t('den Feldweg'), pfad: t('den Pfad') };

// What to show and say for a hint, or null when it needs no announcement (straight on).
// kind: the way after the turn ('asphalt', 'dirt', 'feldweg', 'pfad'), if known.
export function describeHint(h, kind) {
  if (h.cmd === 13 || h.cmd === 14) {
    const nth = ORDINALS[h.exit - 1];
    return { kind: 'roundabout', exit: h.exit, text: nth ? t('Im Kreisverkehr die {nth} Ausfahrt nehmen', { nth }) : t('Dem Kreisverkehr folgen') };
  }
  if (h.cmd === 10 || h.cmd === 11 || h.cmd === 15) return { kind: 'uturn', text: t('Bitte wenden') };
  if (KEEP[h.cmd]) return { kind: 'turn', angle: KEEP[h.cmd][1], text: KEEP[h.cmd][0] };
  let turn = TURNS[h.cmd];
  if (!turn && ![1, 12, 16].includes(h.cmd) && Math.abs(h.angle) >= 30) {
    // Unknown command: fall back to the angle.
    const side = h.angle < 0 ? 0 : 3, a = Math.abs(h.angle);
    turn = TURNS[(a < 60 ? 3 : a < 125 ? 2 : 4) + side];
  }
  if (!turn) return null;
  return { kind: 'turn', angle: turn[1], text: ONTO[kind] ? t('{dir} auf {onto} abbiegen', { dir: turn[0], onto: ONTO[kind] }) : t('{dir} abbiegen', { dir: turn[0] }) };
}

// The next announced hint ahead of the rider and the distance to it along the route.
export function nextHint(hints, cum, along) {
  for (const h of hints) {
    const d = cum[h.index] - along;
    if (d > 3 && describeHint(h)) return { hint: h, distance: d };
  }
  return null;
}

// Fast: zoomed out for overview. Slow: zoomed in for detail.
export function zoomForSpeed(ms) {
  const kmh = Math.max(0, ms * 3.6);
  return Math.round(Math.max(15.5, Math.min(18, 18 - (kmh - 10) / 50 * 2.5)) * 4) / 4;
}

// When to speak: an early call and one right at the turn, both further out the faster the rider is.
export function announceAt(ms) {
  return { early: Math.max(150, ms * 12), now: Math.max(25, ms * 3.5) };
}

export function shownDistance(m) {
  if (m >= 1000) return `${dec(m / 1000)} km`;
  return `${Math.max(10, Math.round(m / 10) * 10)} m`;
}
export function spokenDistance(m) {
  if (m >= 1000) { const [a, b] = (m / 1000).toFixed(1).split('.'); return t('{a} Komma {b} Kilometern', { a, b }); }
  return t('{n} Metern', { n: m >= 100 ? Math.round(m / 50) * 50 : Math.max(10, Math.round(m / 10) * 10) });
}
export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// Arrow as SVG markup: a stem from below with an arm bent by the turn angle. Only numbers go in.
export function arrowSvg(d) {
  const open = '<svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">';
  if (!d) return `${open}<path d="M32 56V12M18 26l14-14 14 14"/></svg>`;
  if (d.kind === 'roundabout') return `${open}<circle cx="32" cy="30" r="14"/><path d="M32 60V46"/><text x="32" y="37" text-anchor="middle" font-size="18" font-weight="700" fill="currentColor" stroke="none">${Number(d.exit) || ''}</text></svg>`;
  if (d.kind === 'uturn') return `${open}<path d="M44 56V26a11 11 0 0 0-22 0v22M12 38l10 10 10-10"/></svg>`;
  return `${open}<path d="M32 58V36"/><g transform="rotate(${Number(d.angle)} 32 36)"><path d="M32 36V10M21 21l11-11 11 11"/></g></svg>`;
}
