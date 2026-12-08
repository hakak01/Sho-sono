# Progress

## 2026-12-08 (S1 of the MR plan)
- Fixed the Pages link (repo is Sho-sono, capital S): https://hakak01.github.io/Sho-sono/
- Recorded the owner's decisions in SPEC.md: probe = LEFT controller (matchbox from S2), needle = RIGHT controller with the knee rod, flat block.
- Copied from Kn33-arthos into js/mr/ (unchanged): calibmath.js, regmath.js, oneeuro.js, trackguard.js; tests calibmath + regmath into tests/.
- One copy of three.js: importmap "three" → three@0.160.0; index.html now imports 'three'. PoseFilter works with 0.160.
- New: js/mr/blockmath.js and rodmath.js (pure maths, Node tests), mrsettings.js, rodcal.js, blockcal.js, mrpanel.js, mr.js.
- Enter MR (replaces Passthrough): MR panel with EXIT MR, patient look hidden / ghost / solid, monitor beyond the block, screens can be carried with the grip button, probe hand setting.
- Needle rod: import from the knee app (read only), own 2-step calibration, tip check, needle length 50 / 80 / 90 mm, smoothed rod needle in MR.
- Block calibration: 3 stickers, warnings, Quest persistent anchor, sticker 1 check.
- Patient on the block: window on the block-top centre, full 3D rotation, turn 90°, shift 2 cm buttons, re-placed on case change, X puts it back.
- Checks done here: 25 Node tests pass (2 test files copied from the knee app + 23 new tests). Headless Chromium, phone size: page loads, no console errors, three.js fetched once, sliders still work (the sandbox blocks cdn.jsdelivr.net, so the test served the identical three@0.160.0 file from npm in its place). With Meta's WebXR emulator (IWER, Quest 3): VR enters and exits with no errors; in MR the panel buttons, block calibration, Quest anchor save and restore, needle on the block centre, look / turn / shift, X, Y, tip check, 2-step rod calibration and EXIT MR all worked with no console errors. Not yet tried on the real headset.

## Headset test list (S1)
1. Open https://hakak01.github.io/Sho-sono/ in the Quest browser. Open "Mixed reality (MR) setup", press "Import rod from knee app". It should show your rod's tip error and date.
2. Press Enter MR. You should see your room, the shoulder in front of you, the screen, and the MR panel to the left of the screen.
3. Put the rod tip in the dent. Rod tab → Tip check → right trigger → rock in a small circle for 3 s. Aim: 3 mm or less. If more, press Calibrate rod and follow the 2 steps.
4. Look at the rod: the small green dot and the virtual needle tip should sit on the real rod tip. Try Needle 50 / 80 / 90 mm.
5. Block tab → Calibrate block. Touch sticker 1, hold still, right trigger, wait for the buzz. Then 2, then 3. Note any warnings.
6. The shoulder should now sit on the block with the window on the centre of the top, the screen just beyond the far edge. Block tab → Check: touch sticker 1 (aim 3 mm or less).
7. Patient tab: try Hidden / Ghost / Solid, Turn patient 90°, the four Shift buttons and Reset shift. Press X: the patient goes back on the block. Press Y: the look changes.
8. Change the case (touch button "Next case", or press the left stick). The new window should land on the block centre.
9. Push the real rod into the foam at the centre: on the screen the needle should enter the skin there. Right trigger injects as before.
10. EXIT MR. Enter MR again: the block should come back by itself (Block tab says "Quest anchor: found"). Then check Enter VR still works as before.

## 2026-12-08 (S2 of the MR plan)
- Section 0 (problems from the S1 headset test) was left empty in the request: treated as "none". The "I stand at the patient's back / side / front" setting is dropped (SPEC.md).
- New files: js/mr/config.js (all S2 constants, tunable ones marked), probecalmath.js and pressmath.js (pure maths), probecal.js (wizard); tests probecalmath, pressmath and pressengine (loads the engine from index.html).
- Probe face calibration: new Probe tab in the MR panel. Step A (marker to the head) + step B (turned 180°), average of the two, A/B difference in mm and degrees (good ≤ 3 mm and 3°, red above 5). B not turned is refused. Probe check: centre error (mm) and angle error (degrees). Saved per controller in 'sono-mr-v1'.
- In MR the calibrated matchbox face is the probe (own One Euro filter). Marker dot = LEFT of the screen. Without a calibration the old handle pose stays.
- Real contact: each image column has contact when the real face there is ≤ 2 mm above the foam. Lifting loses the image; heel-toe loses one side. The image starts at the virtual skin (gel up to 2 cm).
- Pressure (0–12 mm below the foam top): bar on the monitor (light / firm); the top 2.5 cm of tissue is squeezed (s(t) mapping inside render, also for the needle, speckle and labels); veins flatten along the beam and close (4 mm when superficial, more when deeper); arteries stay round and keep pulsing; a closed vein is still a vein for the needle. Coach hint "Ease the pressure: you are hiding the veins."
- Checks done here: 48 Node tests pass (23 new for S2, incl. the engine test). Without MR the engine gives byte-identical images to S1 (21 frames, all 7 cases). Headless Chromium phone size: loads, image drawn, no console errors, three.js fetched once. With Meta's WebXR emulator (IWER 2.9.2, Quest 3): VR enters and exits with no errors; in MR: Probe tab, step A, step B refused when not turned, step B turned, save (A/B 0.0 mm, 0.0° in the emulator), probe check (2.0 mm for a box placed 2 mm off), contact → image, 5 mm up → no image, heel-toe 12° → right fifth of the image black, pressing 10 mm on the interscalene case → pressure bar "10 mm · firm" and the vein hint; no console errors. Not yet tried on the real headset.

## Headset test list (S2)
1. Open https://hakak01.github.io/Sho-sono/ in the Quest browser, Enter MR. The block should come back by itself (Block tab: "Quest anchor: found"). If not, calibrate the block first (S1 list, step 5).
2. MR panel → Probe tab → "Calibrate probe". Step A: rest the matchbox flat on the cross, long side on the line, pen dot towards the head end (sticker 1). Don't press, let go with the other hand, pull the LEFT trigger, keep still until it buzzes.
3. Step B: turn it 180° (dot towards the foot end), same place, LEFT trigger. Note the A/B numbers (aim: 3 mm and 3° or less). Press A to save. If it says LARGE, press the trigger and do A and B again.
4. Probe check: rest it on the cross, dot to the head, LEFT trigger. Note the centre error and angle error (aim 3 mm and 3° or less).
5. Look at the screen while the matchbox rests on the foam: you should see an image. The orange dot (top left of the screen) should be the end with your pen dot.
6. Lift the probe slowly: about 2 mm up the image should go black ("Bring the probe to the skin").
7. Rock the probe heel-toe (lift one end): that side of the image should go black while the other side stays.
8. Change the case ("Next case" button or press the left stick) until the screen says INTERSCALENE. Press gently, then firmly into the foam. Watch the pressure bar (light / firm). The internal jugular vein should flatten and close; the carotid should stay round and pulse. With firm pressure the hint says "Ease the pressure: you are hiding the veins."
9. Slide and turn the probe on the foam: does the image move the way your hand moves? Note any lag or jitter.
10. Push the rod in under the probe as in S1 (needle in the image, right trigger injects). EXIT MR, then check Enter VR still works as before. Note anything that felt wrong (tunable numbers are in js/mr/config.js).

## Next
- Owner runs the S2 headset test list and reports problems (write them in section 0 of the next request).
- Then S3: needle in MR shown on the image only when in the beam; strictness setting for the in-beam check; vibration on bone / nerve / vessel; tracking-loss warning (js/mr/trackguard.js is already copied).
