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
- Probe = LEFT controller. Its tail end carries a matchbox face (calibrated in S2). Without a probe calibration the MR probe uses the old "probe by its handle" pose.
- Needle = RIGHT controller with the knee app's scope rod. The rod tip IS the needle tip.
- Block is flat for v1.
- "Probe hand" in MR is a saved setting (default LEFT); the needle rod is always on the other controller. Each controller keeps its own rod calibration (settings rods.left / rods.right) and its own probe face calibration (probes.left / probes.right). VR keeps its own old "Probe in right hand" checkbox.
- No "I stand at the patient's back / side / front" setting (dropped in S2): "Turn patient 90°" is enough.

## Mixed reality (MR) mode
Physical setup:
- Thermocol block (~30 x 20 x 10 cm) on a board taped to a table, 1-2 cm soft foam on top, covered with cling film; sides taped.
- 3 round stickers on the block top: 1 = head end, near corner (your side); 2 = head end, far corner; 3 = foot end, near corner. A cross at the top centre (midpoint of stickers 2 and 3) with a 5 cm line through it, parallel to sticker 1→3 (head-to-foot), for the probe calibration.
- Probe: a matchbox (face about 5 x 1.5 cm) taped on its narrow side to the bottom of the left controller's handle. A pen dot on one short end = orientation marker = LEFT side of the screen.
- Needle: the knee app's rod (~12 cm past the controller) on the right controller.
- Calibration dent (same as the knee app).

### S1 (done, Dec 2026): MR base, needle rod, block, patient placement
Files: js/mr/mr.js (glue, panel views, lasers), mrsettings.js, rodcal.js, blockcal.js, mrpanel.js, blockmath.js + rodmath.js (pure maths, tested); copied unchanged from Kn33-arthos (commit 7e45920): calibmath.js, regmath.js, oneeuro.js (PoseFilter), trackguard.js (for S3). index.html has only small hooks, each marked "MR hook".

Settings: localStorage 'sono-mr-v1' (probe hand, needle length, look, rod calibrations per controller, block, patient turns and shift). The knee app's 'knee-mr-settings-v1' is only READ (a test checks that no js/mr file writes, removes or clears it).

MR session:
- immersive-ar, optionalFeatures ['local-floor', 'anchors'], transparent background, room hidden. Controllers only (no hand tracking in MR). VR still asks for hand tracking.
- MR panel to your left of the ultrasound screen, 4 tabs: Needle rod / Block / Probe / Patient, and a red EXIT MR button. Point either controller at it and pull that controller's trigger. Squeezing the grip button while pointing at a screen carries the screen, the touch buttons and the MR panel together.
- The old touch buttons under the screen also work with the laser + trigger. Their "View" button changes the patient look in MR.
- Buttons in MR: needle trigger = inject (not while pointing at a panel or during a calibration step); during a calibration step: needle trigger = start / stop / record (probe trigger for the probe steps), A or X = next, B or Y = cancel. X = put the patient back on the block (falls back to "under the probe" if no block). Y = look: hidden → ghost → solid. Left stick as in VR.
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

### S2 (done, Dec 2026): probe face calibration, real contact / lift-off, pressure
Files: js/mr/config.js (all S2 constants; the ones marked TUNABLE can be changed after the headset test), probecalmath.js + pressmath.js (pure maths, tested), probecal.js (the wizard); mr.js has the new Probe tab. index.html: MR hooks in xrUpdate (probe pose), requestUS (opt.real), project(), uiTick (hint), drawMonitor (pressure bar); the engine's render() reads opt.real.

Probe face calibration (Probe tab; needs the block calibration; saved per controller in 'sono-mr-v1' probes.left / probes.right, grip frame):
- Step A: the matchbox rests flat on the cross (not pressed), long side on the line, marker dot towards the HEAD end (sticker 1 side). Probe trigger → wait 0.2 s → average 0.5 s of raw grip poses; rejected if the grip moved > 1 mm or turned > 1° from the average.
- From the block frame and that pose, in the grip frame: face centre c (= the cross centre), beam b (= block down), long axis u (= towards the head end = the marker end).
- Step B: the same turned 180° (marker towards the FOOT end); then u comes out reversed in the room, so the same u in the grip frame. B must agree with A within 30°, else "turn the probe 180°" and B again.
- Result = the average of A and B (a placing error on the cross cancels). Shown: centre difference (mm) and beam-angle difference (degrees). GOOD ≤ 3 mm and 3°; OK up to 5; above 5 mm or 5° = "LARGE: redo A and B" (red). Saved with A (Save), trigger = start again, B = cancel.
- Probe check: rest on the cross, marker to the head: centre error (mm) and angle error (beam vs block down, degrees); also the turn on the line. Good ≤ 3 mm and 3°.
- Buttons during any calibration step: the recording hand's trigger records (its laser is off); A or X = next / save / done; B or Y = cancel, on either controller. X and Y do not place the patient / change the look during a step.
- In MR the probe uses the calibrated c, b, u from the gripSpace pose, smoothed with its own PoseFilter (One Euro 1.5 Hz, beta 20, lever = |c|). The marker end is the LEFT side of the image (the engine's image runs left → right along −u). Not calibrated → the old handle pose. VR and phone unchanged.

Real contact and lift-off (MR with block + probe calibration; js/mr/pressmath.js):
- Height of the real face above the foam top (block plane through the stickers) along the image (the middle 40 mm of the 50 mm face). The lowest point across the 15 mm face width counts (tilting sideways keeps contact while one long edge touches).
- A column has contact if the face there is ≤ 2 mm above the foam top. Heel-toe tilting loses the lifted side; columns without contact are black; whole face > 2 mm up = no image ("Bring the probe to the skin").
- No contact either when the face centre is not over the block top (2 cm margin) or more than 30 mm below it.
- Columns WITH real contact: the image starts at the virtual skin. Gaps from the flat block vs the curved shoulder count as gel up to 2 cm per column; more = that column is black. If the face is inside the virtual body (pressing, or a hollow of the shoulder), the image still starts at the skin.

Pressure, tissue compression and veins (MR only):
- press = mm the real face is below the foam top, averaged over the contact columns, 0–12 mm. Monitor: "Pressure N mm · light / firm" bar (light ≤ 4 mm).
- Only the top Dc = 2.5 cm of tissue is squeezed: image depth t shows tissue depth s(t) = t·Dc/(Dc−p) for t < Dc−p, else t + p. Applied inside render() to the tissue samples, the needle in the image, the speckle and the bone label names; overlays (target ring) use the inverse (imageDepth). The engine has its own copy of these formulas; tests/pressengine.test.mjs checks they match js/mr/pressmath.js.
- Veins flatten ALONG the beam into ellipses (up to 1.5 × wider when closed) and close at 4 mm when superficial (centre ≤ 1 cm deep), + 4 mm per cm deeper (2 cm: 8 mm, 3 cm: 12 mm). A closed vein shows as a thin bright line. For the needle a closed vein is still a round vein (puncture and "blood in the syringe" warnings stay).
- Arteries are not squeezed: they move up with the tissue but stay round in the image and keep pulsing.
- Coach hint (coach on) when a vein in view is more than 70 % closed: "Ease the pressure: you are hiding the veins." Danger hints (tip in a vessel etc.) come first.
- Without opt.real (VR, phone, MR without a probe or block calibration) the engine gives byte-identical images to S1 (checked on 21 frames, all 7 cases).

### Still to build
- S3: needle in MR shown on the image only when in the beam; strictness setting for the in-beam check; vibration on bone / nerve / vessel; tracking-loss warning (js/mr/trackguard.js is already copied).
- S4: headset test fixes.

Known limits: flat block matches the curved shoulder only near the window; pressing uses one average pressure for the whole image (no extra squeeze under a heel-toe end); when pressing hard the needle in the image bends a little at 2.5 cm depth (it follows the squeezed tissue); tracking error of a few mm; no bone stop feel (vibration instead, S3); holes in foam (shift / replace top layer). In MR, if the controllers are put down, the Quest may show hands as pointers; they are not tracked as hands in MR (S3 tracking guard).
