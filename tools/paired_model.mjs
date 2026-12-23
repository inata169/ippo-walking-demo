// Match speed by changing cadence first, then symmetric step length if needed.
// No fitting to measured joint motion or event timings.
import { readFileSync } from 'node:fs';
import { config, fields } from '../review/v0.8/settings.js';
import { samplePose } from '../review/v0.8/gait.js';
import { events } from '../review/v0.8/events.js';
import { degrees } from '../review/v0.8/metrics.js';

const field = (key) => fields.find((f) => f.id === key);
function model(speed) {
  const step = field('leftStep'), rate = field('cadence');
  const cadence = Math.max(rate.min, Math.min(rate.max, speed * 6000 / step.default));
  const cm = speed * 6000 / cadence;
  if (cm < step.min || cm > step.max) return null;
  const c = config({ leftStep: cm, rightStep: cm, cadence });
  const { otherOff, otherContact, toeOff } = events(c);
  const support = otherOff + (toeOff - otherContact);
  const poses = Array.from({ length: 1001 }, (_, i) => samplePose(c, i / 1000));
  return {
    double_support_s: support * 120 / cadence,
    double_support_pct: 100 * support,
    opposite_to_pct: 100 * otherOff,
    opposite_ic_pct: 100 * otherContact,
    selected_to_pct: 100 * toeOff,
    P_peak_knee_deg: Math.max(...poses.map((p) => degrees(p.right.kneeAngle))),
    N_peak_knee_deg: Math.max(...poses.map((p) => degrees(p.left.kneeAngle))),
  };
}
console.log(JSON.stringify(JSON.parse(readFileSync(0, 'utf8')).map(model)));
