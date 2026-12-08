// Tests for js/mr/probecalmath.js (probe face calibration). Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../js/mr/probecalmath.js';
import { blockFrame } from '../js/mr/blockmath.js';
import { PROBE_CAL } from '../js/mr/config.js';

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const closeV = (a, b, tol, msg) => assert.ok(dist(a, b) <= tol, `${msg}: [${a.map(x => x.toFixed(5))}] vs [${b.map(x => x.toFixed(5))}]`);
const unit = a => { const n = Math.hypot(...a); return a.map(x => x / n); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const neg = a => a.map(x => -x);
const addV = (a, b) => a.map((x, i) => x + b[i]);
const subV = (a, b) => a.map((x, i) => x - b[i]);
const mul = (a, s) => a.map(x => x * s);
function rot(ax, ang) { const [x, y, z] = unit(ax), c = Math.cos(ang), s = Math.sin(ang), C = 1 - c;
  return [c + x*x*C, x*y*C - z*s, x*z*C + y*s, y*x*C + z*s, c + y*y*C, y*z*C - x*s, z*x*C - y*s, z*y*C + x*s, c + z*z*C]; }
const mv = (A, v) => [0, 1, 2].map(i => A[i*3]*v[0] + A[i*3+1]*v[1] + A[i*3+2]*v[2]);
const mm = (A, B) => { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i*3+j] = A[i*3]*B[j] + A[i*3+1]*B[3+j] + A[i*3+2]*B[6+j]; return o; };
// matrix with the given columns
const cols = (a, b, c) => [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]];
const T = M => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];

// a 30 × 20 cm block, turned 37° in the room, a little tilted (3°)
const Rb = mm(rot([0, 1, 0], 37 * Math.PI / 180), rot([1, 0, 0.3], 3 * Math.PI / 180)), base = [0.3, 0.8, -0.6];
const room = p => addV(mv(Rb, p), base);
const F = blockFrame(room([0, 0, 0]), room([0, 0, -0.20]), room([0.30, 0, 0]));
const HEAD = unit(neg(F.long));

// the true calibration in the grip frame: face 17 cm down the handle, beam and marker axis not lined up with the grip axes
const C_TRUE = [0.012, -0.021, 0.168];
const B_TRUE = unit([0.12, -0.25, 1]);
const U_TRUE = unit(subV([1, 0.15, 0.05], mul(B_TRUE, dot([1, 0.15, 0.05], B_TRUE))));
const G = cols(U_TRUE, cross(U_TRUE, B_TRUE), B_TRUE);   // probe axes in the grip frame

/** The grip pose when the face rests on the block at point p, marker along dirMarker (room), beam straight down. */
function restAt(p, dirMarker, extra = null) {
  const down = neg(F.up), m = unit(subV(dirMarker, mul(F.up, dot(dirMarker, F.up))));
  let Q = cols(m, cross(m, down), down);
  if (extra) Q = mm(extra, Q);           // e.g. the probe rocked a little
  const R = mm(Q, T(G));
  return { R, t: subV(p, mv(R, C_TRUE)) };
}

test('A and B from exact rests give back c, b, u', () => {
  const A = P.restPose(F, restAt(F.centre, HEAD), true), B = P.restPose(F, restAt(F.centre, neg(HEAD)), false);
  closeV(A.c, C_TRUE, 1e-9, 'A centre'); closeV(A.b, B_TRUE, 1e-9, 'A beam'); closeV(A.u, U_TRUE, 1e-9, 'A marker axis');
  closeV(B.c, C_TRUE, 1e-9, 'B centre'); closeV(B.u, U_TRUE, 1e-9, 'B marker axis');
  const r = P.combineAB(A, B);
  assert.equal(r.ok, true);
  closeV(r.c, C_TRUE, 1e-9, 'centre'); closeV(r.b, B_TRUE, 1e-9, 'beam'); closeV(r.u, U_TRUE, 1e-9, 'marker axis');
  close(r.dCentreMM, 0, 1e-6, 'centre difference'); close(r.dBeamDeg, 0, 1e-6, 'beam difference');
  assert.equal(r.grade, 'good');
});

test('B: the head direction in the grip frame comes out reversed (180° check)', () => {
  const A = P.restPose(F, restAt(F.centre, HEAD), true), B = P.restPose(F, restAt(F.centre, neg(HEAD)), false);
  close(P.angleDeg(A.h, B.h), 180, 1e-6, 'head direction A vs B');
});

test('a placing error on the cross cancels in the average; the A/B difference is twice the error', () => {
  const d = addV(mul(HEAD, 0.0015), mul(F.across, 0.001));     // 1.5 mm towards the head, 1 mm far: 1.8 mm
  const A = P.restPose(F, restAt(addV(F.centre, d), HEAD), true), B = P.restPose(F, restAt(addV(F.centre, d), neg(HEAD)), false);
  closeV(A.c, C_TRUE, 0.0019, 'A alone is off by the error');
  assert.ok(dist(A.c, C_TRUE) > 0.0017, 'A alone is off');
  const r = P.combineAB(A, B);
  closeV(r.c, C_TRUE, 1e-9, 'average = true centre');
  close(r.dCentreMM, 2 * Math.hypot(1.5, 1), 1e-6, 'difference = 2 × error');
  assert.equal(r.grade, 'ok');   // 3.6 mm: between good (3) and warn (5)
});

test('B not turned is rejected; a 90° turn is rejected', () => {
  const A = P.restPose(F, restAt(F.centre, HEAD), true);
  const same = P.combineAB(A, P.restPose(F, restAt(F.centre, HEAD), false));
  assert.equal(same.ok, false); assert.equal(same.notTurned, true);
  assert.match(same.reason, /still points to the head/);
  const quarter = P.combineAB(A, P.restPose(F, restAt(F.centre, F.across), false));
  assert.equal(quarter.ok, false); assert.equal(quarter.notTurned, false);
});

test('a rocked rest shows as a beam-angle difference and grades warn above 5°', () => {
  const A = P.restPose(F, restAt(F.centre, HEAD, rot(HEAD, 3 * Math.PI / 180)), true);
  const B = P.restPose(F, restAt(F.centre, neg(HEAD), rot(HEAD, 3 * Math.PI / 180)), false);
  const r = P.combineAB(A, B);
  assert.equal(r.ok, true);
  close(r.dBeamDeg, 6, 1e-6, 'beam difference (rocked +3° about the same room axis each time)');
  assert.equal(r.grade, 'warn');
});

test('grades: good ≤ 3 mm and 3°, warn > 5 mm or 5°', () => {
  assert.equal(P.gradeAB(3, 3), 'good');
  assert.equal(P.gradeAB(3.1, 1), 'ok');
  assert.equal(P.gradeAB(1, 4.9), 'ok');
  assert.equal(P.gradeAB(5.1, 1), 'warn');
  assert.equal(P.gradeAB(1, 5.1), 'warn');
});

test('face in the room and the probe check', () => {
  const cal = P.combineAB(P.restPose(F, restAt(F.centre, HEAD), true), P.restPose(F, restAt(F.centre, neg(HEAD)), false));
  const pose = restAt(F.centre, HEAD);
  const f = P.faceInRoom(pose.R, pose.t, cal);
  closeV(f.c, F.centre, 1e-9, 'face centre on the cross'); closeV(f.b, neg(F.up), 1e-9, 'beam down'); closeV(f.u, HEAD, 1e-9, 'marker to the head');
  let c = P.probeCheck(F, pose, cal);
  close(c.errMM, 0, 1e-6, 'check error'); close(c.angleDeg, 0, 1e-6, 'check angle'); assert.equal(c.good, true);
  c = P.probeCheck(F, restAt(addV(F.centre, mul(F.across, 0.004)), HEAD), cal);
  close(c.errMM, 4, 1e-6, '4 mm off'); assert.equal(c.good, false);
  c = P.probeCheck(F, restAt(F.centre, HEAD, rot(HEAD, 4 * Math.PI / 180)), cal);
  close(c.angleDeg, 4, 1e-6, 'rocked 4°'); assert.equal(c.good, false);
});

test('averaging poses: still = ok; moved > 1 mm or turned > 1° = rejected', () => {
  const p0 = restAt(F.centre, HEAD);
  const jitter = k => ({ R: mm(rot([Math.sin(k), Math.cos(k), 0.3], 0.2 * Math.PI / 180 * Math.sin(k * 1.7)), p0.R), t: addV(p0.t, [0.0002 * Math.sin(k), 0.0002 * Math.cos(k * 1.3), 0.0001]) });
  const still = Array.from({ length: 36 }, (_, k) => jitter(k));
  const a = P.averagePoses(still);
  assert.equal(a.ok, true);
  closeV(a.t, p0.t, 0.0003, 'average position');
  assert.ok(P.rotDeg(a.R, p0.R) < 0.2, 'average rotation');
  close(P.rotDeg(P.orthonormalize(a.R), a.R), 0, 1e-4, 'a rotation');
  const moved = [...still, { R: p0.R, t: addV(p0.t, [0.003, 0, 0]) }];
  assert.equal(P.averagePoses(moved).ok, false);
  const turned = [...still, { R: mm(rot([0, 0, 1], 3 * Math.PI / 180), p0.R), t: p0.t }];
  const r = P.averagePoses(turned);
  assert.equal(r.ok, false); assert.match(r.reason, /turned/);
  assert.equal(P.averagePoses(still.slice(0, 3)).ok, false);
  assert.equal(PROBE_CAL.steadyMaxMM, 1); assert.equal(PROBE_CAL.steadyMaxDeg, 1);
});
