// Needle rod calibration in MR, adapted from hakak01/Kn33-arthos js/calibration.js (pivot + spin steps), plus a 3 s tip check.
// No three.js here: every frame it gets the RAW grip pose sample { R: [9] row-major, t: [3] } of the needle controller (or null).
// Right trigger = start / stop.  A = next step.  B = cancel.  The new tip and direction are saved together at the end of step 2.
import { solvePivot, solveAxis, swingDegFromMean, rotAngleDeg, PIVOT_LIMITS, AXIS_LIMITS } from './calibmath.js';
import { tipCheck, gradeTip, gradeAxis, TIP_CHECK } from './rodmath.js';

const TRIM_S = 0.25;   // drop this much at the start and end (the trigger press jolts the hand)
const ENOUGH_S = 10;   // buzz: "you can stop"
const MAX_S = 30;      // stop by itself
export const COLORS = { good: '#3fe07a', ok: '#ffc04d', bad: '#ff6b6b', info: '#9fe0ff', text: '#e6eef2' };
const GRADE_COLOR = { pass: COLORS.good, ok: COLORS.ok, fail: COLORS.bad };

export class RodCal {
  /**
   * @param o.rod    () => the rod calibration object being calibrated (mrs.rods[hand])
   * @param o.hand   () => 'RIGHT' | 'LEFT'
   * @param o.haptic (intensity, ms) => vibrate that controller
   * @param o.saved  () => called after a new calibration was stored (save settings)
   */
  constructor(o) {
    Object.assign(this, o);
    this.step = 'idle';     // 'idle' | 'tip' | 'axis' | 'check'
    this.phase = 'ready';   // 'ready' | 'rec' | 'result'
    this.samples = []; this.result = null; this.live = ''; this.liveColor = COLORS.info;
    this.newTip = null;     // step 1 result, kept until step 2 is done
    this.msg = ''; this.msgColor = COLORS.text;   // last outcome, shown when idle
  }

  active() { return this.step !== 'idle'; }
  go(step) { this.step = step; this.phase = 'ready'; this.result = null; this.samples = []; this.live = ''; }
  calibrate() { this.newTip = null; this.go('tip'); }
  check() {
    if (!this.rod().hasTip) { this.msg = 'No saved rod tip yet. Import it or calibrate first.'; this.msgColor = COLORS.bad; return; }
    this.go('check');
  }
  cancel() { if (this.step !== 'idle') { this.msg = 'Cancelled. The saved calibration was not changed.'; this.msgColor = COLORS.info; } this.go('idle'); }

  /** Right trigger. */
  trigger() {
    if (this.step === 'idle') return;
    if (this.phase === 'rec') { if (this.step !== 'check') this.stop(); }
    else this.start();
  }

  /** A button: accept and go on. */
  next() {
    if (this.phase === 'rec' || !this.result || !this.result.ok) return;
    if (this.step === 'tip' && this.result.grade !== 'fail') { this.newTip = this.result.tip; this.newTipRms = this.result.rmsMM; this.go('axis'); }
    else if (this.step === 'axis' && this.result.grade !== 'fail') this.store();
    else if (this.step === 'check') this.go('idle');
  }

  start() {
    this.phase = 'rec'; this.result = null; this.samples = []; this.t0 = null; this.sumR = new Array(9).fill(0);
    this.buzzed = false; this.maxTwist = 0; this.live = 'Recording… keep going'; this.liveColor = COLORS.info;
    this.haptic(0.6, 80);
  }

  stop() {
    this.phase = 'result'; this.haptic(0.6, 80); this.live = '';
    if (this.step === 'check') { this.result = this.finishCheck(this.samples.filter(x => x.time >= 0.2)); return; }
    const tEnd = this.samples.length ? this.samples[this.samples.length - 1].time : 0;
    const s = this.samples.filter(x => x.time >= TRIM_S && x.time <= tEnd - TRIM_S);
    this.result = this.step === 'tip' ? this.finishTip(s) : this.finishAxis(s);
  }

  /** Every frame: g = raw grip sample { R, t } or null (not tracked). */
  update(timeS, g) {
    if (this.phase !== 'rec') return;
    if (this.t0 === null) this.t0 = timeS;
    const time = timeS - this.t0;
    if (g) { this.samples.push({ R: g.R, t: g.t, time }); for (let k = 0; k < 9; k++) this.sumR[k] += g.R[k]; }
    if (this.step === 'check') {
      this.live = `${time.toFixed(1)} s of ${TIP_CHECK.seconds} s · keep rocking in a small circle`;
      if (time >= TIP_CHECK.seconds + 0.2) this.stop();
      return;
    }
    if (time >= ENOUGH_S && !this.buzzed) { this.buzzed = true; this.haptic(1, 150); }
    const n = this.samples.length, sec = `${time.toFixed(0)} s · ${n} samples`, enough = time >= ENOUGH_S ? ' · enough, press the trigger' : '';
    if (!n) { this.live = `${sec} · controller not seen`; this.liveColor = COLORS.bad; }
    else if (this.step === 'tip') {
      const swing = swingDegFromMean(this.sumR.map(x => x / n)), wide = swing >= PIVOT_LIMITS.minSwingDeg;
      this.live = `${sec} · circle ${swing.toFixed(0)}°${wide ? enough : ' · make the circle wider'}`;
      this.liveColor = wide ? COLORS.good : COLORS.ok;
    } else {
      this.maxTwist = Math.max(this.maxTwist, rotAngleDeg(this.samples[0].R, this.samples[n - 1].R));
      const big = this.maxTwist >= AXIS_LIMITS.minTwistDeg / 2;
      this.live = `${sec} · spin ${this.maxTwist.toFixed(0)}°${big ? enough : ' · spin more'}`;
      this.liveColor = big ? COLORS.good : COLORS.ok;
    }
    if (time >= MAX_S) this.stop();
  }

  finishTip(s) {
    const r = solvePivot(s);
    if (!r.ok) return { ...r, text: r.reason, color: COLORS.bad };
    r.grade = gradeTip(r.rmsMM); r.color = GRADE_COLOR[r.grade];
    r.text = `Tip error ${r.rmsMM.toFixed(2)} mm RMS: ${r.grade.toUpperCase()} (pass < ${PIVOT_LIMITS.goodRmsMM}, ok < ${PIVOT_LIMITS.okRmsMM} mm).\n` +
      `${r.n} of ${r.nTotal} samples · circle ${r.swingDeg.toFixed(0)}° · tip ${Math.round(Math.hypot(...r.tip) * 1000)} mm from the grip.\n` +
      (r.grade === 'fail' ? 'Try again: keep the tip in the dent.' : 'Press A for step 2.');
    return r;
  }

  finishAxis(s) {
    const r = solveAxis(s, this.newTip);
    if (!r.ok) return { ...r, text: r.reason, color: COLORS.bad };
    r.grade = gradeAxis(r.errDeg); r.color = GRADE_COLOR[r.grade];
    const off = r.offAxisMM === null ? '' : ` · tip off the axis ${r.offAxisMM.toFixed(1)} mm`;
    r.text = `Direction error ${r.errDeg.toFixed(2)}°: ${r.grade.toUpperCase()} (pass < ${AXIS_LIMITS.goodDeg}°, ok < ${AXIS_LIMITS.okDeg}°).\n` +
      `Spin ${r.twistDeg.toFixed(0)}° · ${r.n} samples${off}.\n` + (r.grade === 'fail' ? 'Try again: spin only about the rod.' : 'Press A to save.');
    return r;
  }

  store() {
    const c = this.rod(), ax = this.result;
    c.hasTip = true; c.tipM = this.newTip.map(x => +x.toFixed(6));
    c.hasAxis = true; c.axis = ax.axis.map(x => +x.toFixed(6));
    c.tipRmsMM = +this.newTipRms.toFixed(2); c.axisErrDeg = +ax.errDeg.toFixed(2);
    c.date = new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }); c.source = 'calibrated here';
    this.msg = `Saved: tip ${c.tipRmsMM.toFixed(2)} mm RMS (${gradeTip(c.tipRmsMM).toUpperCase()}) · direction ${c.axisErrDeg.toFixed(2)}° (${gradeAxis(c.axisErrDeg).toUpperCase()}).`;
    this.msgColor = COLORS.good;
    this.go('idle');
    this.saved();
  }

  finishCheck(s) {
    const r = tipCheck(s, this.rod().tipM);
    if (!r.ok) return { ...r, text: r.reason, color: COLORS.bad };
    r.color = r.good ? COLORS.good : COLORS.bad;
    r.text = `The tip is ${r.distMM.toFixed(1)} mm from the saved tip: ${r.good ? 'GOOD' : 'RECALIBRATE (more than ' + TIP_CHECK.goodMM + ' mm)'}.\n` +
      `Rocked ${r.swingDeg.toFixed(0)}° · saved tip wandered ${r.wanderMM.toFixed(1)} mm · ${r.n} samples.`;
    this.msg = r.text.split('\n')[0]; this.msgColor = r.color;
    return r;
  }

  /** What the panel shows while a step is active. */
  view() {
    const h = this.hand(), rec = this.phase === 'rec';
    const v = { live: this.live, liveColor: this.liveColor, result: this.result ? this.result.text : '', resultColor: this.result ? this.result.color : COLORS.text };
    v.trig = this.step === 'check' ? (rec ? '' : this.phase === 'result' ? 'Again (trigger)' : 'Start (trigger)')
      : rec ? 'Stop (trigger)' : this.phase === 'result' ? 'Again (trigger)' : 'Start (trigger)';
    v.a = '';
    if (this.step === 'tip') {
      v.title = 'Step 1 of 2 · Rod tip';
      v.text = ['1. Rest the rod tip in the dent.', `2. Press the ${h} TRIGGER to start.`,
        '3. Circle the handle around the tip for about 10 s (a wide cone). Keep the tip in the dent.', '4. Press the trigger again to stop.'];
      if (this.result && this.result.ok && this.result.grade !== 'fail') v.a = 'Next step (A)';
    } else if (this.step === 'axis') {
      v.title = 'Step 2 of 2 · Rod direction';
      v.text = ['1. Keep the tip in the dent (or put the rod through a short tube). Hold the rod still in its line.', `2. Press the ${h} TRIGGER to start.`,
        '3. Spin the controller about the rod, both ways, like turning a key, for about 10 s.', '4. Press the trigger again to stop.'];
      if (this.result && this.result.ok && this.result.grade !== 'fail') v.a = 'Save (A)';
    } else {
      v.title = 'Tip check';
      v.text = ['1. Rest the rod tip in the dent.', `2. Press the ${h} TRIGGER.`,
        '3. Rock the handle in a small circle (about 15–20°) for 3 s. It stops by itself.'];
      if (this.phase === 'result') v.a = 'Done (A)';
    }
    return v;
  }
}
