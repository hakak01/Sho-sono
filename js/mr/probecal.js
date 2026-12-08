// Probe face calibration in MR (session S2): the matchbox on the probe controller rests on the cross of the block top.
// Step A: marker towards the HEAD end. Step B: turned 180°, marker towards the FOOT end. The result is their average.
// "Probe check": rest it on the cross, marker to the head; shows the centre error (mm) and the angle error (degrees).
// No three.js here: every frame it gets the RAW grip pose { R: [9] row-major, t: [3] } of the probe controller (or null).
// Probe TRIGGER = record. A = save / done. B = cancel (either controller; X and Y work the same on the left one).
import { averagePoses, restPose, combineAB, probeCheck } from './probecalmath.js';
import { PROBE_CAL } from './config.js';
import { COLORS } from './rodcal.js';

const r6 = a => a.map(v => Math.round(v * 1e6) / 1e6);
const GRADE = { good: ['GOOD', COLORS.good], ok: ['OK', COLORS.ok], warn: ['LARGE: redo A and B', COLORS.bad] };

export class ProbeCal {
  /**
   * @param o.cal     () => the saved probe calibration of the probe controller (mrs.probes[hand])
   * @param o.frame   () => the live block frame, or null
   * @param o.hand    () => 'LEFT' | 'RIGHT' (probe hand)
   * @param o.haptic  (intensity, ms) => vibrate the probe controller
   * @param o.saved   () => called after a new calibration was stored (save settings)
   */
  constructor(o) {
    Object.assign(this, o);
    this.usesProbe = true;     // the probe controller's trigger records (its laser is off meanwhile)
    this.step = 'idle';        // 'idle' | 'A' | 'B' | 'result' | 'check'
    this.rec = null;           // { t0, pts } while recording
    this.A = null; this.res = null; this.result = null;
    this.msg = ''; this.msgColor = COLORS.text;
  }

  active() { return this.step !== 'idle'; }

  calibrate() {
    if (!this.frame()) { this.msg = 'Calibrate the block first (Block tab): the probe is calibrated on the cross of the block top.'; this.msgColor = COLORS.bad; return; }
    this.step = 'A'; this.A = null; this.res = null; this.result = null; this.rec = null; this.msg = '';
  }
  check() {
    if (!this.frame()) { this.msg = 'Calibrate the block first.'; this.msgColor = COLORS.bad; return; }
    if (!this.cal().has) { this.msg = 'No probe calibration yet. Press "Calibrate probe" first.'; this.msgColor = COLORS.bad; return; }
    this.step = 'check'; this.rec = null; this.result = null;
  }
  cancel() {
    if (this.step !== 'idle') { this.msg = 'Cancelled. The saved probe calibration was not changed.'; this.msgColor = COLORS.info; }
    this.step = 'idle'; this.rec = null;
  }
  /** A: save the result / close the check. */
  next() {
    if (this.rec) return;
    if (this.step === 'result' && this.res) this.store();
    else if (this.step === 'check' && this.result) this.step = 'idle';
  }

  /** Probe trigger: record a rest (after the result: start again from step A). */
  trigger(now) {
    if (this.step === 'idle' || this.rec) return;
    if (this.step === 'result') { this.step = 'A'; this.A = null; this.res = null; this.result = null; return; }
    this.rec = { t0: now, pts: [] }; this.result = null;
    this.haptic(0.4, 40);
  }

  /** Every frame: pose = raw grip pose of the probe controller, or null (not tracked). */
  update(now, pose) {
    if (!this.rec) return;
    const t = now - this.rec.t0;
    if (t >= PROBE_CAL.settleS && pose) this.rec.pts.push({ R: pose.R.slice(), t: pose.t.slice() });
    if (t < PROBE_CAL.settleS + PROBE_CAL.steadyS) return;
    const avg = averagePoses(this.rec.pts);
    this.rec = null;
    const frame = this.frame();
    if (!frame) { this.step = 'idle'; this.msg = 'The block calibration is gone. Calibrate the block first.'; this.msgColor = COLORS.bad; return; }
    if (!avg.ok) { this.result = { text: avg.reason, color: COLORS.bad }; this.haptic(1, 60); return; }
    this.haptic(0.8, 120);
    const still = `held still to ${avg.moveMM.toFixed(1)} mm, ${avg.turnDeg.toFixed(1)}°`;
    if (this.step === 'check') {
      const c = probeCheck(frame, avg, this.cal());
      this.result = { text: `Centre error ${c.errMM.toFixed(1)} mm · angle error ${c.angleDeg.toFixed(1)}° (turn on the line ${c.turnDeg.toFixed(0)}°): ` +
        (c.good ? 'GOOD' : 'RECALIBRATE the probe') + ` (good ≤ ${PROBE_CAL.checkGoodMM} mm and ${PROBE_CAL.checkGoodDeg}°).`, color: c.good ? COLORS.good : COLORS.bad };
      this.msg = this.result.text; this.msgColor = this.result.color;
      return;
    }
    if (this.step === 'A') {
      this.A = restPose(frame, avg, true);
      this.step = 'B';
      this.result = { text: `A recorded (${still}).`, color: COLORS.good };
      return;
    }
    // step B
    const r = combineAB(this.A, restPose(frame, avg, false));
    if (!r.ok) { this.result = { text: r.reason, color: COLORS.bad }; this.haptic(1, 60); return; }
    this.res = r; this.step = 'result';
    const [g, col] = GRADE[r.grade];
    this.result = { text: `A and B differ by ${r.dCentreMM.toFixed(1)} mm (centre) and ${r.dBeamDeg.toFixed(1)}° (beam): ${g}.\n` +
      `Good ≤ ${PROBE_CAL.goodMM} mm and ${PROBE_CAL.goodDeg}°; above ${PROBE_CAL.warnMM} mm or ${PROBE_CAL.warnDeg}° redo it. Face ${Math.round(Math.hypot(...r.c) * 1000)} mm from the grip.`, color: col };
  }

  store() {
    const c = this.cal(), r = this.res;
    Object.assign(c, { has: true, c: r6(r.c), b: r6(r.b), u: r6(r.u), dCentreMM: +r.dCentreMM.toFixed(2), dBeamDeg: +r.dBeamDeg.toFixed(2), grade: r.grade,
      date: new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) });
    this.msg = `Probe saved: A/B ${c.dCentreMM.toFixed(1)} mm, ${c.dBeamDeg.toFixed(1)}° (${GRADE[r.grade][0]}). Do a probe check.`;
    this.msgColor = GRADE[r.grade][1];
    this.step = 'idle'; this.res = null; this.A = null;
    this.saved();
  }

  /** What the panel shows while a step is active. */
  view() {
    const h = this.hand();
    const v = { result: this.result ? this.result.text : '', resultColor: this.result ? this.result.color : COLORS.text,
      live: this.rec ? 'Recording… hold still' : '', trig: this.rec ? '' : 'Record (trigger)', a: '' };
    if (this.step === 'A' || this.step === 'B') {
      const A = this.step === 'A';
      v.title = `Probe · step ${this.step} of 2`;
      v.text = [A ? 'Rest the matchbox flat on the cross, long side on the line, marker dot towards the HEAD end (sticker 1 side).'
        : 'Turn the probe 180°: same place on the cross, long side on the line, marker dot towards the FOOT end.',
      'Do not press. Let go of the other hand.', `Hold still and pull the ${h} TRIGGER. Keep still until it buzzes (½ s).`];
    } else if (this.step === 'result') {
      v.title = 'Probe · result';
      v.text = ['Average of A and B.', 'Save with A, or pull the trigger to start again at step A.'];
      v.trig = 'Redo (trigger)'; v.a = 'Save (A)';
    } else {
      v.title = 'Probe check';
      v.text = ['Rest the matchbox on the cross, long side on the line, marker dot towards the HEAD end. Do not press.', `Hold still and pull the ${h} TRIGGER.`];
      if (this.result) v.a = 'Done (A)';
    }
    return v;
  }
}
