// MR constants for the probe (session S2). Plain numbers, no three.js.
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
