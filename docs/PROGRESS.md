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

## Next
- Owner runs the headset test list and reports problems.
- Then S2: probe face calibration (matchbox), lift-off, pressure, gel; "I stand at the patient's back / side / front" setting.
