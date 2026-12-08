// Needle rod maths (plain JS, no three.js, so it can be tested in Node).
// A rod calibration is in the GRIP frame of one controller, metres (same as the knee app, hakak01/Kn33-arthos):
//   tipM = rod tip; axis = unit rod direction, pointing controller -> tip.
// A sample is one grip pose: { R: [9] rotation grip->room, row-major, t: [3] grip position in room (m) }.
import { swingDegFromMean, PIVOT_LIMITS, AXIS_LIMITS } from './calibmath.js';

export const KNEE_KEY = 'knee-mr-settings-v1';     // the knee app's settings: READ ONLY, never written here
export const NEEDLE_CM = { 50: 5.0, 80: 8.0, 90: 8.9 };  // needle length choice (mm) -> length used by the simulator (cm); 90 = the old 8.9 cm
export const GRIP_TO_FRONT_M = 0.045;               // grip point (middle of the handle) to the controller front (knee app, measured on the owner's Quest 3)
export const TIP_CHECK = { seconds: 3, minSamples: 90, minSwingDeg: 10, goodMM: 3 };

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const norm = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => scale(a, 1 / (norm(a) || 1));
const mulMV = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
const valid3 = a => Array.isArray(a) && a.length === 3 && a.every(x => Number.isFinite(+x));

export function emptyRod() {
  return { hasTip: false, tipM: [0, 0, 0], hasAxis: false, axis: [0, 0, -1], tipRmsMM: 0, axisErrDeg: 0, date: '', source: '' };
}

/**
 * Pick one controller's rod out of the knee app's saved settings (already parsed JSON).
 * hand = the real controller ('right' | 'left') that holds the needle rod here.
 * Knee app: settings.calib = the rod on the scope controller (RIGHT unless settings.hands.swap);
 *           settings.probe = the rod on the probe controller (the other one).
 */
export function kneeRodFor(knee, hand) {
  if (!knee || typeof knee !== 'object') return { ok: false, reason: 'No knee app settings in this browser. Open the knee app once on this headset (same web address), or calibrate here.' };
  const swap = !!(knee.hands && knee.hands.swap);
  const key = (hand === 'right') !== swap ? 'calib' : 'probe';
  const c = knee[key];
  const H = hand.toUpperCase();
  if (!c || !c.hasTip || !valid3(c.tipM)) return { ok: false, key, swap, reason: `The knee app has no calibrated rod tip on the ${H} controller.` };
  const tipM = c.tipM.map(Number);
  const hasAxis = !!c.hasAxis && valid3(c.axis) && norm(c.axis.map(Number)) > 0.5;
  let axis = hasAxis ? unit(c.axis.map(Number)) : unit(tipM);
  if (dot(axis, tipM) < 0) axis = scale(axis, -1);   // points controller -> tip
  const rod = { hasTip: true, tipM, hasAxis, axis, tipRmsMM: +c.tipRmsMM || 0, axisErrDeg: +c.axisErrDeg || 0,
    date: String(c.date || ''), source: `knee app (${key === 'calib' ? 'scope rod' : 'probe rod'})` };
  return { ok: true, key, swap, rod };
}

/** Read the knee app's settings text (from localStorage.getItem) and pick the rod. Never writes anything. */
export function kneeRodFromText(text, hand) {
  if (!text) return kneeRodFor(null, hand);
  let knee = null;
  try { knee = JSON.parse(text); } catch (e) { return { ok: false, reason: 'The knee app settings could not be read (not valid JSON).' }; }
  return kneeRodFor(knee, hand);
}

/** Row-major 3×3 rotation from a unit quaternion (x, y, z, w), e.g. XRRigidTransform.orientation. */
export function quatToR(x, y, z, w) {
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
          2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
          2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
}

/** Rod direction in the grip frame: the calibrated axis, or the grip -> tip line when there is no axis. */
export const rodAxis = rod => (rod.hasAxis ? unit(rod.axis) : unit(rod.tipM));

/** How far the rod tip reaches past the controller front (m), along the rod. */
export const rodReachM = rod => dot(rod.tipM, rodAxis(rod)) - GRIP_TO_FRONT_M;

/** Needle from the rod: the rod tip IS the needle tip; the hub is lenM back along the rod. Room, metres. */
export function needleFromRod(R, t, rod, lenM) {
  const tip = add(mulMV(R, rod.tipM), t);
  const dir = unit(mulMV(R, rodAxis(rod)));
  return { tip, dir, hub: sub(tip, scale(dir, lenM)) };
}

/** Grades for the panel: pass / ok / fail, from the knee app's limits. */
export const gradeTip = rmsMM => (rmsMM < PIVOT_LIMITS.goodRmsMM ? 'pass' : rmsMM < PIVOT_LIMITS.okRmsMM ? 'ok' : 'fail');
export const gradeAxis = errDeg => (errDeg < AXIS_LIMITS.goodDeg ? 'pass' : errDeg < AXIS_LIMITS.okDeg ? 'ok' : 'fail');

/** Solve the 6×6 system A x = b (Gaussian elimination, partial pivoting). */
function solve6(A, b) {
  const n = 6, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

/** Plain least-squares pivot fit (no sample limits): Rᵢ·tip + tᵢ = pivot. Returns { tip (grip), pivot (room), rmsMM } or null. */
export function pivotFit(samples) {
  const n = samples.length;
  if (n < 3) return null;
  const A = Array.from({ length: 6 }, () => new Array(6).fill(0)), b = new Array(6).fill(0);
  for (const s of samples) {
    const R = s.R;
    for (let i = 0; i < 3; i++) {
      A[i][i] += 1; A[3 + i][3 + i] += 1;                // RᵀR = I
      for (let j = 0; j < 3; j++) { A[i][3 + j] -= R[j * 3 + i]; A[3 + i][j] -= R[i * 3 + j]; }
      let rt = 0; for (let k = 0; k < 3; k++) rt += R[k * 3 + i] * s.t[k];
      b[i] -= rt; b[3 + i] += s.t[i];
    }
  }
  const x = solve6(A, b);
  if (!x) return null;
  const tip = x.slice(0, 3), pivot = x.slice(3);
  const res = samples.map(s => norm(sub(add(mulMV(s.R, tip), s.t), pivot)));
  return { tip, pivot, rmsMM: Math.sqrt(res.reduce((q, r) => q + r * r, 0) / n) * 1000 };
}

/**
 * Tip check: the tip rests in the dent and the controller rocks in a small circle for about 3 s.
 * distMM = distance between the saved tip and the tip that this rocking shows. Recalibrate when > TIP_CHECK.goodMM.
 */
export function tipCheck(samples, savedTip) {
  const L = TIP_CHECK, n = samples.length;
  if (n < L.minSamples) return { ok: false, n, reason: `Too few tracked frames (${n}). Rock for 3 seconds.` };
  const Rm = new Array(9).fill(0);
  for (const s of samples) for (let k = 0; k < 9; k++) Rm[k] += s.R[k] / n;
  const swingDeg = swingDegFromMean(Rm);
  if (swingDeg < L.minSwingDeg) return { ok: false, n, swingDeg, reason: `Rock more: ${swingDeg.toFixed(0)}°, need ${L.minSwingDeg}°. Make a small circle with the handle, tip still in the dent.` };
  const fit = pivotFit(samples);
  if (!fit) return { ok: false, n, swingDeg, reason: 'Could not solve. Rock in a circle, not in one line.' };
  const distMM = norm(sub(fit.tip, savedTip)) * 1000;
  const pts = samples.map(s => add(mulMV(s.R, savedTip), s.t));
  const c = scale(pts.reduce(add, [0, 0, 0]), 1 / n);
  const wanderMM = Math.max(...pts.map(p => norm(sub(p, c)))) * 1000;
  return { ok: true, n, swingDeg, distMM, wanderMM, fitRmsMM: fit.rmsMM, good: distMM <= L.goodMM, fitTip: fit.tip };
}
