// Session S3 needle maths: slice visibility, plane bar, bone stop, redirection counter, advancing time.
// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { sliceOf, sliceFade, planeInfo, planeText, boneStop, PullCounter, AdvanceMeter } from '../js/mr/needlemath.js';
import { BEAM, BONE, ATTEMPT } from '../js/mr/config.js';

const near = (a, b, tol = 1e-9, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);
const norm = v => { const n = Math.hypot(...v); return v.map(x => x / n); };

test('beam levels: Easy ±4, Normal ±2.5, Strict ±1.5 mm', () => {
  assert.deepEqual(BEAM.levels, { easy: 0.4, normal: 0.25, strict: 0.15 });
  assert.equal(BEAM.def, 'normal');
});

test('sliceOf: shaft parallel to the plane is all in or all out', () => {
  assert.deepEqual(sliceOf(0.1, 0.1, 5, 0.25), { h0: 0, h1: 5 });
  assert.deepEqual(sliceOf(-0.2, -0.2, 5, 0.25), { h0: 0, h1: 5 });
  assert.equal(sliceOf(0.3, 0.3, 5, 0.25), null);
  // 2 mm off the plane: seen in Easy and Normal, not in Strict
  assert.ok(sliceOf(0.2, 0.2, 5, BEAM.levels.easy));
  assert.ok(sliceOf(0.2, 0.2, 5, BEAM.levels.normal));
  assert.equal(sliceOf(0.2, 0.2, 5, BEAM.levels.strict), null);
});

test('sliceOf: shaft crossing the plane shows only a short segment (tip not seen)', () => {
  // hub 1 cm on one side, tip 1 cm on the other side, 4 cm long: e(h) = -1 + 0.5 h
  const s = sliceOf(-1, 1, 4, 0.25);
  near(s.h0, 1.5); near(s.h1, 2.5);
  assert.ok(s.h1 < 4, 'the tip (h = 4) is outside the slice');
  // stricter beam = shorter segment
  const e = sliceOf(-1, 1, 4, BEAM.levels.easy), t = sliceOf(-1, 1, 4, BEAM.levels.strict);
  assert.ok(e.h1 - e.h0 > s.h1 - s.h0 && s.h1 - s.h0 > t.h1 - t.h0);
  // reversed direction gives the same segment
  const r = sliceOf(1, -1, 4, 0.25); near(r.h0, 1.5); near(r.h1, 2.5);
});

test('sliceOf: tip inside the slice, hub outside', () => {
  const s = sliceOf(-2, 0.1, 5, 0.25);
  near(s.h1, 5); near(s.h0, (-0.25 + 2) / (2.1 / 5));
  assert.equal(sliceOf(-2, -0.5, 5, 0.25), null, 'whole shaft on one side');
  assert.equal(sliceOf(0.5, 2, 5, 0.25), null);
});

test('sliceFade: full in the middle, 0.4 at the edge', () => {
  near(sliceFade(0, 0.25), 1); near(sliceFade(0.15, 0.25), 1); near(sliceFade(0.25, 0.25), 0.4); near(sliceFade(0.3, 0.25), 0.4);
  let prev = 2;
  for (let e = 0; e <= 0.25; e += 0.01) { const f = sliceFade(e, 0.25); assert.ok(f <= prev + 1e-12); prev = f; }
});

// probe: image left -> right = +x, beam = down (-y), elevation = +z
const PR = { p: [0, 0, 0], u: [1, 0, 0], b: [0, -1, 0], e: [0, 0, 1] };

test('planeInfo: in-plane needle, left / right as you look along it', () => {
  const dir = norm([1, -0.3, 0]);   // coming from the left of the image, going down
  let pi = planeInfo([0, -1, 0.2], dir, PR, 0.25);
  assert.equal(pi.side, 'right'); near(pi.eMM, 2, 1e-9); near(pi.signedMM, 2, 1e-9); assert.equal(pi.inSlice, true); near(pi.angleDeg, 0, 1e-9);
  pi = planeInfo([0, -1, -0.3], dir, PR, 0.25);
  assert.equal(pi.side, 'left'); near(pi.signedMM, -3, 1e-9); assert.equal(pi.inSlice, false);
  // the same tip seen from a needle coming from the other end: sides swap
  pi = planeInfo([0, -1, 0.2], norm([-1, -0.3, 0]), PR, 0.25);
  assert.equal(pi.side, 'left');
  // angle to the plane
  pi = planeInfo([0, -1, 0], norm([Math.cos(0.2), 0, Math.sin(0.2)]), PR, 0.25);
  near(pi.angleDeg, 0.2 * 180 / Math.PI, 1e-9);
  assert.equal(planeText(planeInfo([0, -1, 0.2], dir, PR, 0.25)), 'IN BEAM · tip 2.0 mm right of beam · angle 0°');
});

test('planeInfo: out-of-plane needle, short of / past the beam', () => {
  const dir = norm([0, -0.7, 0.7]);   // across the probe, going down
  let pi = planeInfo([0, -1, -0.3], dir, PR, 0.25);
  assert.equal(pi.side, 'short'); assert.ok(pi.signedMM < 0); near(pi.angleDeg, 45, 1e-9);
  pi = planeInfo([0, -1, 0.3], dir, PR, 0.25);
  assert.equal(pi.side, 'past'); assert.ok(pi.signedMM > 0);
  assert.equal(planeText(pi), 'tip 3.0 mm past beam · angle 45°');
});

test('boneStop: no bone, bone ahead, touching', () => {
  assert.deepEqual(boneStop(5, null, false), { onBone: false, len: 5, pastMM: 0 });
  let b = boneStop(5, 4, false);
  assert.equal(b.onBone, true); near(b.len, 4 - BONE.backCm); near(b.pastMM, 10);
  b = boneStop(4, 4, false); assert.equal(b.onBone, true); near(b.pastMM, 0);
  b = boneStop(5, 0.06, false); near(b.len, BONE.minCm);
});

test('boneStop: same as the old rule without hysteresis (phone mode unchanged)', () => {
  for (let k = 0; k < 500; k++) {
    const len = 0.5 + Math.random() * 8, boneAt = Math.random() * len;
    const b = boneStop(len, boneAt, false);
    assert.equal(b.onBone, true);
    assert.equal(b.len, Math.max(0.05, boneAt - 0.04));
  }
});

test('boneStop: stays on bone until the rod is releaseMM short of it (no flicker)', () => {
  // rod tip 0.5 mm short of the bone (bone found by searching a little past the tip)
  let b = boneStop(3.95, 4, true);
  assert.equal(b.onBone, true); near(b.pastMM, -0.5, 1e-9); assert.ok(b.len <= 3.95);
  b = boneStop(3.95, 4, false); assert.equal(b.onBone, false, 'not on bone if it was not before');
  b = boneStop(4 - BONE.releaseMM / 10 - 0.01, 4, true); assert.equal(b.onBone, false, 'released');
});

test('PullCounter: withdraw > 5 mm and re-advance = one redirection', () => {
  const c = new PullCounter();
  for (let d = 0; d <= 20; d += 0.5) c.step(d);
  for (let d = 20; d >= 14; d -= 0.5) c.step(d);   // 6 mm back
  assert.equal(c.count, 0, 'not yet: no re-advance');
  for (let d = 14; d <= 15.5; d += 0.25) c.step(d);
  assert.equal(c.count, 1);
  for (let d = 15.5; d <= 25; d += 0.5) c.step(d);
  assert.equal(c.count, 1, 'advancing on is still the same pass');
});

test('PullCounter: small withdrawals and jitter do not count; exit keeps the count', () => {
  const c = new PullCounter();
  for (let d = 0; d <= 20; d += 0.5) c.step(d);
  for (let d = 20; d >= 16; d -= 0.5) c.step(d);   // 4 mm back
  for (let d = 16; d <= 22; d += 0.5) c.step(d);
  for (let k = 0; k < 200; k++) c.step(22 + (k % 2 ? 0.4 : -0.4));
  assert.equal(c.count, 0);
  for (let d = 22; d >= 10; d -= 0.5) c.step(d);
  for (let d = 10; d <= 12; d += 0.5) c.step(d);
  assert.equal(c.count, 1);
  c.reset();
  assert.equal(c.count, 1);
  c.step(0); assert.equal(c.count, 1);
  assert.equal(ATTEMPT.pullMM, 5);
});

test('AdvanceMeter: time with the tip visible while advancing', () => {
  const m = new AdvanceMeter(), dt = 1 / 72;
  assert.equal(m.pct(), null);
  let d = 0;
  for (let k = 0; k < 144; k++) { d += 5 * dt; m.step(d, true, k % 2 === 0, dt); }   // 5 mm/s, seen every other frame
  assert.ok(Math.abs(m.pct() - 50) <= 2, `pct ${m.pct()}`);
  const adv = m.advS;
  for (let k = 0; k < 144; k++) m.step(d, true, false, dt);                          // holding still
  for (let k = 0; k < 144; k++) { d -= 5 * dt; m.step(d, true, false, dt); }        // withdrawing
  assert.ok(m.advS - adv < 0.3, 'holding still and withdrawing do not count (only the smoothing tail, about 0.24 s)');
  const m2 = new AdvanceMeter();
  d = 0; for (let k = 0; k < 144; k++) { d += 5 * dt; m2.step(d, false, false, dt); }
  assert.equal(m2.pct(), null, 'not under the probe: no time counted');
  const m3 = new AdvanceMeter();
  d = 0; for (let k = 0; k < 144; k++) { d += 5 * dt; m3.step(d, true, true, dt); }
  assert.equal(m3.pct(), 100);
});
