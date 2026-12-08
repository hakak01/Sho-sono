// Session S3: the ultrasound engine in index.html shows only the part of the needle inside the beam slice.
// Its copy of sliceOf / sliceFade must agree with js/mr/needlemath.js. Loads the engine (about 1 s).
// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import vm from 'node:vm';
import * as N from '../js/mr/needlemath.js';
import { BEAM } from '../js/mr/config.js';

function loadEngine() {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const part = (open) => { const a = html.indexOf(open), b = html.indexOf('>', a) + 1; return html.slice(b, html.indexOf('</script>', b)); };
  const m = { exports: {} };
  vm.runInNewContext(part('<script id="sono-engine">'), { module: m, console, TextDecoder });
  const buf = zlib.gunzipSync(Buffer.from(part('<script type="application/octet-stream" id="anatomy-data">').trim(), 'base64'));
  m.exports.init(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  return m.exports;
}
const SIM = loadEngine();
const W = 176, H = 160, DEPTH = 3.5;
const add = (a, b) => a.map((x, i) => x + b[i]), mul = (a, s) => a.map(x => x * s), norm = v => mul(v, 1 / Math.hypot(...v));
const pr = SIM.probeFromParams(SIM.CASES.sasd, { slide: 0, sweep: 0, rot: 0, tilt: 0, rock: 0 });

function frame(needle, beamCm) {
  const img = { w: W, h: H, data: new Uint8ClampedArray(W * H * 4), code: new Uint8Array(W * H), shifts: new Float32Array(W), sid: new Int16Array(W * H) };
  SIM.render(pr, needle, { depth: DEPTH, gain: 1, time: 0, beamCm }, img);
  return img.data;
}
/** Image x (cm, along the probe) of the pixels the needle made brighter. */
function needleXs(needle, beamCm) {
  const a = frame(null, beamCm), b = frame(needle, beamCm), xs = [];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = (j * W + i) * 4; if (b[k] - a[k] > 40) xs.push((i + 0.5) / W * SIM.FOOT - SIM.FOOT / 2); }
  return xs;
}
// an in-plane needle: tip 0.6 cm right of the centre, 1.2 cm deep, 20° to the skin, coming from the left
const inPlaneDir = norm(add(mul(pr.u, Math.cos(20 * Math.PI / 180)), mul(pr.b, Math.sin(20 * Math.PI / 180))));
const tip0 = add(add(pr.p, mul(pr.u, 0.6)), mul(pr.b, 1.2));

test('engine sliceOf / sliceFade = js/mr/needlemath.js', () => {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 4000; k++) {
    const eA = (rnd() - 0.5) * 4, eB = k % 10 === 0 ? eA : (rnd() - 0.5) * 4, len = k % 97 === 0 ? 0 : rnd() * 9, half = [0.15, 0.25, 0.4][k % 3];
    const pick = r => (r ? [r.h0, r.h1] : null);   // the engine's objects come from another context: compare the numbers
    assert.deepEqual(pick(SIM.sliceOf(eA, eB, len, half)), pick(N.sliceOf(eA, eB, len, half)));
    const ea = rnd() * 0.5;
    assert.equal(SIM.sliceFade(ea, half), N.sliceFade(ea, half));
  }
});

test('engine tipInPlane: the tip is seen inside the beam thickness', () => {
  const nd = { tip: add(tip0, mul(pr.e, 0.2)), dir: inPlaneDir, len: 4 };
  assert.equal(SIM.tipInPlane(pr, nd, DEPTH, BEAM.levels.normal).visible, true);
  assert.equal(SIM.tipInPlane(pr, nd, DEPTH, BEAM.levels.strict).visible, false);
  assert.equal(SIM.tipInPlane(pr, nd, DEPTH, BEAM.levels.easy).visible, true);
});

test('image: needle in the plane shows up to its tip', () => {
  const xs = needleXs({ tip: tip0, dir: inPlaneDir, len: 4 }, BEAM.levels.normal);
  assert.ok(xs.length > 50, `needle pixels ${xs.length}`);
  assert.ok(Math.max(...xs) > 0.6 - 0.1, `reaches the tip: max x ${Math.max(...xs).toFixed(2)}`);
});

test('image: needle crossing the beam shows only its part inside the slice (tip not seen)', () => {
  const a = 10 * Math.PI / 180;
  const dir = norm(add(mul(inPlaneDir, Math.cos(a)), mul(pr.e, Math.sin(a))));
  const nd = { tip: add(tip0, mul(pr.e, 0.5)), dir, len: 4 };   // tip 5 mm off the plane, hub 1.9 mm on the other side
  const s = N.sliceOf(-0.194, 0.5, 4, 0.25);
  const xs = needleXs(nd, BEAM.levels.normal);
  assert.ok(xs.length > 20, `some shaft is seen: ${xs.length} pixels`);
  const endX = Math.max(...xs), tipX = 0.6;
  assert.ok(endX < tipX - 0.8, `the bright line ends ${(tipX - endX).toFixed(2)} cm before the tip`);
  assert.ok(s && s.h1 < 4);
  // Easy shows more of it, Strict less
  const xe = needleXs(nd, BEAM.levels.easy), xt = needleXs(nd, BEAM.levels.strict);
  assert.ok(Math.max(...xe) > endX && Math.max(...xt) < endX, `easy ${Math.max(...xe).toFixed(2)} normal ${endX.toFixed(2)} strict ${Math.max(...xt).toFixed(2)}`);
});

test('image: needle parallel to the plane, 2 mm off: seen in Easy and Normal, not in Strict', () => {
  const nd = { tip: add(tip0, mul(pr.e, 0.2)), dir: inPlaneDir, len: 4 };
  assert.ok(needleXs(nd, BEAM.levels.easy).length > 50);
  assert.ok(needleXs(nd, BEAM.levels.normal).length > 50);
  assert.equal(needleXs(nd, BEAM.levels.strict).length, 0);
});

test('image: out-of-plane needle shows as a short bright mark where it crosses', () => {
  const dir = norm(add(mul(pr.e, Math.cos(50 * Math.PI / 180)), mul(pr.b, Math.sin(50 * Math.PI / 180))));
  const nd = { tip: add(add(pr.p, mul(pr.b, 1.2)), mul(pr.e, 0.3)), dir, len: 4 };   // crossed the plane, tip 3 mm past it
  const xs = needleXs(nd, BEAM.levels.normal);
  assert.ok(xs.length > 0, 'a mark is seen');
  assert.ok(Math.max(...xs) - Math.min(...xs) < 0.3, 'narrow across the image');
});
