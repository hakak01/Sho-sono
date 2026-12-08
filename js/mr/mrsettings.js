// MR settings and calibrations, saved in this browser (localStorage 'sono-mr-v1'). All lengths in METRES (room = MR 'local-floor').
// The knee app's key ('knee-mr-settings-v1') is only ever READ (js/mr/rodmath.js kneeRodFromText); it is never written here.
import { emptyRod } from './rodmath.js';
import { emptyProbe } from './probecalmath.js';
import { cleanPunctures } from './puncturemath.js';

export const KEY = 'sono-mr-v1';

export function defaults() {
  return {
    v: 1,
    probeHand: 'left',      // the controller that is the probe (matchbox face); the needle rod is on the OTHER controller
    needleMM: 90,           // 50 | 80 | 90 (js/mr/rodmath.js NEEDLE_CM)
    look: 'ghost',          // patient look in MR: 'hidden' | 'ghost' | 'solid'
    rods: { right: emptyRod(), left: emptyRod() },   // rod calibration of each controller (grip frame)
    probes: { left: emptyProbe(), right: emptyProbe() },   // probe face (matchbox) calibration of each controller (grip frame): c, b, u
    // block: the three stickers in the room; anchor = Quest persistent anchor at sticker 1, rel = the stickers in its frame
    block: { has: false, date: '', p1: [0, 0, 0], p2: [0, 0, 0], p3: [0, 0, 0], warnings: [],
      anchorId: '', relHas: false, rel: { p1: [0, 0, 0], p2: [0, 0, 0], p3: [0, 0, 0] } },
    // patient on the block: extra quarter turns per case, shift (cm) towards the head end and the far side (negative = foot / near)
    patient: { turns: {}, shiftCm: { head: 0, far: 0 } },
    // S3: holes in the foam top (block frame, mm: [a = towards sticker 3, c = towards sticker 2]) and their dots on the block
    punctures: [], showHoles: false,
    planeBar: false,        // S3: the coach plane bar under the image in MR (off by default; it also needs coach on)
  };
}

export const mrs = defaults();

const isVec = a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
/** Copy saved values over the defaults, keeping only keys and types the defaults know. */
function mergeInto(t, s) {
  if (!s || typeof s !== 'object') return;
  for (const k of Object.keys(t)) {
    if (!(k in s)) continue;
    const a = t[k], b = s[k];
    if (Array.isArray(a)) {
      if (k === 'punctures') t[k] = cleanPunctures(b);
      else if (a.length === 3 && typeof a[0] === 'number') { if (isVec(b)) t[k] = b.slice(); }
      else if (Array.isArray(b)) t[k] = b.filter(x => typeof x === 'string');
    } else if (a && typeof a === 'object') {
      if (k === 'turns') { if (b && typeof b === 'object') for (const c of Object.keys(b)) if (Number.isFinite(b[c])) a[c] = b[c]; }
      else mergeInto(a, b);
    } else if (typeof a === typeof b) t[k] = b;
  }
}

export function load() {
  try { const text = localStorage.getItem(KEY); if (text) mergeInto(mrs, JSON.parse(text)); } catch (e) { /* nothing saved or private mode */ }
  if (mrs.probeHand !== 'right') mrs.probeHand = 'left';
  if (![50, 80, 90].includes(mrs.needleMM)) mrs.needleMM = 90;
  if (!['hidden', 'ghost', 'solid'].includes(mrs.look)) mrs.look = 'ghost';
  return mrs;
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(mrs)); } catch (e) { /* private mode: works, but nothing is kept */ }
}

export const needleHand = () => (mrs.probeHand === 'left' ? 'right' : 'left');
export const stamp = () => new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
