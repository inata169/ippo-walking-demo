import { timingFor } from '../v0.6/gait.js';
import { normalize, fromPreset } from '../v0.6/patterns.js';
import { grade, PATTERNS } from './analysis.js';

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export function validRange(start, end, duration) {
  return [start, end, duration].every(Number.isFinite) && start >= 0 && end <= duration && end - start >= 0.1;
}
export const phaseAt = (t, start, end) => clamp((t - start) / (end - start), 0, 1);
export const timeAt = (fraction, start, end) => start + clamp(fraction, 0, 1) * (end - start);

// Illustrative phase boundaries, scaled to the selected leg's modeled toe-off.
export function phases(config) {
  const t = timingFor(config),
    toeOff = t.affected,
    otherContact = 1 - t.oppositeOffset;
  const otherOff = t.opposite - t.oppositeOffset;
  const bounds = [
    0,
    0.02,
    otherOff,
    (otherOff + otherContact) / 2,
    otherContact,
    toeOff,
    toeOff + (1 - toeOff) / 3,
    toeOff + (2 * (1 - toeOff)) / 3,
    1,
  ];
  return {
    index(f) {
      return f >= 1 ? 0 : bounds.findIndex((v) => v > f) - 1;
    },
    middle(i) {
      return i === 0 ? 0 : (bounds[i] + bounds[i + 1]) / 2;
    },
  };
}

export function detailConfig(config) {
  return normalize({
    ...config,
    mode: 'detail',
    detail: config.mode === 'detail' ? config.detail : fromPreset(config),
  });
}

// Use the observed side explicitly. No score for poor visibility or for unmodeled causes.
const map = {
  circumduction: ['circumduction', 'swing'],
  knee_hyperextension: ['kneeHyperextension', 'stance'],
  foot_drop: ['toeClearance', 'swing'],
  hip_hiking: ['hipHiking', 'swing'],
  upper_limb_flexion: ['elbowBend', 'both'],
};
export function previewMotion(config, report) {
  const next = detailConfig(config);
  const changes = [];
  for (const r of report.gait_deviations) {
    const mapping = map[r.pattern],
      level = grade(r.severity);
    if (!mapping || level == null || r.side !== config.side || (r.phase !== mapping[1] && r.phase !== 'both'))
      continue;
    const key = mapping[0],
      strength = [0, 35, 65, 100][level];
    if (next.detail[key] === strength) continue;
    changes.push(PATTERNS[r.pattern] + '　' + next.detail[key] + ' → ' + strength);
    next.detail[key] = strength;
  }
  return { next, changes };
}
