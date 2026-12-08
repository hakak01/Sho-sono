// The ultrasound engine in index.html with MR pressure (opt.real): it must use the same maths as js/mr/pressmath.js.
// Loads the engine and the embedded anatomy from index.html (about 1 s). Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import vm from 'node:vm';
import * as Q from '../js/mr/pressmath.js';
import { PRESS } from '../js/mr/config.js';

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
const T = SIM.T;
const W = 176, H = 160;
const real = (pressMM, f0 = 0, f1 = 1, any = true) => Q.engineOpt({ any, f0, f1, pressMM });
const probeOf = (id, pp = {}) => SIM.probeFromParams(SIM.CASES[id], { slide: 0, sweep: 0, rot: 0, tilt: 0, rock: 0, ...pp });
function frame(id, opt, needle = null) {
  const img = { w: W, h: H, data: new Uint8ClampedArray(W * H * 4), code: new Uint8Array(W * H), shifts: new Float32Array(W), sid: new Int16Array(W * H) };
  const pr = probeOf(id);
  const info = SIM.render(pr, needle, { depth: 3.5, gain: 1, time: 0, ...opt }, img);
  const count = code => img.code.reduce((n, c) => n + (c === code ? 1 : 0), 0);
  return { img, info, count, pr };
}

test('engine tissueDepth / imageDepth = js/mr/pressmath.js', () => {
  for (const p of [0, 0.2, 0.6, 1.2]) for (let k = -5; k <= 700; k++) {
    const t = k * 0.01;
    assert.equal(SIM.tissueDepth(t, p, PRESS.dcCm), Q.tissueDepth(t, p, PRESS.dcCm), `s(${t}) p=${p}`);
    assert.equal(SIM.imageDepth(t, p, PRESS.dcCm), Q.imageDepth(t, p, PRESS.dcCm), `t(${t}) p=${p}`);
  }
});

test('no press = the same image as before MR (all columns in contact)', () => {
  const a = frame('isb', {}), b = frame('isb', { real: real(0) });
  assert.equal(b.info.contact, true);
  assert.equal(b.count(T.VEIN), a.count(T.VEIN));
  assert.equal(b.count(T.ART), a.count(T.ART));
});

test('veins close with pressure (superficial first); arteries stay; the needle still meets a round vein', () => {
  const v0 = frame('isb', { real: real(0) }), v3 = frame('isb', { real: real(3) }), v12 = frame('isb', { real: real(12) });
  assert.ok(v0.count(T.VEIN) > 500, 'veins in view');
  assert.ok(v3.count(T.VEIN) < v0.count(T.VEIN), 'fewer vein pixels at 3 mm');
  assert.equal(v12.count(T.VEIN), 0, 'all veins closed at 12 mm');
  // the external jugular is superficial: 3 mm closes it 3/4, as pressmath says
  assert.ok(Math.abs(v3.info.veinMax - Q.veinClosure(3, 0.5)) < 0.01, `veinMax ${v3.info.veinMax}`);
  assert.ok(v12.info.veinMax > PRESS.hintClosed, 'coach hint level');
  assert.ok(v12.count(T.ART) > 0.85 * v0.count(T.ART), 'arteries are not flattened');
  // after an MR render the needle test is round again: a point inside the internal jugular is still vein
  const ij = SIM.chainByName('internal jugular vein'), p = ij.pts[Math.floor(ij.pts.length / 2)];
  assert.equal(SIM.classify(p[0], p[1], p[2], v12.pr.b), T.VEIN);
});

test('lift-off: columns without real contact are black; no contact = no image', () => {
  const half = frame('isb', { real: real(0, 0, 0.5) });
  assert.equal(half.info.contact, true);
  let leftOn = 0, rightOn = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i, on = half.img.code[k] !== 0;
    const f = (i + 0.5) / W;
    if (f > 0.5) { if (on) rightOn++; if (f > 0.6) assert.equal(half.img.data[k * 4], 0, 'black (away from the edge, where the beam blur spreads)'); } else if (on) leftOn++;
  }
  assert.equal(rightOn, 0, 'right half lifted'); assert.ok(leftOn > 1000, 'left half shows');
  const none = frame('isb', { real: real(0, 0, 0, false) });
  assert.equal(none.info.contact, false);
});

for (const id of ['sasd', 'lhb']) test(`pressing moves tissue up by the s(t) mapping (bone surface row, ${id}), so overlays can use imageDepth`, () => {
  const p = 8, a = frame(id, { real: real(0) }), b = frame(id, { real: real(p) });
  const dz = 3.5 / H, firstBone = (img, i) => { for (let j = 0; j < H; j++) if (img.code[j * W + i] === T.BONE) return j; return -1; };
  let n = 0, err = 0;
  for (let i = 10; i < W - 10; i += 4) {
    const j0 = firstBone(a.img, i), jp = firstBone(b.img, i);
    if (j0 < 0 || jp < 0) continue;
    const want = Q.imageDepth((j0 + 0.5) * dz, p / 10, PRESS.dcCm) / dz - 0.5;
    err = Math.max(err, Math.abs(jp - want)); n++;
  }
  assert.ok(n > 10, 'bone in view'); assert.ok(err <= 1.5, `bone row off by ${err} px`);
  assert.ok(b.info.pressCm === p / 10 && b.info.dcCm === PRESS.dcCm, 'frame info carries the mapping');
});
