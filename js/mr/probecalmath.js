// Probe face calibration maths (plain JS, no three.js, so it can be tested in Node).
// The probe face is a matchbox taped to the probe controller. Its calibration is in that controller's GRIP frame (metres):
//   c = face centre, b = beam direction (out of the face, into the patient), u = long axis pointing to the orientation marker.
// A pose is { R: [9] rotation grip -> room, row-major, t: [3] grip position in the room (m) }.
// Block frame: js/mr/blockmath.js blockFrame (centre = the cross, up = away from the table, head = towards the sticker 1 end).
//
// Step A: the face rests flat on the cross, long side on the line, marker towards the HEAD end.
// Step B: the same, turned 180° (marker towards the FOOT end). Placing errors on the cross cancel in the average of A and B,
// and the difference between A and B shows how well the two rests agreed.
import { PROBE_CAL } from './config.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const norm = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => scale(a, 1 / (norm(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const perp = (v, n) => sub(v, scale(n, dot(v, n)));
const DEG = 180 / Math.PI;
export const angleDeg = (a, b) => Math.atan2(norm(cross(a, b)), dot(a, b)) * DEG;
const mulMV = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
const mulMtV = (M, v) => [M[0] * v[0] + M[3] * v[1] + M[6] * v[2], M[1] * v[0] + M[4] * v[1] + M[7] * v[2], M[2] * v[0] + M[5] * v[1] + M[8] * v[2]];
const col = (R, j) => [R[j], R[3 + j], R[6 + j]];

/** Nearest rotation to an averaged 3×3 (row-major), by Gram–Schmidt on the columns (fine for small spreads). */
export function orthonormalize(R) {
  const x = unit(col(R, 0)), y = unit(perp(col(R, 1), x)), z = cross(x, y);
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
}

/** Angle (degrees) of the rotation that takes A to B (both row-major rotations). */
export function rotDeg(A, B) {
  let tr = 0;   // trace(Aᵀ B)
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) tr += A[k * 3 + i] * B[k * 3 + i];
  return Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))) * DEG;
}

/**
 * Average about 0.5 s of grip poses while the probe rests still.
 * Rejected when the grip moved more than maxMM or turned more than maxDeg from the average (or too few frames).
 */
export function averagePoses(samples, maxMM = PROBE_CAL.steadyMaxMM, maxDeg = PROBE_CAL.steadyMaxDeg) {
  const n = samples.length;
  if (n < 5) return { ok: false, n, moveMM: 0, turnDeg: 0, reason: 'Too few tracked frames. Hold still and press again.' };
  const t = scale(samples.reduce((s, p) => add(s, p.t), [0, 0, 0]), 1 / n);
  const Rm = new Array(9).fill(0);
  for (const p of samples) for (let k = 0; k < 9; k++) Rm[k] += p.R[k] / n;
  const R = orthonormalize(Rm);
  const moveMM = Math.max(...samples.map(p => norm(sub(p.t, t)))) * 1000;
  const turnDeg = Math.max(...samples.map(p => rotDeg(p.R, R)));
  const ok = moveMM <= maxMM && turnDeg <= maxDeg;
  const reason = ok ? '' : moveMM > maxMM ? `The probe moved ${moveMM.toFixed(1)} mm (limit ${maxMM} mm). Hold still and press again.`
    : `The probe turned ${turnDeg.toFixed(1)}° (limit ${maxDeg}°). Hold still and press again.`;
  return { ok, n, R, t, moveMM, turnDeg, reason };
}

/** Towards the head end, in the block-top plane. */
const headDir = frame => unit(perp(frame.head, frame.up));

/**
 * One rest on the cross -> the face in the grip frame.
 * markerHead = true for step A (marker towards the head end), false for step B (marker towards the foot end).
 * h = the head direction in the grip frame (A: = u; B: = -u when the probe really was turned 180°).
 */
export function restPose(frame, pose, markerHead) {
  const { R, t } = pose;
  const c = mulMtV(R, sub(frame.centre, t));
  const b = unit(mulMtV(R, scale(frame.up, -1)));
  const h = unit(mulMtV(R, headDir(frame)));
  return { c, b, h, u: markerHead ? h : scale(h, -1) };
}

/** Grade of an A/B difference: 'good' (≤ 3 mm and 3°), 'ok', or 'warn' (> 5 mm or 5°). */
export function gradeAB(dMM, dDeg, L = PROBE_CAL) {
  if (dMM > L.warnMM || dDeg > L.warnDeg) return 'warn';
  if (dMM <= L.goodMM && dDeg <= L.goodDeg) return 'good';
  return 'ok';
}

/**
 * Combine step A and step B (results of restPose). The result is their average.
 * Not ok when B was not turned 180° (its long axis must match A's).
 */
export function combineAB(A, B, L = PROBE_CAL) {
  const dAxisDeg = angleDeg(A.u, B.u);
  if (dAxisDeg > L.turnedMaxDeg) {
    const notTurned = angleDeg(A.u, B.h) <= L.turnedMaxDeg;
    return { ok: false, dAxisDeg, notTurned,
      reason: notTurned ? 'In step B the marker still points to the head end. Turn the probe 180° (marker to the FOOT end) and record B again.'
        : `Step B does not line up with step A (${dAxisDeg.toFixed(0)}° apart). Put the long side on the line, marker to the FOOT end, and record B again.` };
  }
  const c = scale(add(A.c, B.c), 0.5);
  const b = unit(add(A.b, B.b));
  const u = unit(perp(add(A.u, B.u), b));
  const dCentreMM = norm(sub(A.c, B.c)) * 1000, dBeamDeg = angleDeg(A.b, B.b);
  return { ok: true, c, b, u, dCentreMM, dBeamDeg, dAxisDeg, grade: gradeAB(dCentreMM, dBeamDeg, L) };
}

/** The calibrated face in the room for a grip pose: centre, beam, marker axis, and e = u × b. */
export function faceInRoom(R, t, cal) {
  const c = add(mulMV(R, cal.c), t), b = unit(mulMV(R, cal.b));
  const u = unit(perp(mulMV(R, cal.u), b));
  return { c, b, u, e: cross(u, b) };
}

/**
 * "Probe check": the face rests on the cross, marker to the head. Compares the calibrated face with the cross.
 * errMM = face centre to the cross centre; angleDeg = beam vs straight down into the block; turnDeg = long axis vs the line.
 */
export function probeCheck(frame, pose, cal, L = PROBE_CAL) {
  const f = faceInRoom(pose.R, pose.t, cal);
  const errMM = norm(sub(f.c, frame.centre)) * 1000;
  const angle = angleDeg(f.b, scale(frame.up, -1));
  const turnDeg = angleDeg(perp(f.u, frame.up), headDir(frame));
  return { errMM, angleDeg: angle, turnDeg, heightMM: dot(sub(f.c, frame.centre), frame.up) * 1000,
    good: errMM <= L.checkGoodMM && angle <= L.checkGoodDeg };
}

export function emptyProbe() {
  return { has: false, c: [0, 0, 0], b: [0, 0, 1], u: [1, 0, 0], dCentreMM: 0, dBeamDeg: 0, grade: '', date: '' };
}
