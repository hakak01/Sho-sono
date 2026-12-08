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
- Beam thickness (S3) uses the owner's numbers literally as the half-thickness of the image slice: Easy ±4 mm, Normal ±2.5 mm (default), Strict ±1.5 mm. Training levels, not claims about real probes. Before S3 the engine really drew the needle only within about ±0.9 mm of the beam centre (the ±2.5 mm was only a quick first check in the code) and "tip in view" used ±0.9 mm, so Normal is now easier than before; Strict is the closest to the old feel. One number each in js/mr/config.js BEAM.levels.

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

### S3 (done, Dec 2026): the needle in MR
Files: js/mr/needlemath.js (slice, plane bar, bone stop, redirections, advancing time) and puncturemath.js (foam holes), both pure maths with Node tests (tests/needlemath, puncturemath, sliceengine); config.js has the S3 constants (BEAM, HAPTIC, BONE, TRACK, PUNCT, ATTEMPT; TUNABLE ones marked); mr.js uses trackguard.js (copied unchanged in S1). index.html: engine render() + tipInPlane (slice), finishNeedle (bone stop), trackNeedle / injectStep (named vibrations), drawScreen (plane bar), Screen tab (beam buttons), and MR hooks in xrUpdate, drawMonitor, finishAttempt.

Beam thickness and partial visibility (ALL modes):
- Setting "Beam thickness: Easy ±4 / Normal ±2.5 / Strict ±1.5 mm" (half-thickness of the slice). Saved in localStorage 'sono.beam' (all modes, not the MR key). Phone / computer: Screen & view tab. MR: Probe tab (row 2). VR uses the saved value.
- Only the part of the shaft inside the slice shows (the engine's sliceOf: the h-range where |e(h)| ≤ half). A shaft crossing the plane shows as a short bright segment that ends before the tip (the "tip not seen" trap); an out-of-plane needle shows as a dot or short line where it crosses. Brightness: full in the middle 60 % of the slice, 0.4 at its edge (sliceFade). The engine keeps its own copy of sliceOf / sliceFade; tests/sliceengine.test.mjs checks they agree with needlemath.js and checks real images (in-plane needle seen to the tip; crossing needle stops early; 2 mm parallel offset seen in Easy and Normal, not Strict).
- "Tip in view" (chip, hints, scoring) = the tip inside the same slice (tipInPlane with the beam half-thickness).
- Coach plane bar under the image (coach on): a small gauge (band = the slice, dot = the tip, ±8 mm) and text, e.g. "IN BEAM · tip 1.2 mm right of beam · angle 4°". Left / right = as you look along the needle with the skin down (needle running along the probe); "short of beam / past beam" when the needle runs across the probe (out-of-plane). Angle = needle to the beam plane. Phone and VR: shown when coach is on. MR: also needs "Plane bar ON" on the Probe tab (saved in 'sono-mr-v1' planeBar, default OFF).

Bone stop (all XR, message MR only):
- The virtual needle stops just short of the bone on the rod's line (as before S3); the shaft keeps the rod's angle. New: once on bone it stays on bone until the rod tip is 1 mm short of it (BONE.releaseMM; no flicker from hand tremor) — XR only, the phone sliders are unchanged.
- MR monitor, red, over the image: "Rod is X mm past bone, pull back" from 1 mm past the bone surface (BONE.msgMM); clears when the rod comes back. Inject stays blocked on bone ("Withdraw 1–2 mm").
- Pleura / lung: the needle is not stopped. Crossing it shows a held warning "The needle went through the pleura: risk of pneumothorax. Withdraw now." (all modes), a red MR monitor banner while the tip is in the lung, and it counts as a complication (att.pleura: not a success, line in the result card).

Vibrations (needle controller only, one system: haptic('needle') via buzz(name), values in config.js HAPTIC; VR gets the same patterns):
- Skin entry: one light tick (0.25, 15 ms). Fascia / tendon / ligament / capsule / sheath / labrum, or a muscle entered from fat or from another muscle: one medium pop (0.55, 30 ms; at most every 0.25 s). Nerve or root: sharp strong short pulse (1.0, 35 ms) + held warning "Paraesthesia: the needle touched the …. Pull back 1–2 mm." Vessel: two quick pulses (0.7, 30 ms, 70 ms apart). Bone: one strong pulse (1.0, 80 ms), then in MR a gentle buzz (0.12, 60 ms every 50 ms) while the rod is ≥ 1 mm past the bone. Pleura / spinal canal / deep near the foramen / injecting into a vessel: 0.8, 60 ms. Coach on, tip enters the target: 0.3, 20 ms.
- The probe controller never vibrates except during its calibration.
- Held warnings stay 2.5 s before the usual hints come back.

Tracking guard (MR, both instruments; js/mr/trackguard.js, GUARD values from the knee app: recover 0.4 s, jump > 25 mm in one frame AND > 3 m/s, frozen position 0.3 s while turning > 3°):
- Lost (controller not seen, position only guessed after real tracking, jump, frozen position): that instrument stays where it was (needle: also its image, entry, contact; probe: also its image, contact and pressure) and turns grey (TRACK.grey). Monitor banner (amber): "Needle / Probe / Probe and needle tracking lost — keep the controller(s) in view" with the reason. While the needle is lost, inject is blocked.
- It moves again after the tracking has been good for 0.4 s (straight to the hand, no smoothing from the frozen pose).
- Each loss during an attempt is counted (result card).
- Note: the emulator runs at about 10–18 frames per second, so a 10 cm step there is slower than 3 m/s and not a "jump"; on the Quest (72 Hz) it is. The emulator test used a 40 cm jump and disconnecting the controller.

Foam punctures map (MR):
- A hole is recorded when the rod tip goes more than 3 mm below the foam top over the block top (PUNCT.depthMM); the next one only after the tip came back above +1 mm. The point saved is where the rod LINE crosses the foam top (block frame, mm: a = from sticker 1 towards sticker 3, c = towards sticker 2), not the virtual skin. Holes within 2 mm of a saved one are the same hole; at most 400 (oldest dropped). Not while calibrating or while the needle is frozen.
- Saved in 'sono-mr-v1' punctures (plus showHoles). Block tab: "Holes: SHOWN / HIDDEN" (4 mm orange dots on the block top, drawn over everything), "Clear dots (N)" — press twice within 3 s. The block text gives the count; the 2D page status too.

Result card (MR only; the old scoring and lines are unchanged):
- Second row of boxes: tip visible while advancing (TIME-based: smoothed speed into the tissue > 1 mm/s, only while the tip is under the probe), redirections (pull back > 5 mm, then advance again > 1 mm; reset when the needle leaves the skin), max probe pressure (mm, from S2), tracking losses. Notes: tracking lost N times; firm pressure. The monitor shows one MR line under "On target / Not yet on target"; the result lines on the monitor stop before the button help.

### Still to build
- S4: headset test fixes (S2 and S3 lists).

Known limits: flat block matches the curved shoulder only near the window; pressing uses one average pressure for the whole image (no extra squeeze under a heel-toe end); when pressing hard the needle in the image bends a little at 2.5 cm depth (it follows the squeezed tissue); tracking error of a few mm; no real bone stop for the rod (red message + buzz instead); holes in foam (S3 map, shift / replace top layer). In MR, if the controllers are put down, the Quest may show hands as pointers; they are not tracked as hands in MR (the tracking guard freezes the instruments). The bar's left / right assumes you look along the needle from the hub.
