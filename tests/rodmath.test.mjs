// Tests for js/mr/rodmath.js. Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as R from '../js/mr/rodmath.js';

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const unit = a => { const n = Math.hypot(...a); return a.map(x => x / n); };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function rot(ax, ang) { const [x, y, z] = unit(ax), c = Math.cos(ang), s = Math.sin(ang), C = 1 - c;
  return [c + x*x*C, x*y*C - z*s, x*z*C + y*s, y*x*C + z*s, c + y*y*C, y*z*C - x*s, z*x*C - y*s, z*y*C + x*s, c + z*z*C]; }
const mul = (A, B) => { const r = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s = 0; for (let k = 0; k < 3; k++) s += A[i*3+k]*B[k*3+j]; r.push(s); } return r; };
const mv = (A, v) => [0, 1, 2].map(i => A[i*3]*v[0] + A[i*3+1]*v[1] + A[i*3+2]*v[2]);
let seed = 5; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());

const rodR = { hasTip: true, tipM: [0.01, -0.03, -0.16], hasAxis: true, axis: unit([0.05, -0.18, -0.98]), tipRmsMM: 0.9, axisErrDeg: 0.6, date: '4 Dec 2026, 18:00' };
const rodL = { hasTip: true, tipM: [-0.02, -0.04, -0.13], hasAxis: false, axis: [0, 0, -1], tipRmsMM: 1.4, date: '3 Dec 2026, 10:00' };

test('knee import: right controller rod, normal and swapped hands', () => {
  const knee = { calib: rodR, probe: rodL, hands: { swap: false } };
  let r = R.kneeRodFor(knee, 'right');
  assert.equal(r.ok, true); assert.equal(r.key, 'calib');
  assert.deepEqual(r.rod.tipM, rodR.tipM); assert.equal(r.rod.hasAxis, true);
  close(r.rod.tipRmsMM, 0.9, 0, 'rms'); assert.equal(r.rod.date, rodR.date);
  // swapped: the scope is in the LEFT hand, so the RIGHT controller's rod is settings.probe
  r = R.kneeRodFor({ calib: rodR, probe: rodL, hands: { swap: true } }, 'right');
  assert.equal(r.key, 'probe'); assert.deepEqual(r.rod.tipM, rodL.tipM);
  assert.equal(r.rod.hasAxis, false);
  assert.ok(Math.abs(Math.hypot(...r.rod.axis) - 1) < 1e-12, 'no axis: grip -> tip line, unit');
  // the left controller (probe hand set to RIGHT here)
  assert.equal(R.kneeRodFor(knee, 'left').key, 'probe');
  assert.equal(R.kneeRodFor({ ...knee, hands: { swap: true } }, 'left').key, 'calib');
  assert.equal(R.kneeRodFor({ calib: rodR, probe: rodL }, 'right').key, 'calib', 'no hands block = not swapped');
});

test('knee import: nothing there, not calibrated, bad JSON', () => {
  assert.equal(R.kneeRodFromText(null, 'right').ok, false);
  assert.equal(R.kneeRodFromText('{bad', 'right').ok, false);
  const r = R.kneeRodFromText(JSON.stringify({ calib: { hasTip: false, tipM: [0, 0, 0] }, hands: { swap: false } }), 'right');
  assert.equal(r.ok, false); assert.match(r.reason, /RIGHT/);
  assert.equal(R.kneeRodFromText(JSON.stringify({ calib: rodR }), 'right').ok, true);
});

test('the knee app key is never written', () => {
  const dir = new URL('../js/mr/', import.meta.url);
  for (const f of readdirSync(dir).filter(n => n.endsWith('.js'))) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    assert.ok(!/setItem\(\s*(KNEE_KEY|['"]knee-mr-settings-v1)/.test(src), `${f} writes the knee key`);
    assert.ok(!/removeItem\(\s*(KNEE_KEY|['"]knee-mr-settings-v1)/.test(src), `${f} removes the knee key`);
    assert.ok(!/localStorage\.clear\(/.test(src), `${f} clears localStorage`);
  }
});

test('needle from rod: tip is the rod tip, hub is the needle length back', () => {
  const Rg = rot([0.3, 1, 0.2], 0.7), t = [0.2, 1.1, -0.4];
  const n = R.needleFromRod(Rg, t, rodR, 0.09);
  const tipW = mv(Rg, rodR.tipM).map((x, i) => x + t[i]);
  assert.ok(dist(n.tip, tipW) < 1e-12);
  close(dist(n.tip, n.hub), 0.09, 1e-12, 'needle length');
  const dirW = mv(Rg, rodR.axis);
  assert.ok(dist(n.dir, dirW) < 1e-12, 'along the calibrated axis');
});

test('quaternion -> row-major rotation', () => {
  const ax = unit([0.3, 1, -0.2]), a = 1.2, s = Math.sin(a / 2);
  const Q = R.quatToR(ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(a / 2)), W = rot(ax, a);
  Q.forEach((x, i) => close(x, W[i], 1e-12, `element ${i}`));
});

test('rod reach vs needle length', () => {
  close(R.rodReachM(rodR), rodR.tipM.reduce((s, x, i) => s + x * rodR.axis[i], 0) - R.GRIP_TO_FRONT_M, 1e-12, 'reach');
  assert.ok(R.rodReachM(rodR) > 0.09, 'a 16 cm rod reaches past 90 mm');
  assert.ok(R.rodReachM({ ...rodR, tipM: [0, 0, -0.10], axis: [0, 0, -1] }) < 0.08, 'a short rod does not reach 80 mm');
  assert.deepEqual(R.NEEDLE_CM, { 50: 5.0, 80: 8.0, 90: 8.9 });
});

test('grades from the knee limits', () => {
  assert.equal(R.gradeTip(1.0), 'pass'); assert.equal(R.gradeTip(2.0), 'ok'); assert.equal(R.gradeTip(3.5), 'fail');
  assert.equal(R.gradeAxis(0.5), 'pass'); assert.equal(R.gradeAxis(1.5), 'ok'); assert.equal(R.gradeAxis(2.5), 'fail');
});

// rocking in a small circle around a dent; true tip differs from the saved one by offMM
function rocking(tipTrue, coneDeg, n = 216, noiseMM = 0.3) {
  const dent = [0.1, 0.85, -0.35], base = rot([0.3, 1, 0.2], 0.7), out = [];
  for (let i = 0; i < n; i++) {
    const ph = 2 * Math.PI * i / 72;
    const tiltAx = [Math.cos(ph), 0, Math.sin(ph)];
    const Rg = mul(rot(tiltAx, coneDeg * Math.PI / 180), base);
    const tip = mv(Rg, tipTrue);
    out.push({ R: Rg, t: [0, 1, 2].map(k => dent[k] - tip[k] + gauss() * noiseMM / 1000) });
  }
  return out;
}

test('pivot fit: exact data gives the exact tip', () => {
  const f = R.pivotFit(rocking(rodR.tipM, 20, 216, 0));
  assert.ok(dist(f.tip, rodR.tipM) < 1e-7); assert.ok(f.rmsMM < 1e-4);
});

test('tip check: finds a 2 mm and a 5 mm error, passes a good tip', () => {
  const good = R.tipCheck(rocking(rodR.tipM, 18), rodR.tipM);
  assert.equal(good.ok, true); assert.equal(good.good, true); assert.ok(good.distMM < 1.0, `good tip ${good.distMM}`);
  const off2 = rodR.tipM.map((x, i) => x + [0.002, 0, 0][i]);
  const r2 = R.tipCheck(rocking(off2, 18), rodR.tipM);
  close(r2.distMM, 2, 0.8, '2 mm error'); assert.equal(r2.good, true);
  const off5 = rodR.tipM.map((x, i) => x + [0, 0.003, -0.004][i]);
  const r5 = R.tipCheck(rocking(off5, 18), rodR.tipM);
  close(r5.distMM, 5, 0.8, '5 mm error'); assert.equal(r5.good, false);
});

test('tip check: too little rocking or too short is refused', () => {
  const small = R.tipCheck(rocking(rodR.tipM, 4), rodR.tipM);
  assert.equal(small.ok, false); assert.match(small.reason, /Rock more/);
  assert.equal(R.tipCheck(rocking(rodR.tipM, 18, 40), rodR.tipM).ok, false);
});
