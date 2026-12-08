// Real probe contact, pressure and tissue compression maths (plain JS, no three.js, so it can be tested in Node).
// MR only. Room = MR 'local-floor', metres. The block top = the plane of the three stickers (js/mr/blockmath.js).
// The ultrasound engine in index.html (render, chainCode) uses the SAME formulas for tissueDepth and the vein shape;
// tests/pressengine.test.mjs loads the engine and checks that both agree.
import { PRESS } from './config.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export const IMAGE_WIDTH_M = 0.04;   // the engine's image width (FOOT = 4 cm): the middle 40 mm of the 50 mm face

/**
 * Height (mm) of the real face above the foam top at the two ends of the image: left (marker side) and right.
 * face = { c: centre, uImg: unit, image left -> right, e: unit across the face (elevation) } in the room.
 * The lowest point across the face width counts, so tilting sideways keeps contact while one edge still touches.
 */
export function faceHeights(frame, face, cfg = PRESS) {
  const up = frame.up;
  const h0 = dot(sub(face.c, frame.p1), up) * 1000;
  const slope = dot(face.uImg, up) * 1000;                         // mm per metre along the face
  const edge = (cfg.faceWidthMM / 2) * Math.abs(dot(face.e, up));  // the lower long edge is this much lower (mm)
  const half = IMAGE_WIDTH_M / 2;
  return { hL: h0 - slope * half - edge, hR: h0 + slope * half - edge, hC: h0 - edge };
}

/** Is the point over the block top (the rectangle of stickers 1, 2, 3), with a margin? */
export function overBlockTop(frame, p, marginM = PRESS.edgeMarginM) {
  const q = sub(p, frame.p1);
  const a = dot(q, frame.long), b = dot(q, frame.across);
  return a >= -marginM && a <= frame.len13M + marginM && b >= -marginM && b <= frame.widthM + marginM;
}

/**
 * Columns with contact. The face is straight, so its height h(f) = hL + (hR − hL)·f is linear in the image position
 * f (0 = left edge, 1 = right edge) and the contact columns form one interval [f0, f1]. any = false: no contact at all.
 */
export function contactInterval(hL, hR, maxMM = PRESS.contactMM) {
  maxMM += 1e-6;                         // exactly at the limit counts as contact (rounding)
  const d = hR - hL;
  if (Math.abs(d) < 1e-9) return hL <= maxMM ? { any: true, f0: 0, f1: 1 } : { any: false, f0: 0, f1: 0 };
  const fx = (maxMM - hL) / d;           // where h = maxMM
  let f0 = 0, f1 = 1;
  if (d > 0) f1 = Math.min(1, fx); else f0 = Math.max(0, fx);
  return f1 >= f0 ? { any: true, f0, f1 } : { any: false, f0: 0, f1: 0 };
}

/** Per image column (W columns): true when the column has contact. Same rule as the engine: column centre in [f0, f1]. */
export function columnContact(W, ci) {
  const out = new Array(W);
  for (let i = 0; i < W; i++) { const f = (i + 0.5) / W; out[i] = ci.any && f >= ci.f0 && f <= ci.f1; }
  return out;
}

/** Pressure (mm, 0 to maxMM): how far the face is below the foam top, averaged over the contact columns. */
export function pressFrom(hL, hR, ci, maxMM = PRESS.maxMM) {
  if (!ci.any) return 0;
  const n = 33;
  let s = 0;
  for (let k = 0; k < n; k++) {
    const f = ci.f0 + (ci.f1 - ci.f0) * (k + 0.5) / n;
    s += clamp(-(hL + (hR - hL) * f), 0, maxMM);
  }
  return s / n;
}

/**
 * Everything the engine needs for one frame. face as for faceHeights. Returns
 * { any, f0, f1, pressMM, hL, hR, over } (any = false: no image; over = false: the face is not over the block top).
 */
export function realContact(frame, face, cfg = PRESS) {
  const h = faceHeights(frame, face, cfg);
  const over = overBlockTop(frame, face.c, cfg.edgeMarginM);
  const tooDeep = Math.min(h.hL, h.hR) < -cfg.belowMaxMM;
  const ci = over && !tooDeep ? contactInterval(h.hL, h.hR, cfg.contactMM) : { any: false, f0: 0, f1: 0 };
  return { ...ci, pressMM: pressFrom(h.hL, h.hR, ci, cfg.maxMM), hL: h.hL, hR: h.hR, over };
}

/** The opt.real object for the engine's render() (cm where the engine uses cm). */
export function engineOpt(rc, cfg = PRESS) {
  return { any: rc.any, f0: rc.f0, f1: rc.f1, pressMM: rc.pressMM, pressCm: rc.pressMM / 10, dcCm: cfg.dcCm, gelCm: cfg.gelMaxCm,
    vCloseMM: cfg.veinCloseMM, vSupCm: cfg.veinSuperficialCm, vPerCmMM: cfg.veinPerCmMM, vWiden: cfg.veinWiden };
}

// ---------- tissue compression ----------
// Only the top Dc of tissue is squeezed by the press p. Image depth t (below the skin) shows tissue depth s(t):
//   s(t) = t·Dc/(Dc − p) for t < Dc − p, else t + p.   Continuous at t = Dc − p (s = Dc) and increasing.
/** Tissue depth shown at image depth t (same units for t, p, Dc). */
export function tissueDepth(t, p, Dc) {
  if (!(p > 0) || t <= 0) return t;
  const q = Math.min(p, Dc * 0.95);
  return t < Dc - q ? t * Dc / (Dc - q) : t + q;
}
/** Image depth where tissue depth s is shown (the inverse of tissueDepth). */
export function imageDepth(s, p, Dc) {
  if (!(p > 0) || s <= 0) return s;
  const q = Math.min(p, Dc * 0.95);
  return s < Dc ? s * (Dc - q) / Dc : s - q;
}

// ---------- veins ----------
/** Pressure (mm) that closes a vein whose centre is depthCm below the skin. */
export function veinCloseMM(depthCm, cfg = PRESS) {
  return cfg.veinCloseMM + cfg.veinPerCmMM * Math.max(0, depthCm - cfg.veinSuperficialCm);
}
/** How closed a vein is: 0 = round, 1 = flat (closed). */
export function veinClosure(pressMM, depthCm, cfg = PRESS) {
  return clamp(pressMM / veinCloseMM(depthCm, cfg), 0, 1);
}
/** The flattened vein: semi-axis along the beam rb and across ra (a vein of radius r becomes an ellipse). */
export function veinShape(r, closure, widen = PRESS.veinWiden) {
  return { rb: r * (1 - closure), ra: r * (1 + Math.min(0.6, widen) * closure) };
}
export const VEIN_WALL_CM = 0.02;
/**
 * What a point is, given its offset from the vein centre: db along the beam, dp across (cm).
 * 'lumen' (inside the flattened vein), 'wall' (the thin bright wall around it; a closed vein is only a bright line) or ''.
 */
export function veinPart(db, dp, r, closure, widen = PRESS.veinWiden) {
  const { rb, ra } = veinShape(r, closure, widen);
  if (rb > 1e-4 && (db * db) / (rb * rb) + (dp * dp) / (ra * ra) < 1) return 'lumen';
  const wb = rb + VEIN_WALL_CM, wa = ra + VEIN_WALL_CM;
  if ((db * db) / (wb * wb) + (dp * dp) / (wa * wa) < 1) return 'wall';
  return '';
}
