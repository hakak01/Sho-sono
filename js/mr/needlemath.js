// Needle maths for session S3 (plain JS, no three.js, so it can be tested in Node: tests/needlemath.test.mjs).
// Lengths in the engine frame are cm; results for people are mm.
// The ultrasound engine in index.html (render) keeps its own copy of sliceOf and sliceFade (it runs in a worker);
// tests/sliceengine.test.mjs loads the engine and checks that both agree.
import { BONE, ATTEMPT } from './config.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * The part of a straight shaft inside the image slice |e| <= half (partial visibility, as on a real scanner).
 * eA = distance of the hub end from the beam plane (cm, signed), eB = of the tip, len = shaft length (cm).
 * Returns null (no part in the slice) or { h0, h1 } = the inside part, as distances from the hub (cm).
 */
export function sliceOf(eA, eB, len, half) {
  if (!(len > 0)) return Math.abs(eB) <= half ? { h0: 0, h1: 0 } : null;
  const de = (eB - eA) / len;
  if (Math.abs(de) < 1e-9) return Math.abs(eA) <= half ? { h0: 0, h1: len } : null;
  let a = (-half - eA) / de, b = (half - eA) / de;
  if (a > b) { const t = a; a = b; b = t; }
  const h0 = a > 0 ? a : 0, h1 = b < len ? b : len;
  return h0 <= h1 ? { h0, h1 } : null;
}

/** Brightness of the shaft at distance ea (cm, >= 0) from the beam plane: full in the middle 60 % of the slice, 0.4 at its edge. */
export function sliceFade(ea, half) {
  const k = 0.6 * half;
  return ea <= k ? 1 : ea >= half ? 0.4 : 1 - 0.6 * (ea - k) / (half - k);
}

/**
 * Coach plane bar: where the tip is compared with the beam plane.
 * tip, dir = needle (engine frame, cm, dir unit); pr = probe { p, u, b, e } (u = along the image, b = beam, e = elevation).
 * side: 'left' / 'right' = as you look along the needle (skin down), used when the needle runs along the probe (in-plane);
 *       'short' / 'past' = the tip has not yet reached / has gone through the beam plane (needle across the probe, out-of-plane);
 *       '' = in the plane's direction but no clear side.
 * signedMM: + = right / past, for the bar. angleDeg = angle between the needle and the beam plane.
 */
export function planeInfo(tip, dir, pr, half) {
  const eCm = dot(sub(tip, pr.p), pr.e);
  const de = dot(dir, pr.e);
  const angleDeg = Math.asin(Math.min(1, Math.abs(de))) * 180 / Math.PI;
  const eMM = Math.abs(eCm) * 10;
  const inSlice = Math.abs(eCm) <= half;
  const pu = dot(dir, pr.u), pb = dot(dir, pr.b), n = Math.hypot(pu, pb);
  let side = '', sgn = 0;
  if (Math.abs(pu) >= 0.3) {
    // forward F = (pu·u + pb·b)/n, up U = −b (out of the skin); right R = F × U = −pu (u × b)/n; R·e tells which side +e is
    const rDotE = -pu * dot(cross(pr.u, pr.b), pr.e) / n;
    sgn = Math.sign(eCm * rDotE) || 0;
    side = sgn > 0 ? 'right' : sgn < 0 ? 'left' : '';
  } else if (Math.abs(de) > 1e-6) {
    sgn = eCm * de < 0 ? -1 : 1;   // going on along the needle brings the tip closer to the plane = it is still short of it
    side = sgn < 0 ? 'short' : 'past';
  }
  return { eMM, signedMM: sgn ? sgn * eMM : eMM * Math.sign(eCm), side, angleDeg, inSlice };
}

/** Words for the bar, e.g. 'IN BEAM · tip 1.2 mm right of beam · angle 4°' (angle = needle to the beam plane). */
export function planeText(pi) {
  const w = { left: 'left of beam', right: 'right of beam', short: 'short of beam', past: 'past beam', '': 'off beam' }[pi.side];
  return `${pi.inSlice ? 'IN BEAM · ' : ''}tip ${pi.eMM.toFixed(1)} mm ${w} · angle ${pi.angleDeg.toFixed(0)}°`;
}

/**
 * Bone stop. lenCm = the needle (= real rod) length from the hub to the real tip; boneAtCm = the first bone along the shaft
 * (null = none; when wasOnBone, search a little past the tip: releaseMM). The virtual needle stops just short of the bone;
 * the shaft keeps the rod's angle. pastMM = how far the real tip is past the bone surface (negative = still short of it).
 */
export function boneStop(lenCm, boneAtCm, wasOnBone, cfg = BONE) {
  if (boneAtCm === null || boneAtCm === undefined) return { onBone: false, len: lenCm, pastMM: 0 };
  const pastMM = (lenCm - boneAtCm) * 10;
  if (!(pastMM >= 0 || (wasOnBone && pastMM > -cfg.releaseMM))) return { onBone: false, len: lenCm, pastMM: 0 };
  let len = Math.max(cfg.minCm, boneAtCm - cfg.backCm);
  if (pastMM < 0) len = Math.min(len, lenCm);
  return { onBone: true, len, pastMM };
}

/**
 * Redirections for the MR result card: a withdrawal of more than pullMM, then a re-advance of more than readvMM.
 * step(depthMM) with the tip depth along the needle from the skin entry; reset() when the needle leaves the skin.
 */
export class PullCounter {
  constructor(cfg = ATTEMPT) { this.cfg = cfg; this.count = 0; this.reset(); }
  reset() { this.deep = null; this.low = 0; this.out = false; }
  step(depthMM) {
    const c = this.cfg;
    if (this.deep === null) { this.deep = depthMM; return false; }
    if (!this.out) {
      if (depthMM > this.deep) this.deep = depthMM;
      else if (depthMM < this.deep - c.pullMM) { this.out = true; this.low = depthMM; }
    } else if (depthMM < this.low) this.low = depthMM;
    else if (depthMM > this.low + c.readvMM) { this.count++; this.out = false; this.deep = depthMM; return true; }
    return false;
  }
}

/**
 * Time with the tip visible while advancing (MR result card). step(depthMM, under, visible, dt):
 * under = the tip is under the probe (it could be seen), visible = it is in the image. Advancing = the smoothed
 * speed into the tissue is above advMinMMs. pct() = visible time / advancing time (%), null before any advance.
 */
export class AdvanceMeter {
  constructor(cfg = ATTEMPT) { this.cfg = cfg; this.advS = 0; this.visS = 0; this.reset(); }
  reset() { this.prev = null; this.v = 0; }
  step(depthMM, under, visible, dt) {
    if (this.prev === null || !(dt > 0)) { this.prev = depthMM; return false; }
    const v = (depthMM - this.prev) / dt;
    this.prev = depthMM;
    this.v += (v - this.v) * (1 - Math.exp(-dt / this.cfg.advTauS));
    const adv = this.v > this.cfg.advMinMMs;
    if (adv && under) { this.advS += dt; if (visible) this.visS += dt; }
    return adv;
  }
  pct() { return this.advS > 0 ? Math.round(100 * this.visS / this.advS) : null; }
}
