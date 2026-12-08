// Mixed reality (MR) mode. S1: MR base, needle rod calibration, block calibration, patient placement on the block.
// S2: probe face (matchbox) calibration, real contact / lift-off and pressure (js/mr/probecal.js, probecalmath.js, pressmath.js, config.js).
// S3: tracking guard (trackguard.js: frozen, grey instruments + monitor warning), foam punctures map (puncturemath.js),
//     monitor warnings (bone stop, pleura), beam thickness + plane bar buttons, MR numbers for the result card (needlemath.js).
// index.html calls createMR(ctx) once and then only small hooks (see "MR hook" comments there).
// Room = MR 'local-floor' (metres). Patient engine frame = cm, x = lateral, y = superior, z = anterior (right shoulder);
// ctx.MX turns an engine vector into the right-handed scene axes the patient group uses (patient scale = (-0.01, 0.01, 0.01)).
import * as THREE from 'three';
import { PoseFilter } from './oneeuro.js';
import { mrs, load, save, needleHand } from './mrsettings.js';
import { KNEE_KEY, kneeRodFromText, needleFromRod, NEEDLE_CM, rodReachM, gradeTip, gradeAxis, quatToR } from './rodmath.js';
import { RodCal, COLORS } from './rodcal.js';
import { BlockCal } from './blockcal.js';
import { placeOnBlock, monitorSpot } from './blockmath.js';
import { CanvasPanel, layoutRows } from './mrpanel.js';
import { ProbeCal } from './probecal.js';
import { faceInRoom } from './probecalmath.js';
import { realContact, engineOpt } from './pressmath.js';
import { PRESS, BEAM, BONE, TRACK, PUNCT, ATTEMPT } from './config.js';
import { TrackGuard, reasonText } from './trackguard.js';
import { FoamEntry, heightMM, toBlock, onTop, topCrossing, addPuncture, fromBlock } from './puncturemath.js';
import { PullCounter, AdvanceMeter } from './needlemath.js';

const FILTER = { minCutoffHz: 1.5, beta: 20 };   // One Euro settings of the knee app
const LOOKS = ['hidden', 'ghost', 'solid'];
const LOOK_LABEL = { hidden: 'Hidden', ghost: 'Ghost', solid: 'Solid\nhides your hands and rod' };
const GHOST_SKIN = 0.25;
const SHIFT_CM = 2;

/**
 * ctx = { scene, patient, monitor, touchPanel: { mesh, press(uv) }, C: () => case, MX, setView(k), exit(),
 *         look: { skinMat, skin: skin mesh, hide: [objects hidden in the HIDDEN look] }, fonts: { disp, mono }, setupEl (2D page container),
 *         instruments: { needle: [meshes], probe: [meshes] } (greyed while frozen), beam: { get(), set(level) }, coach: () => bool }
 */
export function createMR(ctx) {
  load();
  const ui = { tab: 'rod' };
  let session = null, lastVp = null, needle = null, lastPlace = null, grab = null;
  let probe = null, real = null;   // calibrated probe face (smoothed) and its real contact with the block top
  const filter = new PoseFilter();
  const probeFilter = new PoseFilter();   // the probe's own One Euro filter (separate from the needle's)
  const tmpP = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3();
  // S3 tracking guard: one per instrument. Lost / jumped / frozen controller = that instrument stays where it was, grey.
  const guard = { needle: new TrackGuard(), probe: new TrackGuard() };
  let needleLost = false, probeLost = false, lostNew = 0;   // lostNew = losses since the last attemptStep
  let foam = new FoamEntry(), clearArm = 0;                 // foam punctures; "Clear dots" needs a second press within 3 s
  let st = null, stAtt = null;                              // MR numbers of the current attempt (result card)
  const M = new THREE.Matrix4(), Minv = new THREE.Matrix4(), Mp = new THREE.Matrix4();

  const rod = () => mrs.rods[needleHand()];
  const rodOK = () => rod().hasTip;
  const lenCm = () => NEEDLE_CM[mrs.needleMM] || 8.9;
  const probeCalOf = () => mrs.probes[mrs.probeHand];
  const srcs = { left: null, right: null };
  const pulse = (hand, intensity, ms) => {
    const s = srcs[hand], gp = s && s.gamepad;
    try { const h = gp && gp.hapticActuators && gp.hapticActuators[0]; if (h && h.pulse) h.pulse(intensity, ms); } catch (e) { /* no vibration */ }
  };

  const rodCal = new RodCal({ rod, hand: () => needleHand().toUpperCase(), haptic: (i, ms) => pulse(needleHand(), i, ms),
    saved: () => { save(); filter.reset(); refresh2D(); } });
  const blockCal = new BlockCal({ saved: () => mrs.block, rodOK, hand: () => needleHand().toUpperCase(), haptic: (i, ms) => pulse(needleHand(), i, ms),
    changed: (what, withMonitor) => { if (what === 'saved') { save(); refresh2D(); } else if (what === 'moved') { placeNow(!!withMonitor); drawOutline(); } } });
  const probeCal = new ProbeCal({ cal: probeCalOf, frame: () => blockCal.frame, hand: () => mrs.probeHand.toUpperCase(),
    haptic: (i, ms) => pulse(mrs.probeHand, i, ms), saved: () => { save(); probeFilter.reset(); refresh2D(); } });
  const wizard = () => (rodCal.active() ? rodCal : blockCal.active() ? blockCal : probeCal.active() ? probeCal : null);

  // ---------- things drawn in the room ----------
  const panel = new CanvasPanel(1024, 800, 0.56, ctx.fonts);
  panel.mesh.visible = false; ctx.scene.add(panel.mesh);
  const tipMarker = new THREE.Mesh(new THREE.SphereGeometry(0.003, 16, 10), new THREE.MeshBasicMaterial({ color: 0x3fe07a, depthTest: false, transparent: true }));
  tipMarker.renderOrder = 6; tipMarker.visible = false; ctx.scene.add(tipMarker);
  const outline = new THREE.Group(); outline.visible = false; ctx.scene.add(outline);
  const outlineLine = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x62d0da, transparent: true, opacity: 0.6 }));
  outline.add(outlineLine);
  const dots = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.RingGeometry(0.004, 0.006, 24), new THREE.MeshBasicMaterial({ color: 0xffc04d, side: THREE.DoubleSide })); outline.add(m); return m; });
  function drawOutline() {
    const f = blockCal.frame;
    outline.visible = !!(f && session);
    if (!f) return;
    const v = p => new THREE.Vector3(...p).addScaledVector(new THREE.Vector3(...f.up), 0.001);
    const p4 = f.p2.map((x, i) => x + f.p3[i] - f.p1[i]);
    outlineLine.geometry.setFromPoints([v(f.p1), v(f.p2), v(p4), v(f.p3)]);
    [f.p1, f.p2, f.p3].forEach((p, i) => { dots[i].position.copy(v(p)); dots[i].lookAt(dots[i].position.clone().add(new THREE.Vector3(...f.up))); });
    drawHoles();
  }
  // S3 foam holes: small dots on the block top where the rod went into the foam (Block tab: show / hide, clear)
  const holes = new THREE.InstancedMesh(new THREE.CircleGeometry(PUNCT.dotMM / 2000, 16),
    new THREE.MeshBasicMaterial({ color: 0xff7a5c, depthTest: false, transparent: true, opacity: 0.9, side: THREE.DoubleSide }), PUNCT.max);
  holes.renderOrder = 6; holes.frustumCulled = false; holes.visible = false; holes.count = 0; ctx.scene.add(holes);
  function drawHoles() {
    const f = blockCal.frame, list = mrs.punctures;
    holes.visible = !!(f && session && mrs.showHoles && list.length);
    if (!holes.visible) return;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...f.up)), one = new THREE.Vector3(1, 1, 1), m = new THREE.Matrix4();
    list.forEach((ac, i) => holes.setMatrixAt(i, m.compose(new THREE.Vector3(...fromBlock(f, ac, 0.0015)), q, one)));
    holes.count = list.length; holes.instanceMatrix.needsUpdate = true;
  }
  // S3: instruments turn grey while their controller's tracking is lost
  const greyed = new Map();
  function grey(list, on) {
    for (const obj of list || []) obj.traverse(o => {
      const mat = o.material;
      if (!mat || !mat.color) return;
      if (on && !greyed.has(mat)) { greyed.set(mat, mat.color.getHex()); mat.color.setHex(TRACK.grey); }
      else if (!on && greyed.has(mat)) { mat.color.setHex(greyed.get(mat)); greyed.delete(mat); }
    });
  }
  function greyAll() {
    const I = ctx.instruments || {};
    grey(I.needle, !!session && needleLost); grey(I.probe, !!session && probeLost);
    tipMarker.material.color.setHex(session && needleLost ? TRACK.grey : 0x3fe07a);
  }
  const rayGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
  const lasers = {};
  for (const h of ['left', 'right']) {
    const line = new THREE.Line(rayGeo, new THREE.LineBasicMaterial({ color: 0x8fe3ff, transparent: true, opacity: 0.85 }));
    line.matrixAutoUpdate = false; line.visible = false; ctx.scene.add(line);
    lasers[h] = { line, prev: [], hit: null };
  }
  const raycaster = new THREE.Raycaster();

  // ---------- patient on the block ----------
  function bodyOf(c) {
    return { normal: ctx.MX(c.b0.map(x => -x)), head: ctx.MX([0, 1, 0]), fallback: ctx.MX([-1, 0, 0]),
      contact: ctx.MX(c.contact).map(x => x * 0.01) };
  }
  function placeNow(withMonitor) {
    const f = blockCal.frame;
    if (!f || !session) return false;
    const c = ctx.C();
    const T = placeOnBlock(f, bodyOf(c), mrs.patient.turns[c.id] || 0, mrs.patient.shiftCm);
    lastPlace = T;
    const R = T.R;
    Mp.set(R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, 0, 0, 0, 1);
    ctx.patient.quaternion.setFromRotationMatrix(Mp);
    ctx.patient.position.set(T.t[0], T.t[1], T.t[2]);
    ctx.patient.updateMatrixWorld();
    if (withMonitor) placeMonitor(f);
    return true;
  }
  function placeMonitor(f) {
    if (!lastVp) return;
    const p = lastVp.transform.position, head = new THREE.Vector3(p.x, p.y, p.z);
    ctx.monitor.position.fromArray(monitorSpot(f, head.y));
    ctx.monitor.lookAt(head);
    const fwd = ctx.monitor.position.clone().sub(head); fwd.y = 0; fwd.normalize();
    ctx.touchPanel.mesh.position.copy(ctx.monitor.position).add(new THREE.Vector3(0, -0.27, 0)).addScaledVector(fwd, -0.06);
    ctx.touchPanel.mesh.lookAt(head);
    layoutPanels();
  }
  /** The MR panel sits to your left of the monitor, facing you. */
  function layoutPanels() {
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(ctx.monitor.quaternion); right.y = 0; right.normalize();
    panel.mesh.position.copy(ctx.monitor.position).addScaledVector(right, -0.64);
    if (lastVp) { const p = lastVp.transform.position; panel.mesh.lookAt(p.x, p.y, p.z); } else panel.mesh.quaternion.copy(ctx.monitor.quaternion);
  }

  // ---------- look ----------
  function setLook(look) { mrs.look = look; save(); ctx.setView(look === 'solid' ? 'patient' : 'image'); refresh2D(); }
  function nextLook() { setLook(LOOKS[(LOOKS.indexOf(mrs.look) + 1) % LOOKS.length]); }
  /** End of updateMeshes() in MR: GHOST = skin 25% + deep structures; HIDDEN = no anatomy (needle, probe and image stay). */
  function applyLook() {
    ctx.look.skin.visible = mrs.look !== 'hidden';   // the rest of updateMeshes() never sets the skin's visibility
    if (mrs.look === 'ghost') ctx.look.skinMat.opacity = GHOST_SKIN;
    else if (mrs.look === 'hidden') for (const m of ctx.look.hide) m.visible = false;
    greyAll();
  }

  // ---------- needle rod ----------
  function importKnee() {
    let text = null;
    try { text = localStorage.getItem(KNEE_KEY); } catch (e) { text = null; }   // READ ONLY
    const r = kneeRodFromText(text, needleHand());
    if (!r.ok) { rodCal.msg = r.reason; rodCal.msgColor = COLORS.bad; refresh2D(); return r; }
    Object.assign(rod(), r.rod); save(); filter.reset();
    const g = gradeTip(r.rod.tipRmsMM);
    rodCal.msg = `Imported from the knee app (${r.key === 'calib' ? 'scope rod' : 'probe rod'}${r.swap ? ', hands swapped there' : ''}): tip ${r.rod.tipRmsMM.toFixed(2)} mm RMS (${g.toUpperCase()})` +
      (r.rod.hasAxis ? ` · direction ${r.rod.axisErrDeg.toFixed(2)}°` : ' · no rod direction there: calibrate here for the best match') + `${r.rod.date ? ' · ' + r.rod.date : ''}. Do a tip check.`;
    rodCal.msgColor = r.rod.hasAxis && g !== 'fail' ? COLORS.good : COLORS.ok;
    refresh2D();
    return r;
  }
  function rodLines() {
    const r = rod(), NH = needleHand().toUpperCase(), out = [{ text: `Needle rod on the ${NH} controller (probe: ${mrs.probeHand.toUpperCase()}).`, bold: true, color: COLORS.text }];
    if (r.hasTip) {
      const gt = gradeTip(r.tipRmsMM), ga = r.hasAxis ? gradeAxis(r.axisErrDeg) : 'ok';
      const worst = [gt, ga].includes('fail') ? 'fail' : [gt, ga].includes('ok') ? 'ok' : 'pass';
      out.push({ text: `Tip ${r.tipRmsMM.toFixed(2)} mm RMS (${gt.toUpperCase()}) · direction ${r.hasAxis ? r.axisErrDeg.toFixed(2) + '° (' + ga.toUpperCase() + ')' : 'not calibrated (grip → tip line)'}`,
        color: { pass: COLORS.good, ok: COLORS.ok, fail: COLORS.bad }[worst] });
      out.push({ text: `From: ${r.source || '—'}${r.date ? ' · ' + r.date : ''}`, color: '#9fb4ba' });
      const reach = rodReachM(r);
      if (reach < lenCm() / 100) out.push({ text: `The rod reaches only about ${(reach * 1000).toFixed(0)} mm past the controller: less than the ${mrs.needleMM} mm needle. The virtual hub sits inside the controller.`, color: COLORS.bad });
    } else out.push({ text: 'Not calibrated: the needle comes out of the controller front, as in VR. Import or calibrate.', color: COLORS.ok });
    out.push({ text: `Needle length ${mrs.needleMM} mm. The rod tip is the needle tip.`, color: '#9fb4ba' });
    if (rodCal.msg) out.push({ text: rodCal.msg, color: rodCal.msgColor });
    return out;
  }

  // ---------- probe face ----------
  function probeLines() {
    const pc = probeCalOf(), PH = mrs.probeHand.toUpperCase();
    const out = [{ text: `Probe = the matchbox on the ${PH} controller. The marker dot = the LEFT side of the screen.`, bold: true, color: COLORS.text }];
    if (pc.has) {
      const col = { good: COLORS.good, ok: COLORS.ok, warn: COLORS.bad }[pc.grade] || COLORS.ok;
      out.push({ text: `Calibrated ${pc.date} · A/B difference ${pc.dCentreMM.toFixed(1)} mm, ${pc.dBeamDeg.toFixed(1)}° (${(pc.grade || '').toUpperCase()})`, color: col });
    } else out.push({ text: 'Not calibrated: the probe is the controller handle, as before (no real contact or pressure).', color: COLORS.ok });
    if (!blockCal.frame) out.push({ text: 'Calibrate the block first (Block tab): the probe is calibrated on the cross in the middle of the block top.', color: COLORS.ok });
    else if (pc.has && real) out.push(real.any ? { text: `On the foam: pressure ${real.pressMM.toFixed(0)} mm${real.f0 > 0.02 || real.f1 < 0.98 ? ' · one end lifted' : ''}.`, color: COLORS.good }
      : { text: real.over ? `Lifted: the face is ${Math.max(0, Math.min(real.hL, real.hR)).toFixed(0)} mm above the foam (contact ≤ ${PRESS.contactMM} mm).` : 'The probe is not over the block top.', color: '#9fb4ba' });
    const bk = ctx.beam ? ctx.beam.get() : BEAM.def;
    out.push({ text: `Beam thickness ${bk.toUpperCase()} (±${(BEAM.levels[bk] * 10).toFixed(1)} mm): only the part of the needle inside this slice shows. Plane bar ${mrs.planeBar ? 'ON' : 'OFF'}${ctx.coach && !ctx.coach() ? ' (needs Coach, which is off on the page)' : ''}.`, color: '#9fb4ba' });
    if (probeCal.msg) out.push({ text: probeCal.msg, color: probeCal.msgColor });
    return out;
  }

  // ---------- the in-headset panel ----------
  function view() {
    const W = 1024, H = 800, w = wizard();
    const buttons = [{ id: 'exit', label: 'EXIT MR', x: 800, y: 12, w: 204, h: 64, tone: 'danger' }];
    [['rod', 'Needle rod'], ['block', 'Block'], ['probe', 'Probe'], ['patient', 'Patient']].forEach(([id, l], i) =>
      buttons.push({ id: 'tab-' + id, label: l, x: 24 + i * 244, y: 96, w: 232, h: 62, on: ui.tab === id && !w, off: !!w }));
    let title = 'MR setup', lines = [], rows = [];
    if (w) {
      const v = w.view();
      title = v.title;
      lines = [...v.text.map(t => ({ text: t })), { text: v.live, color: v.liveColor || COLORS.info }, { text: v.result, color: v.resultColor, bold: true }];
      rows = [[{ id: 'w-trig', label: v.trig || 'Recording…', off: !v.trig, tone: 'go' }, { id: 'w-next', label: v.a || 'Next (A)', off: !v.a }, { id: 'w-cancel', label: 'Cancel (B)' }]];
    } else if (ui.tab === 'rod') {
      lines = rodLines();
      rows = [[{ id: 'import', label: 'Import from\nknee app' }, { id: 'calrod', label: 'Calibrate rod' }, { id: 'tipcheck', label: 'Tip check' }],
        [50, 80, 90].map(mm => ({ id: 'n' + mm, label: `Needle ${mm} mm`, on: mrs.needleMM === mm }))];
    } else if (ui.tab === 'block') {
      const c = mrs.block;
      lines = [{ text: 'Stickers: 1 = head end, near · 2 = head end, far · 3 = foot end, near.', color: COLORS.text, bold: true }];
      if (c.has && blockCal.frame) {
        lines.push({ text: `Saved ${c.date} · ${blockCal.sizeText()}`, color: COLORS.good });
        lines.push({ text: blockCal.anchorText(), color: blockCal.anchorState === 'found' || blockCal.anchorState === 'new' ? '#9fb4ba' : COLORS.ok });
        for (const t of blockCal.frame.warnings) lines.push({ text: 'Warning: ' + t, color: COLORS.ok });
      } else lines.push({ text: 'Not calibrated yet: the patient floats in front of you. Calibrate the needle rod first, then touch the 3 stickers.', color: COLORS.ok });
      const nh = mrs.punctures.length;
      if (blockCal.frame) lines.push({ text: `Foam holes recorded: ${nh}${mrs.showHoles ? ' (dots on the block top)' : ''}. Use the Shift buttons (Patient tab) to work on fresh foam.`, color: '#9fb4ba' });
      if (blockCal.msg) lines.push({ text: blockCal.msg, color: blockCal.msgColor });
      rows = [[{ id: 'calblock', label: 'Calibrate block' }, { id: 'checkblock', label: 'Check: touch\nsticker 1', off: !blockCal.frame }, { id: 'place', label: 'Place patient\non block', off: !blockCal.frame }],
        [{ id: 'holes', label: `Holes: ${mrs.showHoles ? 'SHOWN' : 'HIDDEN'}`, on: mrs.showHoles, off: !blockCal.frame }, { id: 'clearholes', label: clearArm ? 'Press again\nto clear' : `Clear dots (${nh})`, off: !nh, tone: clearArm ? 'danger' : '' }]];
    } else if (ui.tab === 'probe') {
      lines = probeLines();
      const bk = ctx.beam ? ctx.beam.get() : BEAM.def;
      rows = [[{ id: 'calprobe', label: 'Calibrate probe\n(steps A and B)', off: !blockCal.frame }, { id: 'probecheck', label: 'Probe check', off: !blockCal.frame || !probeCalOf().has }],
        [...BEAM.order.map(k => ({ id: 'beam-' + k, label: `Beam ${k[0].toUpperCase() + k.slice(1)}\n±${(BEAM.levels[k] * 10).toFixed(1).replace('.0', '')} mm`, on: bk === k })),
          { id: 'planebar', label: `Plane bar\n${mrs.planeBar ? 'ON' : 'OFF'}`, on: mrs.planeBar }]];
    } else {
      const c = ctx.C(), turns = mrs.patient.turns[c.id] || 0, s = mrs.patient.shiftCm;
      lines = [{ text: c.full || c.name, bold: true, color: COLORS.text }];
      if (blockCal.frame && lastPlace) {
        lines.push({ text: `Window on the block-top centre · ${lastPlace.ref === 'head' ? 'head' : 'neck (window faces up)'} towards the sticker 1–2 end · turned ${turns * 90}°`, color: '#cfdde2' });
        lines.push({ text: `Shift: ${Math.abs(s.head)} cm towards the ${s.head >= 0 ? 'head' : 'foot'}, ${Math.abs(s.far)} cm towards the ${s.far >= 0 ? 'far' : 'near'} side.`, color: s.head || s.far ? COLORS.ok : '#9fb4ba' });
      } else lines.push({ text: 'No block yet: calibrate it (Block tab) to put the patient on it.', color: COLORS.ok });
      lines.push({ text: `Look: ${mrs.look.toUpperCase()} (Y button changes it). Probe hand: ${mrs.probeHand.toUpperCase()}.`, color: '#9fb4ba' });
      rows = [[...LOOKS.map(k => ({ id: 'look-' + k, label: LOOK_LABEL[k], on: mrs.look === k })), { id: 'turn', label: 'Turn patient 90°', off: !blockCal.frame }],
        [['head', 'Head'], ['foot', 'Foot'], ['near', 'Near'], ['far', 'Far']].map(([id, l]) => ({ id: 'sh-' + id, label: `${l} ${SHIFT_CM} cm`, off: !blockCal.frame })),
        [{ id: 'sh-reset', label: 'Reset shift', off: !(s.head || s.far) }, { id: 'place', label: 'Place on block', off: !blockCal.frame }, { id: 'probehand', label: `Probe hand: ${mrs.probeHand.toUpperCase()}` }]];
    }
    const L = layoutRows(W, H, rows);
    return { title, lines: lines.filter(l => l.text), textTop: 196, buttons: [...buttons, ...L.buttons] };
  }

  function act(id) {
    const now = performance.now() / 1000, w = wizard(), c = ctx.C(), sh = mrs.patient.shiftCm;
    if (id === 'exit') { ctx.exit(); return; }
    if (id === 'w-trig' && w) w.trigger(now);
    else if (id === 'w-next' && w) w.next();
    else if (id === 'w-cancel' && w) w.cancel();
    else if (w) return;   // nothing else while a calibration step runs
    else if (id.startsWith('tab-')) ui.tab = id.slice(4);
    else if (id === 'import') importKnee();
    else if (id === 'calrod') rodCal.calibrate();
    else if (id === 'tipcheck') rodCal.check();
    else if (/^n\d+$/.test(id)) { mrs.needleMM = +id.slice(1); save(); refresh2D(); }
    else if (id === 'calblock') blockCal.calibrate();
    else if (id === 'checkblock') blockCal.check();
    else if (id === 'calprobe') probeCal.calibrate();
    else if (id === 'probecheck') probeCal.check();
    else if (id.startsWith('beam-')) { if (ctx.beam) ctx.beam.set(id.slice(5)); }
    else if (id === 'planebar') { mrs.planeBar = !mrs.planeBar; save(); }
    else if (id === 'holes') { mrs.showHoles = !mrs.showHoles; save(); drawHoles(); }
    else if (id === 'clearholes') {
      if (clearArm && now - clearArm < 3) { mrs.punctures = []; save(); drawHoles(); clearArm = 0; blockCal.msg = 'Foam hole dots cleared.'; blockCal.msgColor = COLORS.good; }
      else { clearArm = now; blockCal.msg = `Press "Press again to clear" within 3 s to delete ${mrs.punctures.length} dots (do this after you replace the top foam).`; blockCal.msgColor = COLORS.ok; }
    }
    else if (id === 'place') placeNow(false);
    else if (id.startsWith('look-')) setLook(id.slice(5));
    else if (id === 'turn') { mrs.patient.turns[c.id] = ((mrs.patient.turns[c.id] || 0) + 1) % 4; save(); placeNow(false); }
    else if (id.startsWith('sh-')) {
      const k = id.slice(3);
      if (k === 'reset') { sh.head = 0; sh.far = 0; }
      else if (k === 'head' || k === 'foot') sh.head += k === 'head' ? SHIFT_CM : -SHIFT_CM;
      else sh.far += k === 'far' ? SHIFT_CM : -SHIFT_CM;
      save(); placeNow(false);
    } else if (id === 'probehand') {
      mrs.probeHand = mrs.probeHand === 'left' ? 'right' : 'left'; save(); filter.reset(); probeFilter.reset();
      guard.needle.reset(); guard.probe.reset(); needleLost = probeLost = false; refresh2D();
    }
  }

  function pressHit(hit) {
    if (hit.obj === panel.mesh) { const id = panel.hit(hit.uv); if (id) { panel.flash(id); act(id); } }
    else if (hit.obj === ctx.touchPanel.mesh) ctx.touchPanel.press(hit.uv);
  }

  // ---------- every MR frame ----------
  function update(frame, ref, dt, vp) {
    if (vp) lastVp = vp;
    const now = performance.now() / 1000;
    blockCal.updateAnchor(frame, ref);
    srcs.left = srcs.right = null;
    for (const s of frame.session.inputSources) if ((s.handedness === 'left' || s.handedness === 'right') && s.gamepad && !s.hand) srcs[s.handedness] = s;
    const nh = needleHand();

    if (clearArm && now - clearArm >= 3) { clearArm = 0; blockCal.msg = ''; }

    // needle: calibrated rod tip and direction from the RAW grip pose (calibration, stickers) and the SMOOTHED one (drawn needle).
    // S3 tracking guard: while the controller is lost / jumped / frozen the needle stays where it was (grey, no inject)
    // until the tracking has been good again for GUARD.recoverS.
    let raw = null, rawTip = null, nq = [0, 0, 0, 1];
    const ns = srcs[nh], pose = ns && ns.gripSpace ? frame.getPose(ns.gripSpace, ref) : null;
    if (pose) {
      const p = pose.transform.position, o = pose.transform.orientation;
      raw = { R: quatToR(o.x, o.y, o.z, o.w), t: [p.x, p.y, p.z] }; nq = [o.x, o.y, o.z, o.w];
      if (rod().hasTip) rawTip = needleFromRod(raw.R, raw.t, rod(), 0).tip;
    }
    const gn = guard.needle.step({ t: now, have: !!pose, emulated: !!(pose && pose.emulatedPosition), grip: raw ? raw.t : [0, 0, 0], q: nq, tip: rawTip || (raw ? raw.t : [0, 0, 0]) });
    if (gn.change === 'lost') lostNew++;
    const nWas = needleLost;
    needleLost = gn.state !== 'ok';
    if (!needleLost) {
      if (nWas) filter.reset();   // back: go straight to the hand (no smoothing from the frozen pose)
      needle = null;
      const r = rod();
      if (pose && r.hasTip) {
        const p = pose.transform.position, o = pose.transform.orientation;
        filter.update(tmpP.set(p.x, p.y, p.z), tmpQ.set(o.x, o.y, o.z, o.w), dt, FILTER.minCutoffHz, FILTER.beta, Math.hypot(...r.tipM));
        const fq = filter.quaternion, fp = filter.position;
        const n = needleFromRod(quatToR(fq.x, fq.y, fq.z, fq.w), [fp.x, fp.y, fp.z], r, lenCm() / 100);
        needle = { hubW: new THREE.Vector3(...n.hub), dirW: new THREE.Vector3(...n.dir), tipW: new THREE.Vector3(...n.tip), lenCm: lenCm() };
      } else if (!pose) filter.reset();
    }
    tipMarker.visible = !!needle;
    if (needle) tipMarker.position.copy(needle.tipW);
    rodCal.update(now, raw);
    blockCal.update(now, rawTip);

    // S3 foam punctures map: the rod tip went into the foam top (not while frozen or calibrating)
    const bf = blockCal.frame;
    if (bf && needle && !needleLost && !wizard()) {
      const tip = needle.tipW.toArray(), d = needle.dirW.toArray();
      if (foam.step(onTop(bf, toBlock(bf, tip)) ? heightMM(bf, tip) : 1e9)) {   // beside the block counts as out of the foam
        const x = topCrossing(bf, tip, d);
        if (x && onTop(bf, x)) { const r = addPuncture(mrs.punctures, x); if (r.added) { mrs.punctures = r.list; save(); drawHoles(); } }
      }
    }

    // probe: the calibrated matchbox face from the RAW grip pose (calibration) and the SMOOTHED one (image, contact, pressure)
    let rawP = null, pq = [0, 0, 0, 1], rawFace = null;
    const pc = probeCalOf();
    const ps = srcs[mrs.probeHand], ppose = ps && ps.gripSpace ? frame.getPose(ps.gripSpace, ref) : null;
    if (ppose) {
      const p = ppose.transform.position, o = ppose.transform.orientation;
      rawP = { R: quatToR(o.x, o.y, o.z, o.w), t: [p.x, p.y, p.z] }; pq = [o.x, o.y, o.z, o.w];
      if (pc.has) rawFace = faceInRoom(rawP.R, rawP.t, pc).c;
    }
    const gpr = guard.probe.step({ t: now, have: !!ppose, emulated: !!(ppose && ppose.emulatedPosition), grip: rawP ? rawP.t : [0, 0, 0], q: pq, tip: rawFace || (rawP ? rawP.t : [0, 0, 0]) });
    if (gpr.change === 'lost') lostNew++;
    const pWas = probeLost;
    probeLost = gpr.state !== 'ok';
    if (!probeLost) {   // lost: the probe, its image, contact and pressure stay as they were
      if (pWas) probeFilter.reset();
      probe = null; real = null;
      if (ppose && pc.has) {
        const p = ppose.transform.position, o = ppose.transform.orientation;
        probeFilter.update(tmpP.set(p.x, p.y, p.z), tmpQ.set(o.x, o.y, o.z, o.w), dt, FILTER.minCutoffHz, FILTER.beta, Math.hypot(...pc.c));
        const fq = probeFilter.quaternion, fp = probeFilter.position;
        const f = faceInRoom(quatToR(fq.x, fq.y, fq.z, fq.w), [fp.x, fp.y, fp.z], pc);
        const uImg = f.u.map(x => -x);   // the marker end is the LEFT side of the image; the image runs left -> right along -u
        probe = { faceW: new THREE.Vector3(...f.c), bW: new THREE.Vector3(...f.b), uW: new THREE.Vector3(...uImg) };
        if (blockCal.frame) real = realContact(blockCal.frame, { c: f.c, uImg, e: f.e });
      } else if (!ppose) probeFilter.reset();
    }
    probeCal.update(now, rawP);

    // lasers, buttons, grabbing the screens
    const w = wizard(), wh = w ? (w.usesProbe ? mrs.probeHand : nh) : null, out = { trigger: !!w, ab: !!w, needleFrozen: needleLost, probeFrozen: probeLost };   // wh = the hand whose trigger records
    const targets = [panel.mesh, ctx.touchPanel.mesh, ctx.monitor];
    let hover = '';
    for (const hand of ['left', 'right']) {
      const s = srcs[hand], L = lasers[hand];
      L.hit = null; L.line.visible = false;
      if (!s) { L.prev = []; if (grab && grab.hand === hand) grab = null; continue; }
      const gp = s.gamepad, btn = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
      const edge = i => { const n = btn(i), was = !!L.prev[i]; L.prev[i] = n; return n && !was; };
      const eT = edge(0), eS = edge(1), eA = edge(4), eB = edge(5);
      const rp = frame.getPose(s.targetRaySpace, ref);
      if (rp) {
        M.fromArray(rp.transform.matrix);
        if (hand !== wh) {   // the recording hand's laser is off while a calibration step uses its trigger
          const o = new THREE.Vector3().setFromMatrixPosition(M), d = new THREE.Vector3(0, 0, -1).transformDirection(M);
          raycaster.set(o, d);
          const h = raycaster.intersectObjects(targets.filter(t => t.visible), false)[0];
          if (h && h.distance < 4) {
            L.hit = { obj: h.object, uv: h.uv };
            L.line.matrix.copy(M).multiply(new THREE.Matrix4().makeScale(1, 1, h.distance)); L.line.visible = true;
            if (h.object === panel.mesh) hover = panel.hit(h.uv) || hover;
          }
        }
        if (eS && L.hit && !grab) {   // squeeze while pointing at a screen: carry the monitor and both panels
          Minv.copy(M).invert();
          grab = { hand, rel: [ctx.monitor, ctx.touchPanel.mesh, panel.mesh].map(obj => { obj.updateMatrixWorld(); return [obj, Minv.clone().multiply(obj.matrixWorld)]; }) };
        }
        if (grab && grab.hand === hand) {
          if (!btn(1)) grab = null;
          else for (const [obj, rel] of grab.rel) new THREE.Matrix4().multiplyMatrices(M, rel).decompose(obj.position, obj.quaternion, tmpS);
        }
      }
      if (w) {   // during a calibration step: A (or X) = next, B (or Y) = cancel on either controller
        if (hand === wh) { if (eT) w.trigger(now); } else if (L.hit && eT) pressHit(L.hit);
        if (eA) w.next(); if (eB) w.cancel();
      } else if (hand === nh) { if (L.hit) { out.trigger = true; if (eT) pressHit(L.hit); } }
      else if (L.hit && eT) pressHit(L.hit);
    }
    panel.hover = hover;
    panel.draw(view());
    return out;
  }

  // ---------- the pressure bar on the monitor ----------
  function drawPress(c, x, y, w) {
    if (!session || !probe || !blockCal.frame) return y;
    const F = ctx.fonts, h = 14;
    c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.font = `20px ${F.mono}`; c.fillStyle = '#e6eef2';
    if (!real || !real.any) { c.fillText('Pressure: — (probe lifted)', x, y); return y + 34; }
    const p = real.pressMM, firm = p > PRESS.lightMM;
    c.fillText(`Pressure ${p.toFixed(0)} mm · ${firm ? 'firm' : 'light'}`, x, y); y += 12;
    c.fillStyle = '#18272c'; c.fillRect(x, y, w, h);
    const lw = w * PRESS.lightMM / PRESS.maxMM;
    c.fillStyle = '#3fe07a'; c.fillRect(x, y, Math.min(w * p / PRESS.maxMM, lw), h);
    if (p > PRESS.lightMM) { c.fillStyle = '#ffc04d'; c.fillRect(x + lw, y, w * (Math.min(p, PRESS.maxMM) - PRESS.lightMM) / PRESS.maxMM, h); }
    c.fillStyle = 'rgba(230,238,242,0.6)'; c.fillRect(x + lw - 1, y - 3, 2, h + 6);
    c.font = `15px ${F.mono}`; c.fillStyle = '#9fb4ba';
    c.fillText('light', x, y + h + 17); c.textAlign = 'right'; c.fillText('firm', x + w, y + h + 17); c.textAlign = 'left';
    return y + h + 40;
  }

  // ---------- S3: warnings over the image on the monitor ----------
  /** r = the image rectangle { ix, iy, iw } from drawScreen; a = { pastMM: rod past the bone surface, lung: tip through the pleura }. */
  function drawAlerts(c, r, a) {
    if (!session) return;
    const msgs = [];
    if (needleLost || probeLost) {
      const both = needleLost && probeLost, g = needleLost ? guard.needle : guard.probe;
      msgs.push({ text: `${both ? 'Probe and needle' : needleLost ? 'Needle' : 'Probe'} tracking lost — keep the controller${both ? 's' : ''} in view`,
        sub: `(${reasonText(g.reason)}${needleLost ? '; inject is blocked' : ''})`, col: '#ffc04d' });
    }
    if (a && a.pastMM >= BONE.msgMM) msgs.push({ text: `Rod is ${a.pastMM.toFixed(0)} mm past bone, pull back`, col: '#ff6b6b' });
    if (a && a.lung) msgs.push({ text: 'Through the pleura: risk of pneumothorax. Withdraw now.', col: '#ff6b6b' });
    let y = r.iy + 34;
    const F = ctx.fonts, x = r.ix + 10, w = r.iw - 20;
    c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const m of msgs) {
      let fs = 26;
      c.font = `700 ${fs}px ${F.disp}`;
      while (fs > 15 && c.measureText(m.text).width > w - 20) { fs -= 1; c.font = `700 ${fs}px ${F.disp}`; }
      const h = fs + 18 + (m.sub ? 22 : 0);
      c.fillStyle = 'rgba(8,12,14,0.86)'; c.fillRect(x, y, w, h);
      c.strokeStyle = m.col; c.lineWidth = 3; c.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
      c.fillStyle = m.col; c.fillText(m.text, x + w / 2, y + 9 + fs / 2);
      if (m.sub) { c.font = `18px ${F.disp}`; c.fillStyle = '#cfdde2'; c.fillText(m.sub, x + w / 2, y + fs + 20); }
      y += h + 8;
    }
    c.restore();
  }

  // ---------- S3: MR numbers for the result card ----------
  /** Every MR frame: att = the current attempt (a new object = a new attempt); n = { inside, depthMM, under, visible } of the needle. */
  function attemptStep(att, n, dt) {
    if (att !== stAtt) { stAtt = att; st = { adv: new AdvanceMeter(), pull: new PullCounter(), pressMax: null, track: 0 }; }
    const lost = lostNew; lostNew = 0;
    if (!att || att.done || !session) return;
    st.track += lost;
    if (probe && real && real.any) st.pressMax = Math.max(st.pressMax || 0, real.pressMM);
    if (!n || !n.inside) { st.adv.reset(); st.pull.reset(); return; }
    st.adv.step(n.depthMM, n.under, n.visible, dt);
    st.pull.step(n.depthMM);
  }
  /** { boxes: [[value, label]], notes: [text], text: one line for the monitor }, or null outside MR. */
  function attemptResult(att) {
    if (!session || !st || stAtt !== att) return null;
    const pct = st.adv.pct(), p = st.pressMax, k = st.pull.count, tl = st.track;
    const boxes = [[pct === null ? '—' : pct + '%', 'tip visible while advancing (time)'],
      [String(k), `redirections (pull back > ${ATTEMPT.pullMM} mm, advance again)`],
      [p === null ? '—' : p.toFixed(0) + ' mm', 'max probe pressure'],
      [String(tl), 'tracking losses']];
    const notes = [];
    if (tl) notes.push(`Tracking was lost ${tl} time${tl > 1 ? 's' : ''}: keep both controllers where the headset cameras can see them.`);
    if (p !== null && p > PRESS.lightMM) notes.push(`Firm probe pressure (up to ${p.toFixed(0)} mm) squeezes veins shut: ease off and look again before you inject.`);
    const text = `MR: tip seen ${pct === null ? '—' : pct + '%'} of advancing · ${k} redirection${k === 1 ? '' : 's'} · max pressure ${p === null ? '—' : p.toFixed(0) + ' mm'} · ${tl} tracking loss${tl === 1 ? '' : 'es'}`;
    return { boxes, notes, text };
  }

  // ---------- session ----------
  function sessionStart(s) {
    session = s; lastVp = null; lastPlace = null; grab = null; needle = null; probe = null; real = null; filter.reset(); probeFilter.reset();
    guard.needle.reset(); guard.probe.reset(); needleLost = probeLost = false; lostNew = 0; foam = new FoamEntry(); clearArm = 0;
    blockCal.sessionStart(s);
    panel.mesh.visible = true;
    ctx.setView(mrs.look === 'solid' ? 'patient' : 'image');
    drawOutline();
  }
  function sessionEnd() {
    session = null; grab = null; needle = null; probe = null; real = null;
    needleLost = probeLost = false; greyAll();
    blockCal.sessionEnd(); rodCal.go('idle'); probeCal.cancel(); probeCal.msg = '';
    panel.mesh.visible = false; tipMarker.visible = false; outline.visible = false; holes.visible = false; ctx.look.skin.visible = true;
    for (const h of ['left', 'right']) lasers[h].line.visible = false;
    refresh2D();
  }

  // ---------- 2D page: MR setup (before entering) ----------
  let status2D = null;
  function build2D() {
    const el = ctx.setupEl;
    if (!el) return;
    el.innerHTML = `
      <div class="row" role="group" aria-label="MR setup">
        <span style="font-size:0.86rem">Probe hand in MR</span>
        <div class="seg" data-k="hand"><button type="button" data-v="left">Left</button><button type="button" data-v="right">Right</button></div>
        <span style="font-size:0.86rem">Needle</span>
        <div class="seg" data-k="len"><button type="button" data-v="50">50 mm</button><button type="button" data-v="80">80 mm</button><button type="button" data-v="90">90 mm</button></div>
      </div>
      <div class="row"><button class="btn" type="button" data-k="import">Import rod from knee app</button></div>
      <p class="note" data-k="status"></p>`;
    el.querySelector('[data-k=hand]').addEventListener('click', e => { const v = e.target.dataset.v; if (v) { mrs.probeHand = v; save(); filter.reset(); refresh2D(); } });
    el.querySelector('[data-k=len]').addEventListener('click', e => { const v = +e.target.dataset.v; if (v) { mrs.needleMM = v; save(); refresh2D(); } });
    el.querySelector('[data-k=import]').addEventListener('click', () => importKnee());
    status2D = el.querySelector('[data-k=status]');
    refresh2D();
  }
  function refresh2D() {
    const el = ctx.setupEl;
    if (!el || !status2D) return;
    for (const b of el.querySelectorAll('[data-k=hand] button')) b.setAttribute('aria-pressed', String(b.dataset.v === mrs.probeHand));
    for (const b of el.querySelectorAll('[data-k=len] button')) b.setAttribute('aria-pressed', String(+b.dataset.v === mrs.needleMM));
    const r = rod(), NH = needleHand().toUpperCase();
    const rodTxt = r.hasTip ? `Needle rod (${NH} controller): tip ${r.tipRmsMM.toFixed(2)} mm RMS${r.hasAxis ? `, direction ${r.axisErrDeg.toFixed(2)}°` : ', no direction'} · ${r.source}${r.date ? ', ' + r.date : ''}.`
      : `Needle rod (${NH} controller): not calibrated.`;
    const b = mrs.block, blockTxt = b.has ? `Block: saved ${b.date}${b.anchorId ? ' with a Quest anchor' : ''}.` : 'Block: not calibrated.';
    const pc = probeCalOf(), probeTxt = pc.has ? `Probe face (${mrs.probeHand.toUpperCase()} controller): A/B ${pc.dCentreMM.toFixed(1)} mm, ${pc.dBeamDeg.toFixed(1)}° · ${pc.date}.`
      : `Probe face (${mrs.probeHand.toUpperCase()} controller): not calibrated.`;
    const holeTxt = mrs.punctures.length ? ` Foam holes recorded: ${mrs.punctures.length}.` : '';
    status2D.textContent = `${rodTxt} ${blockTxt} ${probeTxt}${holeTxt}${rodCal.msg && !session ? ' ' + rodCal.msg : ''}`;
  }
  build2D();

  return {
    settings: mrs,
    sessionStart, sessionEnd, update, applyLook, nextLook, layoutPanels,
    probeHand: () => mrs.probeHand,
    needleW: () => needle,
    /** The calibrated probe face in the room (smoothed): { faceW, bW, uW } with uW = image left -> right. null = not calibrated (old handle pose). */
    probeW: () => probe,
    /** opt.real for the engine's render(): real contact and pressure. null = no block or no probe calibration (virtual skin only, as before). */
    realOpt: () => (session && probe && real ? engineOpt(real) : null),
    /** The pressure bar on the monitor (MR with a calibrated probe). Draws at (x, y), returns the y below it. */
    drawPress,
    /** Coach hint text when a vein in view is pressed more than 70 % closed (info = the frame info from render), else ''. */
    veinHint: info => (session && probe && info && info.contact && info.veinMax > PRESS.hintClosed ? 'Ease the pressure: you are hiding the veins.' : ''),
    /** S3: tracking-lost / bone / pleura warnings over the image on the monitor. */
    drawAlerts,
    /** S3: MR numbers for the result card: attemptStep every MR frame, attemptResult at the finish (null outside MR). */
    attemptStep, attemptResult,
    /** S3: the coach plane bar is switched on in the MR panel (it also needs coach on). */
    planeBar: () => !!(session && mrs.planeBar),
    /** Put the patient on the block (and the monitor beyond it). false = no block calibrated. */
    placeOnBlock: withMonitor => placeNow(withMonitor),
    importKnee,
  };
}
