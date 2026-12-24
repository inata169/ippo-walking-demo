import { samplePose as sampleLegacy, timingFor as legacyTiming } from '../v0.6/gait.js';
import { samplePose } from './gait.js';
import { degrees } from './metrics.js';
import { otherLeg } from './sides.js';
import { events, videoCycle } from './events.js';

// The Excel sheet starts each leg at its own contact. Only the chart uses
// this clock. The atlas keeps the two measured limbs on the same timeline.
export function researchCycle(config, group) {
  const nonparetic = group === 'nonparetic';
  const leg = nonparetic ? otherLeg(config.side) : config.side;
  const start = nonparetic ? events(config).otherContact : 0;
  const { toVideo: toChart, toModel } = videoCycle(config, leg);
  const old = { side: config.side, level: 0 };
  const oldStart = nonparetic ? 1 - legacyTiming(old).oppositeOffset : 0;
  const samples = (model, settings, offset, steps) =>
    Array.from({ length: steps + 1 }, (_, i) =>
      degrees(model(settings, offset + i / steps)[leg].kneeAngle));
  return {
    leg, start, toChart,
    // Both ends of an opposite-leg stride point at the same model contact.
    toModel: (f) => nonparetic && f === 1 ? start : toModel(f),
    current: (steps = 200) => samples(samplePose, config, start, steps),
    legacy: (steps = 200) => samples(sampleLegacy, old, oldStart, steps),
  };
}
