// Block calibration and patient placement maths (plain JS, no three.js, so it can be tested in Node).
// Room = the MR 'local-floor' frame: metres, y up.
// Stickers on the block top: 1 = head end, near corner (your side); 2 = head end, far corner; 3 = foot end, near corner.
// Block frame: origin = sticker 1; long = 1->3 (towards the feet); across = 1->2 made perpendicular to long;
// up = top-surface normal pointing away from the table; top centre = midpoint of stickers 2 and 3.

export const BLOCK_LIMITS = {
  min13M: 0.20,          // stickers 1-3 at least 20 cm apart
  min12M: 0.15,          // stickers 1-2 at least 15 cm apart
  maxCornerOffDeg: 10,   // the corner angle at sticker 1 within 90 +- 10 degrees
  maxTiltDeg: 10,        // the top within 10 degrees of level
  steadyS: 0.5,          // a sticker touch averages this much time
  steadyMaxMM: 1,        // ... and is rejected if the tip moved more than this (from the average)
  checkGoodMM: 3,        // "Check: touch sticker 1" is good up to this error
};

// ---------- tiny vector helpers ----------
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const norm = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => scale(a, 1 / (norm(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const perp = (v, n) => sub(v, scale(n, dot(v, n)));          // part of v at right angles to the unit vector n
const DEG = 180 / Math.PI;
export const angleDeg = (a, b) => Math.atan2(norm(cross(a, b)), dot(a, b)) * DEG;
export const dist = (a, b) => norm(sub(a, b));
const mulMV = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
const mulMtV = (M, v) => [M[0] * v[0] + M[3] * v[1] + M[6] * v[2], M[1] * v[0] + M[4] * v[1] + M[7] * v[2], M[2] * v[0] + M[5] * v[1] + M[8] * v[2]];

/**
 * Block frame from the three touched stickers (room, metres).
 * Returns { ok, reason, p1, p2, p3, origin, long, across, up, head, centre, len13M, len12M, cornerDeg, tiltDeg, widthM, warnings[] }.
 * head = -long (towards the head end). warnings are texts; the frame is still usable when there are warnings.
 */
export function blockFrame(p1, p2, p3, worldUp = [0, 1, 0]) {
  const L = BLOCK_LIMITS;
  const v13 = sub(p3, p1), v12 = sub(p2, p1);
  const len13M = norm(v13), len12M = norm(v12);
  if (len13M < 0.01 || len12M < 0.01) return { ok: false, reason: 'Two stickers were touched at the same place. Calibrate the block again.' };
  const long = unit(v13);
  const acrossRaw = perp(v12, long);
  if (norm(acrossRaw) < 0.01) return { ok: false, reason: 'The three stickers are in one line. Calibrate the block again.' };
  const across = unit(acrossRaw);
  let up = unit(cross(long, across));
  if (dot(up, worldUp) < 0) up = scale(up, -1);           // away from the table
  const cornerDeg = angleDeg(v12, v13);
  const tiltDeg = angleDeg(up, worldUp);
  const centre = scale(add(p2, p3), 0.5);
  const warnings = [];
  if (len13M < L.min13M) warnings.push(`Stickers 1 and 3 are only ${(len13M * 100).toFixed(1)} cm apart (need ${L.min13M * 100} cm or more). Did you touch the right stickers?`);
  if (len12M < L.min12M) warnings.push(`Stickers 1 and 2 are only ${(len12M * 100).toFixed(1)} cm apart (need ${L.min12M * 100} cm or more). Did you touch the right stickers?`);
  if (Math.abs(cornerDeg - 90) > L.maxCornerOffDeg) warnings.push(`The corner at sticker 1 is ${cornerDeg.toFixed(0)}° (should be about 90°). Check stickers 2 and 3.`);
  if (tiltDeg > L.maxTiltDeg) warnings.push(`The block top is tilted ${tiltDeg.toFixed(0)}° from level. Is the block flat on the table?`);
  return { ok: true, reason: '', p1, p2, p3, origin: p1, long, across, up, head: scale(long, -1), centre,
    len13M, len12M, widthM: dot(v12, across), cornerDeg, tiltDeg, warnings };
}

/**
 * Average a sticker touch: points = needle tip positions (room, m) over about 0.5 s.
 * Rejected when the tip moved more than maxMM from the average (or too few frames).
 */
export function steadyAverage(points, maxMM = BLOCK_LIMITS.steadyMaxMM) {
  const n = points.length;
  if (n < 5) return { ok: false, n, moveMM: 0, reason: 'Too few tracked frames. Hold still and press again.' };
  const p = scale(points.reduce(add, [0, 0, 0]), 1 / n);
  const moveMM = Math.max(...points.map(q => dist(q, p))) * 1000;
  const ok = moveMM <= maxMM;
  return { ok, n, p, moveMM, reason: ok ? '' : `The tip moved ${moveMM.toFixed(1)} mm (limit ${maxMM} mm). Hold still and press again.` };
}

/** "Check: touch sticker 1": error (mm) between the touched point and the saved sticker 1. */
export function checkTouch(p, sticker) {
  const errMM = dist(p, sticker) * 1000;
  return { errMM, good: errMM <= BLOCK_LIMITS.checkGoodMM };
}

/** Rotate the unit vector v about the unit vector n (v at right angles to n) by k quarter turns. */
function quarterTurns(v, n, k) {
  const kk = ((Math.round(k) % 4) + 4) % 4;
  const w = cross(n, v);
  return [v, w, scale(v, -1), scale(w, -1)][kk];
}

export const HEAD_MIN_SIN = 0.5;   // the head axis must be at least 30° away from the skin normal, else the fallback axis is used

/**
 * Where the patient goes on the block (full 3D rotation, not just yaw).
 * body (patient frame, right-handed, metres; the caller converts from the engine frame):
 *   normal   outward skin normal at the scanning window
 *   head     towards the patient's head
 *   fallback used instead of head when head is within 30° of normal (window on top of the shoulder): towards the neck (medial)
 *   contact  the scanning window point
 * turns = extra quarter turns about the normal ("Turn patient 90°"); shiftCm = { head, far } (negative = foot / near).
 * Result T = { R: [9] row-major, t: [3] }: room = R·p + t. The window lands on the block-top centre (+ shift),
 * the normal points along the block's up, and the head direction (or fallback) points to the head end (sticker 3 -> 1).
 */
export function placeOnBlock(frame, body, turns = 0, shiftCm = { head: 0, far: 0 }) {
  const e3 = unit(body.normal);
  let ref = 'head', h = perp(body.head, e3);
  if (norm(h) < HEAD_MIN_SIN * norm(body.head)) { ref = 'fallback'; h = perp(body.fallback, e3); }
  const e1 = quarterTurns(unit(h), e3, turns);
  const e2 = cross(e3, e1);
  const f3 = frame.up, f1 = unit(perp(frame.head, f3)), f2 = cross(f3, f1);
  const R = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R[i * 3 + j] = f1[i] * e1[j] + f2[i] * e2[j] + f3[i] * e3[j];
  const farDir = unit(perp(frame.across, f3));
  const shiftW = add(scale(f1, (shiftCm.head || 0) / 100), scale(farDir, (shiftCm.far || 0) / 100));
  const target = add(frame.centre, shiftW);
  const t = sub(target, mulMV(R, body.contact));
  return { R, t, ref, target, headNormalDeg: angleDeg(body.head, e3) };
}

/** Apply T to a patient point -> room; and back. */
export const applyT = (T, p) => add(mulMV(T.R, p), T.t);
export const applyInvT = (T, q) => mulMtV(T.R, sub(q, T.t));
/** Determinant of a row-major 3×3 (1 for a proper rotation). */
export const det3 = M => M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]);

/**
 * Where the ultrasound monitor goes: just beyond the far edge of the block, at a comfortable eye height.
 * headY = the viewer's eye height (m). Returns a room point; the caller turns the screen to face the viewer.
 */
export function monitorSpot(frame, headY, beyondM = 0.15) {
  const far = unit(perp(frame.across, frame.up));
  const edge = add(frame.centre, scale(far, Math.max(0, frame.widthM / 2) + beyondM));
  const y = Math.max(frame.centre[1] + 0.25, headY - 0.12);
  return [edge[0], y, edge[2]];
}

// ---------- Quest anchors (same maths as hakak01/Kn33-arthos js/boxmath.js) ----------
// M = XRRigidTransform.matrix of the anchor pose (column-major 4×4).
/** Room point -> anchor frame (Rᵀ (p − t)). */
export function toAnchor(M, p) {
  const d = [p[0] - M[12], p[1] - M[13], p[2] - M[14]];
  return [0, 1, 2].map(c => M[c * 4] * d[0] + M[c * 4 + 1] * d[1] + M[c * 4 + 2] * d[2]);
}
/** Anchor-frame point -> room (R p + t). */
export function fromAnchor(M, p) {
  return [0, 1, 2].map(r => M[r] * p[0] + M[4 + r] * p[1] + M[8 + r] * p[2] + M[12 + r]);
}
