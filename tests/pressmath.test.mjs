// Tests for js/mr/pressmath.js (real contact, pressure, tissue compression, vein flattening). Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Q from '../js/mr/pressmath.js';
import { blockFrame } from '../js/mr/blockmath.js';
import { PRESS } from '../js/mr/config.js';

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const unit = a => { const n = Math.hypot(...a); return a.map(x => x / n); };
const addV = (a, b) => a.map((x, i) => x + b[i]);
const mul = (a, s) => a.map(x => x * s);
const neg = a => a.map(x => -x);

// a level 30 × 20 cm block top at 80 cm, long axis along +x, far side along -z
const F = blockFrame([0, 0.8, 0], [0, 0.8, -0.2], [0.3, 0.8, 0]);
const at = (hMM, tiltDeg = 0, rollDeg = 0) => {         // face centre hMM above the top centre, tilted heel-toe / sideways
  const a = tiltDeg * Math.PI / 180, r = rollDeg * Math.PI / 180;
  const uImg = [Math.cos(a), Math.sin(a), 0];          // image left -> right along +x, raised at the right end when a > 0
  const e = [0, Math.sin(r), Math.cos(r)];
  return { c: addV(F.centre, [0, hMM / 1000, 0]), uImg, e };
};

test('flat face: on the foam = contact everywhere; 2 mm up = still contact; 3 mm up = no image', () => {
  let r = Q.realContact(F, at(0));
  assert.equal(r.any, true); close(r.f0, 0, 1e-12, 'f0'); close(r.f1, 1, 1e-12, 'f1'); close(r.pressMM, 0, 1e-9, 'no press');
  r = Q.realContact(F, at(2)); assert.equal(r.any, true);
  r = Q.realContact(F, at(3)); assert.equal(r.any, false); close(r.pressMM, 0, 1e-12, 'no press');
});

test('heel-toe: tilting off one end loses that side of the image', () => {
  // right end raised: height at the right end = 20 mm·sin(10°) ≈ 3.5 mm, at the left end ≈ -3.5 mm
  const r = Q.realContact(F, at(0, 10));
  assert.equal(r.any, true);
  close(r.f0, 0, 1e-12, 'left end in contact');
  const h = x => r.hL + (r.hR - r.hL) * x;
  close(h(r.f1), PRESS.contactMM, 1e-5, 'contact ends where the face is 2 mm up');
  assert.ok(r.f1 > 0.5 && r.f1 < 1, 'right part lost');
  const cols = Q.columnContact(176, r);
  assert.equal(cols[0], true); assert.equal(cols[175], false);
  // every column agrees with the height rule
  cols.forEach((on, i) => { const f = (i + 0.5) / 176; assert.equal(on, h(f) <= PRESS.contactMM, `column ${i}`); });
  // tilted the other way: the left side is lost
  const l = Q.realContact(F, at(0, -10));
  close(l.f1, 1, 1e-12, 'right end in contact'); assert.ok(l.f0 > 0 && l.f0 < 0.5);
});

test('sideways tilt keeps contact while one long edge touches', () => {
  // centre line 1.5 mm up, rolled 15°: the low edge is 7.5·sin15 ≈ 1.9 mm lower → touching
  const r = Q.realContact(F, at(1.5 + 2, 0, 15));
  assert.equal(r.any, true);
  assert.equal(Q.realContact(F, at(1.5 + 2, 0, 0)).any, false);
});

test('pressure: mm below the foam top, averaged over the contact columns, 0..12', () => {
  close(Q.realContact(F, at(-5)).pressMM, 5, 1e-9, 'pressed 5 mm');
  close(Q.realContact(F, at(-20)).pressMM, PRESS.maxMM, 1e-9, 'capped at 12');
  // heel-toe: left end 6 mm in, right end 2 mm up -> mean over the contact part
  const ci = Q.contactInterval(-6, 2);
  close(Q.pressFrom(-6, 2, ci), 2.25, 0.02, 'mean of 6 -> 0 mm over the first 3/4 of the face, 0 over the rest');
  assert.equal(Q.pressFrom(5, 6, Q.contactInterval(5, 6)), 0);
});

test('not over the block, or far below its top = no contact', () => {
  const off = at(0); off.c = addV(off.c, [0.3, 0, 0]);            // 30 cm towards the foot: past the block end
  assert.equal(Q.realContact(F, off).any, false);
  assert.equal(Q.realContact(F, at(-40)).any, false);              // 4 cm below the top
  assert.equal(Q.overBlockTop(F, F.centre), true);
});

test('engine options carry cm values', () => {
  const o = Q.engineOpt(Q.realContact(F, at(-6)));
  close(o.pressCm, 0.6, 1e-9, 'press cm'); assert.equal(o.dcCm, PRESS.dcCm); assert.equal(o.gelCm, PRESS.gelMaxCm);
  for (const k of ['any', 'f0', 'f1', 'pressMM', 'vCloseMM', 'vSupCm', 'vPerCmMM', 'vWiden']) assert.ok(k in o, k);
});

test('s(t): no press = identity; continuous, increasing, deep tissue moves up by p', () => {
  const Dc = PRESS.dcCm;
  for (const t of [0, 0.3, 1, 2.4, 5]) close(Q.tissueDepth(t, 0, Dc), t, 0, 'p = 0');
  for (const p of [0.2, 0.6, 1.2]) {
    let prev = -1;
    for (let k = 0; k <= 800; k++) {
      const t = k * 0.01, s = Q.tissueDepth(t, p, Dc);
      assert.ok(s > prev || k === 0, `increasing at t=${t}, p=${p}`);
      if (k > 0) assert.ok(s - prev < 0.01 * Dc / (Dc - p) + 1e-9, `continuous at t=${t}`);
      prev = s;
      close(Q.imageDepth(s, p, Dc), t, 1e-9, `inverse at t=${t}, p=${p}`);
    }
    close(Q.tissueDepth(Dc - p, p, Dc), Dc, 1e-9, 'meets at Dc');
    close(Q.tissueDepth(Dc - p - 1e-9, p, Dc), Dc, 1e-6, 'from below');
    close(Q.tissueDepth(6, p, Dc), 6 + p, 1e-12, 'deep: t + p');
    close(Q.tissueDepth(0, p, Dc), 0, 0, 'skin stays at the top');
  }
});

test('veins: close at 4 mm when superficial, need more when deep', () => {
  close(Q.veinCloseMM(0.5), 4, 1e-12, 'superficial'); close(Q.veinCloseMM(1), 4, 1e-12, '1 cm');
  close(Q.veinCloseMM(2), 8, 1e-12, '2 cm'); close(Q.veinCloseMM(3), 12, 1e-12, '3 cm');
  close(Q.veinClosure(2, 0.5), 0.5, 1e-12, 'half'); close(Q.veinClosure(4, 0.5), 1, 1e-12, 'closed');
  close(Q.veinClosure(12, 0.5), 1, 1e-12, 'stays closed'); close(Q.veinClosure(4, 2), 0.5, 1e-12, 'deep: half at 4 mm');
  assert.ok(Q.veinClosure(6, 3) < 1, 'a deep vein stays open at 6 mm');
});

test('veins flatten ALONG the beam (ellipse, not a smaller circle) and close fully', () => {
  const r = 0.5;
  // round: the same circle as before (d < r = lumen, d < r + 0.02 = wall)
  assert.equal(Q.veinPart(0.49, 0, r, 0), 'lumen'); assert.equal(Q.veinPart(0, 0.49, r, 0), 'lumen');
  assert.equal(Q.veinPart(0.51, 0, r, 0), 'wall'); assert.equal(Q.veinPart(0.53, 0, r, 0), '');
  // half closed: thinner along the beam, wider across
  const s = Q.veinShape(r, 0.5);
  close(s.rb, 0.25, 1e-12, 'beam semi-axis'); close(s.ra, 0.625, 1e-12, 'across semi-axis');
  assert.equal(Q.veinPart(0.3, 0, r, 0.5), '');          // was lumen when round
  assert.equal(Q.veinPart(0, 0.6, r, 0.5), 'lumen');     // wider than before
  // closed: no lumen anywhere, only a thin bright line
  for (const [db, dp] of [[0, 0], [0.001, 0.3], [0, 0.7]]) assert.notEqual(Q.veinPart(db, dp, r, 1), 'lumen');
  assert.equal(Q.veinPart(0.005, 0.3, r, 1), 'wall');
  assert.equal(Q.veinPart(0.05, 0, r, 1), '');
});
