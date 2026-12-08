// Block calibration in MR: touch stickers 1, 2, 3 with the needle tip + right trigger; saved with a Quest persistent anchor.
// Anchor code adapted from hakak01/Kn33-arthos js/boxmode.js (requestPersistentHandle / restorePersistentAnchor).
// No three.js here: positions are plain [x, y, z] arrays in the room (MR 'local-floor', metres).
import { blockFrame, steadyAverage, checkTouch, toAnchor, fromAnchor, dist, BLOCK_LIMITS } from './blockmath.js';
import { COLORS } from './rodcal.js';

const SETTLE_S = 0.2;   // after the trigger press, wait this long (the press jolts the hand), then average BLOCK_LIMITS.steadyS
export const STICKERS = ['1 (head end, near corner)', '2 (head end, far corner)', '3 (foot end, near corner)'];
const r6 = a => a.map(v => Math.round(v * 1e6) / 1e6);

export class BlockCal {
  /**
   * @param o.saved   () => the saved block object (mrs.block)
   * @param o.rodOK   () => true when the needle rod tip is calibrated
   * @param o.hand    () => 'RIGHT' | 'LEFT' (needle hand)
   * @param o.haptic  (intensity, ms) => vibrate the needle controller
   * @param o.changed (what) => 'saved' (new calibration, save settings) | 'moved' (frame changed: re-place the patient)
   */
  constructor(o) {
    Object.assign(this, o);
    this.step = 'idle';          // 'idle' | 'touch' | 'check'
    this.i = 0; this.pts = [];   // touch step: sticker index, averaged points so far
    this.rec = null;             // { t0, pts } while recording a touch
    this.frame = null;           // live block frame (from the saved points or from the anchor)
    this.msg = ''; this.msgColor = COLORS.text;
    this.session = null; this.anchor = null; this.wantAnchor = false; this.needRel = false;
    this.anchorState = '';       // '' | 'looking' | 'found' | 'missing' | 'new' | 'none'
    this.fromAnchor = false;
  }

  has() { return !!this.frame; }
  active() { return this.step !== 'idle'; }

  // ---------- wizard ----------
  calibrate() {
    if (!this.rodOK()) { this.msg = 'Calibrate the needle rod first (Rod tab): the block is touched with the rod tip.'; this.msgColor = COLORS.bad; return; }
    this.step = 'touch'; this.i = 0; this.pts = []; this.rec = null; this.msg = ''; this.result = null;
  }
  check() {
    if (!this.frame) { this.msg = 'No saved block yet. Calibrate the block first.'; this.msgColor = COLORS.bad; return; }
    if (!this.rodOK()) { this.msg = 'Calibrate the needle rod first.'; this.msgColor = COLORS.bad; return; }
    this.step = 'check'; this.rec = null; this.result = null;
  }
  cancel() { if (this.step !== 'idle') { this.msg = 'Cancelled. The saved block was not changed.'; this.msgColor = COLORS.info; } this.step = 'idle'; this.rec = null; }
  next() { if (this.step === 'check' && this.result) this.step = 'idle'; }

  /** Right trigger: start a 0.5 s touch recording. */
  trigger(now) {
    if (this.step === 'idle' || this.rec) return;
    this.rec = { t0: now, pts: [] }; this.result = null;
    this.haptic(0.4, 40);
  }

  /** Every frame: tip = raw needle tip in the room, or null (not tracked). */
  update(now, tip) {
    if (!this.rec) return;
    const t = now - this.rec.t0;
    if (t >= SETTLE_S && tip) this.rec.pts.push(tip);
    if (t < SETTLE_S + BLOCK_LIMITS.steadyS) return;
    const avg = steadyAverage(this.rec.pts);
    this.rec = null;
    if (!avg.ok) { this.result = { text: avg.reason, color: COLORS.bad }; this.haptic(1, 60); return; }
    this.haptic(0.8, 120);
    if (this.step === 'check') {
      const c = checkTouch(avg.p, this.frame.p1);
      this.result = { text: `Sticker 1 error ${c.errMM.toFixed(1)} mm: ${c.good ? 'GOOD' : 'RECALIBRATE the block'} (good ≤ ${BLOCK_LIMITS.checkGoodMM} mm).`, color: c.good ? COLORS.good : COLORS.bad };
      this.msg = this.result.text; this.msgColor = this.result.color;
      return;
    }
    this.pts.push(avg.p);
    this.result = { text: `Sticker ${this.i + 1} recorded (tip still to ${avg.moveMM.toFixed(1)} mm).`, color: COLORS.good };
    this.i++;
    if (this.i < 3) return;
    const f = blockFrame(this.pts[0], this.pts[1], this.pts[2]);
    if (!f.ok) { this.step = 'idle'; this.msg = f.reason; this.msgColor = COLORS.bad; return; }
    const c = this.saved();
    Object.assign(c, { has: true, date: new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }),
      p1: r6(f.p1), p2: r6(f.p2), p3: r6(f.p3), warnings: f.warnings });
    this.frame = f; this.fromAnchor = false;
    this.newAnchor();
    this.step = 'idle';
    this.msg = `Block saved: ${this.sizeText()}.` + (f.warnings.length ? ' Check the warnings.' : ' The patient is on the block now.');
    this.msgColor = f.warnings.length ? COLORS.ok : COLORS.good;
    this.changed('saved'); this.changed('moved', true);
  }

  sizeText() {
    const f = this.frame;
    return f ? `1–3 ${(f.len13M * 100).toFixed(1)} cm · 1–2 ${(f.len12M * 100).toFixed(1)} cm · corner ${f.cornerDeg.toFixed(0)}° · tilt ${f.tiltDeg.toFixed(0)}°` : '';
  }

  // ---------- Quest anchor at sticker 1 ----------
  sessionStart(session) {
    this.session = session; this.anchor = null; this.wantAnchor = false; this.needRel = false; this.fromAnchor = false;
    const c = this.saved();
    this.frame = c.has ? blockFrame(c.p1, c.p2, c.p3) : null;      // room pose from last time (right unless the boundary was reset)
    if (this.frame && !this.frame.ok) this.frame = null;
    this.anchorState = '';
    if (!c.has) return;
    if (c.anchorId && c.relHas && session.restorePersistentAnchor) {
      this.anchorState = 'looking';
      session.restorePersistentAnchor(c.anchorId).then(a => {
        if (this.session !== session) return;
        this.anchor = a; this.anchorState = 'found';
      }).catch(e => {
        console.warn('block anchor not restored', e);
        if (this.session !== session) return;
        this.anchorState = 'missing';
        this.msg = 'The block\'s Quest anchor was not found. Using the saved room position: check sticker 1, recalibrate if it is off.'; this.msgColor = COLORS.ok;
      });
    } else this.anchorState = 'none';
  }

  sessionEnd() { this.session = null; this.anchor = null; this.wantAnchor = false; this.needRel = false; this.step = 'idle'; this.rec = null; }

  /** Forget the old anchor (also the saved one) and ask for a new one at sticker 1. */
  newAnchor() {
    const c = this.saved(), old = c.anchorId;
    if (this.anchor) { try { this.anchor.delete(); } catch (e) { /* already gone */ } }
    if (old && this.session && this.session.deletePersistentAnchor) this.session.deletePersistentAnchor(old).catch(() => {});
    this.anchor = null; this.needRel = false; c.anchorId = ''; c.relHas = false;
    this.wantAnchor = !!this.session; this.anchorState = this.wantAnchor ? 'new' : 'none';
  }

  /** Every MR frame: make the anchor after a calibration, then keep the block on it. */
  updateAnchor(frame, refSpace) {
    if (!frame || !refSpace) return;
    const c = this.saved();
    if (this.wantAnchor) {
      this.wantAnchor = false;
      if (!c.has || !frame.createAnchor || typeof XRRigidTransform === 'undefined') { this.anchorState = 'none'; return; }
      const session = this.session;
      frame.createAnchor(new XRRigidTransform({ x: c.p1[0], y: c.p1[1], z: c.p1[2] }, { x: 0, y: 0, z: 0, w: 1 }), refSpace).then(a => {
        if (this.session !== session) { try { a.delete(); } catch (e) { /* gone */ } return; }
        this.anchor = a; this.needRel = true;
        if (a.requestPersistentHandle) a.requestPersistentHandle().then(id => { c.anchorId = id; this.changed('saved'); })
          .catch(e => { console.warn('block anchor not saved', e); this.anchorState = 'none'; });
        else this.anchorState = 'none';
      }).catch(e => { console.warn('block anchor not created', e); this.anchorState = 'none'; });
    }
    if (!this.anchor) return;
    let pose = null;
    try { pose = frame.getPose(this.anchor.anchorSpace, refSpace); } catch (e) { pose = null; }
    if (!pose) return;                      // anchor not tracked this frame: keep the block where it is
    const M = Array.from(pose.transform.matrix);
    if (this.needRel) {                     // first sight of a new anchor: store the stickers in its frame
      c.rel = { p1: r6(toAnchor(M, c.p1)), p2: r6(toAnchor(M, c.p2)), p3: r6(toAnchor(M, c.p3)) };
      c.relHas = true; this.needRel = false; this.fromAnchor = true; if (this.anchorState === 'new') this.anchorState = 'found';
      this.changed('saved'); return;
    }
    if (!c.relHas) return;
    const p1 = fromAnchor(M, c.rel.p1), p2 = fromAnchor(M, c.rel.p2), p3 = fromAnchor(M, c.rel.p3);
    // the Quest refines its room map: follow the anchor, but rebuild only when it moved more than 0.5 mm
    const f0 = this.frame;
    if (this.fromAnchor && f0 && dist(p1, f0.p1) < 5e-4 && dist(p2, f0.p2) < 5e-4 && dist(p3, f0.p3) < 5e-4) return;
    const f = blockFrame(p1, p2, p3);
    if (!f.ok) return;
    const first = !this.fromAnchor;
    this.frame = f; this.fromAnchor = true; this.anchorState = 'found';
    if (first) { this.msg = 'Saved block found by its Quest anchor. Check: touch sticker 1.'; this.msgColor = COLORS.good; }
    this.changed('moved', first);
  }

  anchorText() {
    const c = this.saved();
    if (!c.has) return '';
    return { looking: 'Quest anchor: looking…', found: 'Quest anchor: found', missing: 'Quest anchor: NOT found (saved room position used)',
      new: c.relHas ? 'Quest anchor: saved' : 'Quest anchor: being made…',
      none: 'No Quest anchor here: recalibrate if you reset the boundary' }[this.anchorState] || '';
  }

  /** What the panel shows while a step is active. */
  view() {
    const h = this.hand();
    const v = { result: this.result ? this.result.text : '', resultColor: this.result ? this.result.color : COLORS.text,
      live: this.rec ? 'Recording… hold still' : '', trig: this.rec ? '' : 'Record (trigger)', a: '' };
    if (this.step === 'touch') {
      v.title = `Block · sticker ${this.i + 1} of 3`;
      v.text = [`Touch sticker ${STICKERS[this.i]} with the needle tip.`, `Hold still and press the ${h} TRIGGER. Keep still until it buzzes (½ s).`,
        `Done: ${[0, 1, 2].map(k => (k < this.i ? `${k + 1} ✓` : `${k + 1} …`)).join('   ')}`];
    } else {
      v.title = 'Check: touch sticker 1';
      v.text = ['Touch sticker 1 (head end, near corner) with the needle tip.', `Hold still and press the ${h} TRIGGER.`];
      if (this.result) v.a = 'Done (A)';
    }
    return v;
  }
}
