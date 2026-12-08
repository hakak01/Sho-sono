// Session S3 foam punctures map: block coordinates, rod crossing the foam top, the saved list, entry detection, storage.
// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { heightMM, toBlock, fromBlock, onTop, topCrossing, addPuncture, cleanPunctures, FoamEntry } from '../js/mr/puncturemath.js';
import { blockFrame } from '../js/mr/blockmath.js';
import { PUNCT } from '../js/mr/config.js';

const near = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);
// a 30 x 20 cm block, turned 30° in the room and tilted 3°, top at 0.8 m
const rot = (v, a) => [v[0] * Math.cos(a) - v[2] * Math.sin(a), v[1], v[0] * Math.sin(a) + v[2] * Math.cos(a)];
const tilt = (v, a) => [v[0], v[1] * Math.cos(a) - v[2] * Math.sin(a), v[1] * Math.sin(a) + v[2] * Math.cos(a)];
const place = v => { const r = rot(tilt(v, 3 * Math.PI / 180), Math.PI / 6); return [r[0] + 0.4, r[1] + 0.8, r[2] - 0.3]; };
const F = blockFrame(place([0, 0, 0]), place([0, 0, -0.2]), place([0.3, 0, 0]));

test('block coordinates: there and back, height above the foam', () => {
  assert.ok(F.ok);
  for (const ac of [[0, 0], [150, 100], [300, 200], [42.5, 7.5]]) {
    const p = fromBlock(F, ac);
    const back = toBlock(F, p);
    near(back[0], ac[0], 1e-6); near(back[1], ac[1], 1e-6);
    near(heightMM(F, p), 0, 1e-6);
    near(heightMM(F, fromBlock(F, ac, -0.01)), -10, 1e-6, 'lifted -1 cm = 10 mm into the foam');
  }
  assert.ok(onTop(F, [150, 100])); assert.ok(!onTop(F, [-5, 100])); assert.ok(onTop(F, [-5, 100], 10)); assert.ok(!onTop(F, [150, 260]));
});

test('topCrossing: where the rod went into the foam top', () => {
  const entry = [120, 80];
  const e = fromBlock(F, entry);
  // rod going down at 45° towards the foot end
  const dir = [0, 1, 2].map(i => (F.long[i] - F.up[i]) / Math.SQRT2);
  const tip = e.map((x, i) => x + dir[i] * 0.015);   // 15 mm along the rod, in the foam
  assert.ok(heightMM(F, tip) < -10);
  const x = topCrossing(F, tip, dir);
  near(x[0], entry[0], 1e-6); near(x[1], entry[1], 1e-6);
  assert.equal(topCrossing(F, tip, F.long), null, 'rod parallel to the top');
});

test('addPuncture: merge close holes, round, keep at most max, never change the old list', () => {
  let list = [];
  let r = addPuncture(list, [100.04, 50.06]);
  assert.ok(r.added); assert.deepEqual(r.list, [[100, 50.1]]); assert.deepEqual(list, [], 'old list unchanged');
  list = r.list;
  r = addPuncture(list, [101.2, 50.5]); assert.equal(r.added, false, `within ${PUNCT.mergeMM} mm = same hole`); assert.equal(r.list, list);
  r = addPuncture(list, [103, 50]); assert.ok(r.added); assert.equal(r.list.length, 2);
  let big = [];
  for (let k = 0; k < PUNCT.max + 25; k++) big = addPuncture(big, [k * 3, 0]).list;
  assert.equal(big.length, PUNCT.max);
  assert.deepEqual(big[0], [25 * 3, 0], 'the oldest went first');
});

test('cleanPunctures: only [number, number] pairs survive from storage', () => {
  assert.deepEqual(cleanPunctures(null), []);
  assert.deepEqual(cleanPunctures([[1, 2], [3], 'x', [4, NaN], [5, 6, 7], [8, 9]]), [[1, 2], [8, 9]]);
});

test('FoamEntry: one hole per entry; jitter does not make new holes', () => {
  const f = new FoamEntry();
  const seq = [10, 5, 0, -1, -2.9, -3, -4, -3.2, -2.5, -3.5, -2, -0.5, 0.5, -4];
  const hits = seq.map(h => f.step(h));
  assert.deepEqual(hits.map((h, i) => (h ? i : -1)).filter(i => i >= 0), [5], 'only the first time past -3 mm');
  assert.equal(f.step(1.2), false); assert.equal(f.step(-3.1), true, 're-armed after coming back above +1 mm');
});

test('saved in sono-mr-v1: punctures and the toggles survive a reload; junk is dropped', async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  const M = await import('../js/mr/mrsettings.js');
  assert.deepEqual(M.mrs.punctures, []); assert.equal(M.mrs.showHoles, false); assert.equal(M.mrs.planeBar, false);
  M.mrs.punctures = [[10, 20], [30.5, 40]]; M.mrs.showHoles = true;
  M.save();
  const saved = JSON.parse(store.get('sono-mr-v1'));
  assert.deepEqual(saved.punctures, [[10, 20], [30.5, 40]]);
  saved.punctures.push('junk', [1]); saved.planeBar = 'yes';
  store.set('sono-mr-v1', JSON.stringify(saved));
  M.mrs.punctures = []; M.mrs.showHoles = false;
  M.load();
  assert.deepEqual(M.mrs.punctures, [[10, 20], [30.5, 40]]);
  assert.equal(M.mrs.showHoles, true); assert.equal(M.mrs.planeBar, false, 'wrong type ignored');
  assert.equal(store.has('knee-mr-settings-v1'), false, 'the knee key is never written');
  delete globalThis.localStorage;
});
