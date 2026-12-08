// Foam punctures map (session S3; plain JS, no three.js: tests/puncturemath.test.mjs).
// A hole = where the real rod went into the foam top. Stored in the BLOCK frame in mm, so it stays right when the
// block is found again by its Quest anchor: a = from sticker 1 towards sticker 3 (head -> foot), c = towards sticker 2 (far side).
import { PUNCT } from './config.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Height (mm) of a room point above the foam top (the plane of the stickers); negative = inside the foam. */
export const heightMM = (frame, p) => dot(sub(p, frame.p1), frame.up) * 1000;

/** Block coordinates [a, c] (mm) of a room point (projected onto the top). */
export function toBlock(frame, p) {
  const q = sub(p, frame.p1);
  return [dot(q, frame.long) * 1000, dot(q, frame.across) * 1000];
}

/** Room point of block coordinates [a, c] (mm), lifted liftM above the top. */
export function fromBlock(frame, ac, liftM = 0) {
  return [0, 1, 2].map(i => frame.p1[i] + frame.long[i] * ac[0] / 1000 + frame.across[i] * ac[1] / 1000 + frame.up[i] * liftM);
}

/** Is [a, c] on the block top (with marginMM)? */
export function onTop(frame, ac, marginMM = 0) {
  return ac[0] >= -marginMM && ac[0] <= frame.len13M * 1000 + marginMM && ac[1] >= -marginMM && ac[1] <= frame.widthM * 1000 + marginMM;
}

/** Where the rod line (tip, unit dir pointing to the tip) crosses the foam top, in block coordinates. null = rod about parallel to the top. */
export function topCrossing(frame, tip, dir) {
  const du = dot(dir, frame.up);
  if (Math.abs(du) < 0.1) return null;
  const h = dot(sub(tip, frame.p1), frame.up);
  const s = h / du;   // the rod goes back this far (m) from the tip to the top plane
  return toBlock(frame, [tip[0] - dir[0] * s, tip[1] - dir[1] * s, tip[2] - dir[2] * s]);
}

/**
 * Add a hole to the list (a NEW list is returned; the old one is not changed). A hole within mergeMM of a saved one is
 * the same hole (not added). At most max holes are kept (the oldest go first). Values are kept to 0.1 mm.
 */
export function addPuncture(list, ac, cfg = PUNCT) {
  const p = [Math.round(ac[0] * 10) / 10, Math.round(ac[1] * 10) / 10];
  if (list.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < cfg.mergeMM)) return { list, added: false };
  const out = [...list, p];
  while (out.length > cfg.max) out.shift();
  return { list: out, added: true };
}

/** Saved holes from localStorage: keep only [number, number] pairs. */
export function cleanPunctures(x, cfg = PUNCT) {
  if (!Array.isArray(x)) return [];
  return x.filter(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)).slice(-cfg.max).map(p => [p[0], p[1]]);
}

/**
 * Detects one entry into the foam: step(hMM) with the rod tip height above the foam top (mm). True once when the tip
 * goes deeper than depthMM; armed again only when the tip has come back above rearmMM (so jitter does not make new holes).
 */
export class FoamEntry {
  constructor(cfg = PUNCT) { this.cfg = cfg; this.armed = true; }
  step(hMM) {
    if (hMM >= this.cfg.rearmMM) this.armed = true;
    if (this.armed && hMM <= -this.cfg.depthMM) { this.armed = false; return true; }
    return false;
  }
}
