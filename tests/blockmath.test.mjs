// Tests for js/mr/blockmath.js. Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../js/mr/blockmath.js';

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const closeV = (a, b, tol, msg) => assert.ok(B.dist(a, b) <= tol, `${msg}: [${a.map(x => x.toFixed(5))}] vs [${b.map(x => x.toFixed(5))}]`);
const unit = a => { const n = Math.hypot(...a); return a.map(x => x / n); };
// rotation matrix (row-major) from axis-angle, to put a block anywhere in the room
function rot(ax, ang) { const [x, y, z] = unit(ax), c = Math.cos(ang), s = Math.sin(ang), C = 1 - c;
  return [c + x*x*C, x*y*C - z*s, x*z*C + y*s, y*x*C + z*s, c + y*y*C, y*z*C - x*s, z*x*C - y*s, z*y*C + x*s, c + z*z*C]; }
const mv = (A, v) => [0, 1, 2].map(i => A[i*3]*v[0] + A[i*3+1]*v[1] + A[i*3+2]*v[2]);
const addV = (a, b) => a.map((x, i) => x + b[i]);

// a 30 × 20 cm block top, 80 cm above the floor, turned 37° about up, head end at the left
const yaw = rot([0, 1, 0], 37 * Math.PI / 180), base = [0.3, 0.8, -0.6];
const room = p => addV(mv(yaw, p), base);
const P1 = room([0, 0, 0]), P2 = room([0, 0, -0.20]), P3 = room([0.30, 0, 0]);

test('frame from 3 points', () => {
  const f = B.blockFrame(P1, P2, P3);
  assert.equal(f.ok, true);
  close(f.len13M, 0.30, 1e-9, '1-3 length'); close(f.len12M, 0.20, 1e-9, '1-2 length');
  close(f.cornerDeg, 90, 1e-6, 'corner'); close(f.tiltDeg, 0, 1e-6, 'tilt');
  closeV(f.long, mv(yaw, [1, 0, 0]), 1e-9, 'long = 1->3');
  closeV(f.across, mv(yaw, [0, 0, -1]), 1e-9, 'across = 1->2');
  closeV(f.up, [0, 1, 0], 1e-9, 'up');
  closeV(f.centre, room([0.15, 0, -0.10]), 1e-9, 'top centre = middle of 2 and 3');
  close(f.widthM, 0.20, 1e-9, 'width');
  assert.equal(f.warnings.length, 0);
});

test('up points away from the table whichever end is the head', () => {
  // mirror: head end at the right (stickers 2 on the other side) -> long × across points down, must be flipped
  const Q2 = room([0, 0, 0.20]);
  const f = B.blockFrame(P1, Q2, P3);
  closeV(f.up, [0, 1, 0], 1e-9, 'up still up');
});

test('across is made perpendicular to long', () => {
  const f = B.blockFrame(P1, room([0.02, 0, -0.20]), P3);   // sticker 2 a bit towards the feet
  close(B.angleDeg(f.long, f.across), 90, 1e-9, 'long ⟂ across');
  close(f.cornerDeg, 90 - Math.atan2(0.02, 0.20) * 180 / Math.PI, 1e-6, 'corner angle measured on the raw points');
});

test('warnings: short sides, bad corner, tilt', () => {
  let f = B.blockFrame(P1, room([0, 0, -0.12]), room([0.18, 0, 0]));
  assert.equal(f.warnings.length, 2, f.warnings.join(' | '));
  assert.match(f.warnings[0], /1 and 3/); assert.match(f.warnings[1], /1 and 2/);
  f = B.blockFrame(P1, room([0.07, 0, -0.20]), P3);           // corner about 70°
  assert.ok(f.warnings.some(w => /corner/.test(w)), 'corner warning');
  const tilt = rot([1, 0, 0], 14 * Math.PI / 180);           // block tipped 14°
  const t = p => addV(mv(tilt, p), base);
  f = B.blockFrame(t([0, 0, 0]), t([0, 0, -0.2]), t([0.3, 0, 0]));
  assert.ok(f.warnings.some(w => /tilted/.test(w)), 'tilt warning');
  close(f.tiltDeg, 14, 1e-6, 'tilt');
  f = B.blockFrame(P1, room([0, 0, -0.2]), room([0.3, 0.01, 0]));   // 2° slope: fine
  assert.equal(f.warnings.length, 0);
});

test('bad touches are refused', () => {
  assert.equal(B.blockFrame(P1, P1, P3).ok, false);
  assert.equal(B.blockFrame(P1, room([0.15, 0, 0]), P3).ok, false);  // all in one line
});

test('steady average: keeps a still tip, rejects a moving one', () => {
  const still = Array.from({ length: 36 }, (_, i) => addV(P1, [Math.sin(i) * 3e-4, Math.cos(i * 1.7) * 3e-4, 0]));
  const r = B.steadyAverage(still);
  assert.equal(r.ok, true); closeV(r.p, P1, 4e-4, 'mean'); assert.ok(r.moveMM < 1);
  const moving = Array.from({ length: 36 }, (_, i) => addV(P1, [i * 1e-4, 0, 0]));   // 3.5 mm slide
  const m = B.steadyAverage(moving);
  assert.equal(m.ok, false); assert.match(m.reason, /moved/);
  assert.equal(B.steadyAverage([P1, P1]).ok, false);
});

test('check touch: error in mm', () => {
  const c = B.checkTouch(addV(P1, [0.002, 0, 0]), P1);
  close(c.errMM, 2, 1e-9, 'error'); assert.equal(c.good, true);
  assert.equal(B.checkTouch(addV(P1, [0, 0.004, 0]), P1).good, false);
});

// patient body (right-handed patient frame, metres): an anterior window, head = +y
const body = { normal: unit([0.2, 0.1, 1]), head: [0, 1, 0], fallback: [1, 0, 0], contact: [0.03, 0.05, 0.06] };

test('placement round-trip: window on the centre, normal along up, head to the head end', () => {
  const f = B.blockFrame(P1, P2, P3);
  const T = B.placeOnBlock(f, body);
  close(B.det3(T.R), 1, 1e-9, 'proper rotation');
  closeV(B.applyT(T, body.contact), f.centre, 1e-9, 'window at the top centre');
  closeV(B.applyInvT(T, f.centre), body.contact, 1e-9, 'and back');
  closeV(mv(T.R, body.normal), f.up, 1e-9, 'skin normal along up');
  const h = mv(T.R, body.head);                       // head axis, projected on the block top, points 3 -> 1
  const hp = unit(h.map((x, i) => x - f.up[i] * (h[0]*f.up[0] + h[1]*f.up[1] + h[2]*f.up[2])));
  closeV(hp, f.head, 1e-9, 'head towards sticker 1 end');
  assert.equal(T.ref, 'head');
});

test('placement: turns and shifts', () => {
  const f = B.blockFrame(P1, P2, P3);
  const T0 = B.placeOnBlock(f, body), T1 = B.placeOnBlock(f, body, 1), T4 = B.placeOnBlock(f, body, 4);
  T4.R.forEach((x, i) => close(x, T0.R[i], 1e-12, 'four turns = none'));
  closeV(mv(T1.R, body.normal), f.up, 1e-9, 'turning keeps the normal up');
  closeV(B.applyT(T1, body.contact), f.centre, 1e-9, 'turning keeps the window on the centre');
  const flat = v => { const d = v[0]*f.up[0] + v[1]*f.up[1] + v[2]*f.up[2]; return v.map((x, i) => x - f.up[i] * d); };
  close(B.angleDeg(flat(mv(T1.R, body.head)), flat(mv(T0.R, body.head))), 90, 1e-6, 'a quarter turn (seen from above)');
  const S = B.placeOnBlock(f, body, 0, { head: 2, far: -4 });
  const want = f.centre.map((x, i) => x + f.head[i] * 0.02 - f.across[i] * 0.04);
  closeV(B.applyT(S, body.contact), want, 1e-9, '2 cm to the head, 4 cm near');
});

test('placement: window on top of the shoulder uses the fallback (towards the neck)', () => {
  const f = B.blockFrame(P1, P2, P3);
  const top = { ...body, normal: unit([0.05, 1, 0.05]) };
  const T = B.placeOnBlock(f, top);
  assert.equal(T.ref, 'fallback');
  closeV(mv(T.R, top.normal), f.up, 1e-9, 'normal up');
  const m = mv(T.R, top.fallback);
  assert.ok(m[0] * f.head[0] + m[1] * f.head[1] + m[2] * f.head[2] > 0.99, 'medial towards the head end');
});

test('tilted block: full 3D rotation', () => {
  const tilt = rot([1, 0.3, 0], 8 * Math.PI / 180);
  const t = p => addV(mv(tilt, p), base);
  const f = B.blockFrame(t([0, 0, 0]), t([0, 0, -0.2]), t([0.3, 0, 0]));
  const T = B.placeOnBlock(f, body);
  closeV(mv(T.R, body.normal), f.up, 1e-9, 'normal follows the tilted top');
  closeV(B.applyT(T, body.contact), f.centre, 1e-9, 'window on the centre');
});

test('monitor spot: beyond the far edge, at eye height', () => {
  const f = B.blockFrame(P1, P2, P3);
  const m = B.monitorSpot(f, 1.6);
  const d = m.map((x, i) => x - f.centre[i]);
  close(d[0] * f.across[0] + d[2] * f.across[2], 0.10 + 0.15, 1e-9, 'beyond the far edge');
  close(m[1], 1.48, 1e-9, 'a little below the eyes');
  close(B.monitorSpot(f, 0.9)[1], 0.8 + 0.25, 1e-9, 'never down on the block');
});

test('anchor round-trip', () => {
  const R = rot([0.2, 1, -0.4], 1.1), t = [0.4, 0.75, -0.55];
  const M = [R[0], R[3], R[6], 0, R[1], R[4], R[7], 0, R[2], R[5], R[8], 0, t[0], t[1], t[2], 1];   // column-major
  for (const p of [P1, P2, P3]) closeV(B.fromAnchor(M, B.toAnchor(M, p)), p, 1e-12, 'room -> anchor -> room');
  closeV(B.fromAnchor(M, [0, 0, 0]), t, 1e-12, 'anchor origin');
});
