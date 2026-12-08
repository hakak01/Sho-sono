// Constants for the MR sessions (S2: probe, contact, pressure; S3: needle, beam thickness, haptics, bone stop, holes). Plain numbers, no three.js.
// Every value marked TUNABLE can be changed after the headset test; the Node tests use these same values.

/** Probe face calibration (matchbox on the cross of the block top). */
export const PROBE_CAL = {
  settleS: 0.2,        // after the trigger press, wait this long (the press jolts the hand)
  steadyS: 0.5,        // then average this much time of grip poses
  steadyMaxMM: 1,      // reject if the grip moved more than this from the average (mm)
  steadyMaxDeg: 1,     // ... or turned more than this from the average (degrees)
  goodMM: 3,           // A/B centre difference: good up to this (mm)       TUNABLE
  goodDeg: 3,          // A/B beam-angle difference: good up to this (deg)  TUNABLE
  warnMM: 5,           // above this: warning, redo recommended (mm)        TUNABLE
  warnDeg: 5,          // above this: warning, redo recommended (deg)       TUNABLE
  turnedMaxDeg: 30,    // B must give the same long axis as A within this (the probe was turned 180°)
  checkGoodMM: 3,      // "Probe check": centre error good up to this (mm)
  checkGoodDeg: 3,     // "Probe check": angle error good up to this (deg)
};

/** Real contact, pressure and tissue compression (MR only). */
export const PRESS = {
  faceLenMM: 50,       // matchbox face, long side (the image is the middle 40 mm)
  faceWidthMM: 15,     // matchbox face, short side (tilting sideways keeps contact while one edge touches)
  contactMM: 2,        // a column has contact when the real face there is at most this high above the foam top   TUNABLE
  maxMM: 12,           // pressure is counted 0 to this (mm below the foam top)                                      TUNABLE
  belowMaxMM: 30,      // deeper than this below the foam top = not on the block (e.g. beside it)
  edgeMarginM: 0.02,   // the face centre must be over the block top, with this margin (m)
  gelMaxCm: 2,         // virtual-skin gap (flat block vs curved shoulder) that still counts as gel (cm)             TUNABLE
  dcCm: 2.5,           // tissue compression: only the top Dc of tissue is squeezed (cm)                             TUNABLE
  lightMM: 4,          // the pressure bar: up to this = "light"                                                     TUNABLE
  // veins flatten along the beam and close fully at veinCloseMM(depth) of pressure:
  veinCloseMM: 4,      // a superficial vein closes at this pressure (mm)                                            TUNABLE
  veinSuperficialCm: 1,// "superficial" = centre at most this deep (cm)                                              TUNABLE
  veinPerCmMM: 4,      // each cm deeper needs this much more pressure (mm)                                          TUNABLE
  veinWiden: 0.5,      // a fully closed vein is this much wider (0.5 = 1.5 × its width); the engine allows up to 0.6 TUNABLE
  hintClosed: 0.7,     // coach hint when a vein in view is more than this closed (0.7 = 70 %)                       TUNABLE
};

// ---------------------------------------------------------------- session S3: the needle in MR

/**
 * Beam thickness (ALL modes): the half-thickness of the image slice. Only the part of the needle inside the slice shows.
 * Training levels, not claims about real probes. Saved in this browser under BEAM.key (not the MR key).
 */
export const BEAM = {
  levels: { easy: 0.4, normal: 0.25, strict: 0.15 },   // cm: ±4, ±2.5, ±1.5 mm                                      TUNABLE
  order: ['easy', 'normal', 'strict'],
  label: { easy: 'Easy ±4 mm', normal: 'Normal ±2.5 mm', strict: 'Strict ±1.5 mm' },
  def: 'normal',
  key: 'sono.beam',
  barMM: 8,            // the coach plane bar shows ± this many mm around the beam
};

/** Needle vibrations (needle controller only; the probe controller buzzes only during its calibration). i = 0–1, ms = length. */
export const HAPTIC = {
  skin:     { i: 0.25, ms: 15 },                        // skin entry: one light tick                                 TUNABLE
  pop:      { i: 0.55, ms: 30, gapS: 0.25 },            // fascia / tendon / ligament / capsule: one short medium pulse TUNABLE
  nerve:    { i: 1.0, ms: 35, gapS: 0.4 },              // nerve or root touch: sharp, strong, short                   TUNABLE
  vessel:   { i: 0.7, ms: 30, n: 2, gapMs: 70, gapS: 0.5 }, // vessel puncture: two quick pulses                       TUNABLE
  bone:     { i: 1.0, ms: 80 },                         // bone contact: one strong pulse ...                          TUNABLE
  boneBuzz: { i: 0.12, ms: 60, gapS: 0.05 },            // ... then a gentle continuous buzz while the rod is past the bone (MR) TUNABLE
  danger:   { i: 0.8, ms: 60 },                         // pleura, spinal canal, deep near the foramen, inject into a vessel
  target:   { i: 0.3, ms: 20 },                         // coach on: the tip enters the target
};

/** Bone stop (the virtual needle stops on bone; the real rod can go on through the foam). */
export const BONE = {
  msgMM: 1,            // "Rod is X mm past bone, pull back" (and the MR buzz) from this much past the bone surface   TUNABLE
  releaseMM: 1,        // once on bone, the tip stays on it until the rod is this much short of the bone (no flicker) TUNABLE
  backCm: 0.04,        // the virtual tip stops this far before the bone surface (as before S3)
  minCm: 0.05,         // shortest virtual needle
};

/** Tracking guard look (the GUARD limits themselves are in trackguard.js, copied from the knee app). */
export const TRACK = { grey: 0x7d8a8f };

/** Foam punctures map: where the rod went into the foam top (block frame, mm). */
export const PUNCT = {
  depthMM: 3,          // a hole is recorded when the rod tip is this deep below the foam top ...                    TUNABLE
  rearmMM: 1,          // ... and the next one only after the tip came back out this far above it                  TUNABLE
  mergeMM: 2,          // a new hole this close to a saved one is the same hole
  max: 400,            // keep at most this many (oldest dropped)
  dotMM: 4,            // dot size on the block top (mm)
};

/** MR result card: time advancing, pull-backs. */
export const ATTEMPT = {
  advMinMMs: 1,        // advancing = the tip goes deeper faster than this (mm/s, smoothed)                         TUNABLE
  advTauS: 0.15,       // smoothing of that speed (s)
  pullMM: 5,           // a redirection = withdraw more than this (mm) ...                                          TUNABLE
  readvMM: 1,          // ... and then advance again by more than this (mm)                                         TUNABLE
};
