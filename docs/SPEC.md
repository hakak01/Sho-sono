# Spec

## What exists
- index.html (anatomy embedded as base64) plus the MR code in js/mr/ (ES modules) and Node tests in tests/.
- three.js 0.160.0 from cdn.jsdelivr.net, loaded ONCE through an importmap ("three"); index.html and js/mr/ both import 'three'.
- Ultrasound-guided shoulder injections and nerve blocks: SSNB, axillary nerve, interscalene, plus shoulder injections (glenohumeral joint, SASD bursa, biceps sheath, AC joint).
- Phone/computer: sliders for probe and needle.
- Quest 3 VR (unchanged): Enter VR. Left controller = probe (face 6 cm in front, or just below the handle with "probe by its handle"); right controller = needle (9 cm forward, or out of the handle bottom with "needle like a pen"). Right trigger = inject, A/B = finish/new attempt, X = move the shoulder so the window sits under the probe, Y = view (patient / see inside / inside + image), left stick = depth, gain, next target. Hand tracking also supported (VR only).
- Quest 3 MR: Enter MR (replaced the old Passthrough button). See below.
- Tests: `node --test tests/*.test.mjs` (Node 22 needs the file names, not the folder).

## Decisions (owner, Dec 2026)
- Probe = LEFT controller. From S2 its tail end carries a matchbox face. Until S2 the MR probe uses the old "probe by its handle" pose.
- Needle = RIGHT controller with the knee app's scope rod. The rod tip IS the needle tip.
- Block is flat for v1.
- "Probe hand" in MR is a saved setting (default LEFT); the needle rod is always on the other controller. Each controller keeps its own rod calibration (settings rods.left / rods.right). VR keeps its own old "Probe in right hand" checkbox.

## Mixed reality (MR) mode
Physical setup:
- Thermocol block (~30 x 20 x 10 cm) on a board taped to a table, 1-2 cm soft foam on top, covered with cling film; sides taped.
- 3 round stickers on the block top: 1 = head end, near corner (your side); 2 = head end, far corner; 3 = foot end, near corner. A cross with a 5 cm line in the middle (probe calibration, S2).
- Probe: a matchbox taped on its narrow side to the bottom (tail end) of the left controller's handle (S2).
- Needle: the knee app's rod (~12 cm past the controller) on the right controller.
- Calibration dent (same as the knee app).

### S1 (done, Dec 2026): MR base, needle rod, block, patient placement
Files: js/mr/mr.js (glue, panel views, lasers), mrsettings.js, rodcal.js, blockcal.js, mrpanel.js, blockmath.js + rodmath.js (pure maths, tested); copied unchanged from Kn33-arthos (commit 7e45920): calibmath.js, regmath.js, oneeuro.js (PoseFilter), trackguard.js (for S3). index.html has only small hooks, each marked "MR hook".

Settings: localStorage 'sono-mr-v1' (probe hand, needle length, look, rod calibrations per controller, block, patient turns and shift). The knee app's 'knee-mr-settings-v1' is only READ (a test checks that no js/mr file writes, removes or clears it).

MR session:
- immersive-ar, optionalFeatures ['local-floor', 'anchors'], transparent background, room hidden. Controllers only (no hand tracking in MR). VR still asks for hand tracking.
- MR panel to your left of the ultrasound screen, 3 tabs: Needle rod / Block / Patient, and a red EXIT MR button. Point either controller at it and pull that controller's trigger. Squeezing the grip button while pointing at a screen carries the screen, the touch buttons and the MR panel together.
- The old touch buttons under the screen also work with the laser + trigger. Their "View" button changes the patient look in MR.
- Buttons in MR: needle trigger = inject (not while pointing at a panel or during a calibration step); during a calibration step: needle trigger = start / stop / record, A = next, B = cancel. X = put the patient back on the block (falls back to "under the probe" if no block). Y = look: hidden → ghost → solid. Left stick as in VR.
- Patient look (saved, default GHOST): HIDDEN = no anatomy (needle, probe, image stay); GHOST = skin 25% + deep structures + image in the body; SOLID = opaque skin ("hides your hands and rod", because it covers the passthrough).
- Ultrasound screen: just beyond the far edge of the block (15 cm), 12 cm below eye height (never lower than 25 cm above the block top), facing you. Without a block it is placed as in VR.
- A small green dot marks the calibrated rod tip; the block outline and the 3 stickers are drawn faintly.

Needle rod (right controller):
- Import from knee app: reads settings.calib (the scope controller = RIGHT unless settings.hands.swap) or settings.probe (the right controller's rod when swapped). Takes hasTip, tipM, hasAxis, axis, tipRmsMM, axisErrDeg, date. No axis there → the grip-to-tip line is used and the panel says so.
- Own calibration (as Kn33-arthos): step 1 tip in the dent, circle the handle ~10 s → solvePivot; step 2 spin the rod about its own axis ~10 s → solveAxis. Shown as RMS mm / degrees with PASS / OK / FAIL (tip: pass < 1.5 mm, ok < 3 mm; direction: pass < 1°, ok < 2°). FAIL is not saved. Tip and direction are saved together at the end of step 2.
- Tip check: tip in the dent, rock in a small circle for 3 s (needs ≥ 10° of rocking and 90 frames); shows the distance between the saved tip and the tip the rocking shows; > 3 mm = "RECALIBRATE".
- Needle length 50 / 80 / 90 mm → 5.0 / 8.0 / 8.9 cm in the simulator (90 keeps the old 8.9 cm so scoring is unchanged). The hub is that length back along the rod axis. Warning if the rod reaches less far past the controller front than the needle (reach = tip·axis − 45 mm, the knee app's grip-to-front distance).
- In MR the needle uses the calibrated tip and axis on the gripSpace pose, smoothed with PoseFilter (One Euro, 1.5 Hz, beta 20, as the knee app). Calibration and sticker touches use the raw pose. The needle stays straight. Not calibrated → the old VR needle.

Block calibration:
- Touch stickers 1, 2, 3 with the needle tip + right trigger. After the press it waits 0.2 s (the press jolts the hand), then averages 0.5 s; rejected if any frame is > 1 mm from the average.
- Frame (blockmath.js): origin = sticker 1; long axis = 1→3 (towards the feet); across = 1→2 made perpendicular; up = top normal pointing away from the table; top centre = midpoint of stickers 2 and 3.
- Warnings (saved anyway): 1–3 < 20 cm, 1–2 < 15 cm, corner at 1 off 90° by > 10°, top tilted > 10°.
- Saved in room coordinates plus a Quest persistent anchor at sticker 1 (stickers stored in the anchor frame). Next MR start: the saved room position is used at once, then the anchor moves the block (and patient) when it is found. No anchor support → "recalibrate if you reset the boundary".
- "Check: touch sticker 1": error in mm, good ≤ 3 mm.

Patient placement on the block:
- The case's scanning window C().contact goes exactly to the block-top centre (+ shift). The patient gets a full 3D rotation so the outward skin normal at the window (−C().b0) points along the block's up.
- Default spin: the patient's head direction (engine +y) is turned towards the sticker 1–2 end (so head-to-foot runs along 1→3). If the head axis is within 30° of the skin normal (window on top of the shoulder) the medial direction (towards the neck) is used instead.
- "Turn patient 90°" (saved per case) turns the patient about the skin normal. "Shift" buttons move the patient 2 cm towards head / foot / near / far (saved, total shown, Reset). Re-placed when the case changes.

Default placement per case (computed from the case data; block with its head end on your LEFT, you on the near side; numbers = how well that body direction lines up, 1 = exactly):

| Case | Skin normal at the window | Head axis to normal | Rule | Facing up | To the sticker 1–2 end | Facing you |
|---|---|---|---|---|---|---|
| SASD bursa | superolateral | 40° | head | superior (0.77) | medial (0.75), i.e. up towards the neck | posterior |
| Posterior GH joint | posterior | 90° | head | posterior | superior | medial |
| Biceps sheath | anterolateral | 90° | head | lateral (0.89) | superior | posterior (0.89) |
| AC joint | superior | 4° | neck (fallback) | superior | medial | posterior |
| Suprascapular | superior, a little posterior | 24° | neck (fallback) | superior (0.92) | medial | posterior (0.93) |
| Axillary nerve | posterolateral | 90° | head | posterior (0.87) | superior | medial (0.87) |
| Interscalene | lateral (side of the neck) | 81° | head | lateral | superior | posterior |

If your block's head end is on your RIGHT, the side facing you is the opposite one (e.g. anterior instead of posterior). "Turn patient 90°" twice turns the patient end to end.

### Still to build
- S2: probe face calibration (matchbox on the cross along the line, trigger; repeat turned 180°; error in mm and degrees); probe: lift-off loses the image, pressing into the foam compresses veins, small gaps drawn as gel. Setting: I stand at the patient's back / side / front.
- S3: needle in MR shown on the image only when in the beam; strictness setting for the in-beam check; vibration on bone / nerve / vessel; tracking-loss warning (js/mr/trackguard.js is already copied).
- S4: headset test fixes.

Known limits: flat block matches the curved shoulder only near the window; tracking error of a few mm; no bone stop feel (vibration instead, S3); holes in foam (shift / replace top layer). In MR, if the controllers are put down, the Quest may show hands as pointers; they are not tracked as hands in MR (S3 tracking guard).
