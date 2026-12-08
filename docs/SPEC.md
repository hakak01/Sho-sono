# Spec

## What exists (moved from the claude.ai page, Dec 2026)
- One file: index.html (three.js from cdn.jsdelivr.net, anatomy embedded).
- Ultrasound-guided shoulder injections and nerve blocks: SSNB, axillary nerve, interscalene, plus shoulder injections (glenohumeral joint, SASD bursa, biceps sheath, AC joint).
- Phone/computer: sliders for probe and needle.
- Quest 3: Enter VR and Passthrough buttons. Left controller = probe (face 6 cm in front, or just below the handle with "probe by its handle"); right controller = needle (9 cm forward, or out of the handle bottom with "needle like a pen"). Right trigger = inject, A/B = finish/new attempt, X = move the shoulder so the window sits under the probe, Y = view (patient / see inside / inside + image), left stick = depth, gain, next target. Hand tracking also supported.

## Planned: mixed reality (MR) mode — NOT STARTED
Physical setup:
- Thermocol block (~30 x 20 x 10 cm) on a board taped to a table, 1-2 cm soft foam on top, covered with cling film; sides taped.
- 3 round stickers at corners (1 = head end, near; 2 = head end, far; 3 = foot end, near) and a cross with a 5 cm line in the middle (probe calibration).
- Probe: a matchbox taped on its narrow side to the bottom (tail end) of one controller's handle.
- Needle: a rod (~12 cm past the controller) on the other controller.
- Calibration dent (same as the knee app).

Features:
1. Enter MR button; patient view hidden / ghost / solid; ultrasound screen floats beyond the block, movable.
2. Settings: probe hand left/right; I stand at the patient's back / side / front.
3. Needle rod calibration: import read-only from the knee app's localStorage ('knee-mr-settings-v1') or redo with the dent.
4. Block calibration: touch the 3 stickers with the needle tip; saved with a Quest persistent anchor; error check in mm.
5. Probe face calibration: matchbox on the cross along the line, trigger; repeat turned 180 degrees; show error in mm and degrees.
6. Patient placement: the chosen case's scanning window at the block centre, skin level with the foam top; "shift 2 cm" buttons for fresh foam.
7. Probe: lift-off loses the image; pressing into the foam compresses veins; small gaps drawn as gel.
8. Needle: straight (matches the rod); shown on the image only when in the beam; strictness setting for the in-beam check; vibration on bone / nerve / vessel; trigger injects; scoring as now.
9. Warning when a controller loses tracking.
10. Phone and VR modes unchanged.

Reuse (copy, keep their tests): from https://github.com/hakak01/Kn33-arthos js/calibmath.js, js/regmath.js, js/oneeuro.js, js/xr.js (immersive-ar start), js/calibration.js, js/boxmode.js + js/registration.js (persistent anchors), js/trackguard.js, js/hands.js. Pure maths with Node tests.

Build order: S1 MR base + needle + block calibration + placement; S2 probe calibration + contact + pressure; S3 needle in MR + vibration + tracking guard; S4 headset test fixes.

Open decisions (owner to answer before S1):
- Which hand holds the probe (suggested: left, rod removed; right with scope rod = needle).
- Block flat (suggested for v1) or carved to a shoulder shape.

Known limits: flat block matches the curved shoulder only near the window; tracking error of a few mm; no bone stop feel (vibration instead); holes in foam (shift / replace top layer).
