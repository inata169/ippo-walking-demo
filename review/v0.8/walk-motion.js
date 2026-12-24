// All profiles share the interval from P (model: selected) contact to the next.
// Angles and timing come from the source, never from the fitted clothing or shoe.
import { samplePose } from './gait.js';
import { sole } from './foot.js';
import { degrees } from './metrics.js';
import { otherLeg, sideLabels } from './sides.js';

const sides = ['right', 'left'];
const average = (a) => a.reduce((sum, v) => sum + v, 0) / a.length;
const diff = (a, b) => a.map((v, i) => v - b[i]);
const midpoint = (a, b) => a.map((v, i) => (v + b[i]) / 2);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v) => Math.max(0, Math.min(1, v));
const mae = (a, b) => average(a.map((v, i) => Math.abs(v - b[i])));
const profiles = new WeakMap();

function profile(speed, duration, events, knees, peaks, ankles) {
  const support = events[0] + events[2] - events[1];
  // Per-leg lateral displacement from the mean and height from the minimum.
  // Remove the step width, side sign and the constant shoe/marker offset.
  const path = ankles.flatMap((samples) => {
    const center = average(samples.map(([x]) => x));
    const base = Math.min(...samples.map(([, y]) => y));
    return samples.flatMap(([x, y]) => [x - center, y - base]);
  });
  return { speed, duration, support, seconds: (duration * support) / 100, events, knees, peaks, path };
}

export function measuredProfile(walk) {
  if (!profiles.has(walk)) {
    const ankles = [6, 30].map((j) => walk.frames.map((row) => [row[j + 1], row[j + 2]]));
    profiles.set(walk, profile(walk.speed, walk.duration, walk.events, walk.knees, walk.peaks, ankles));
  }
  return profiles.get(walk);
}

export function modelProfile(c) {
  if (profiles.has(c)) return profiles.get(c);
  const d = c.detail, duration = 120 / d.cadence;
  const legs = [c.side, otherLeg(c.side)];
  const knees = [[], []], ankles = [[], []], peaks = [-Infinity, -Infinity];
  for (let i = 0; i <= 1000; i++) {
    const pose = samplePose(c, i / 1000);
    legs.forEach((side, j) => {
      const l = pose[side], angle = degrees(l.kneeAngle);
      peaks[j] = Math.max(peaks[j], angle);
      if (i % 10 === 0) {
        knees[j].push(angle);
        ankles[j].push([(c.side === 'left' ? -1 : 1) * l.x * 1000, l.y * 1000]);
      }
    });
  }
  const speed = (d.leftStep + d.rightStep) / (100 * duration);
  const result = profile(speed, duration, [d.otherOff, d.otherContact, d.toeOff], knees, peaks, ankles);
  profiles.set(c, result);
  return result;
}

// Exploratory distance, not a medical score. Keep duration out of the distance
// because it is already reflected in speed. Compare the two legs in sync.
export function distance(a, b) {
  return Math.hypot(
    (a.speed - b.speed) / 0.4, (a.support - b.support) / 18,
    mae(a.knees[0], b.knees[0]) / 15, mae(a.knees[1], b.knees[1]) / 15,
    mae(a.path, b.path) / 30,
  );
}

export const measures = {
  speed: ['歩行速度', 'm/s', 2, (p) => p.speed],
  support: ['両脚支持率', '%', 1, (p) => p.support],
  seconds: ['両脚支持時間', '秒', 2, (p) => p.seconds],
  pKnee: [sideLabels.P + 'の最大膝屈曲', '°', 1, (p) => p.peaks[0]],
  nKnee: [sideLabels.N + 'の最大膝屈曲', '°', 1, (p) => p.peaks[1]],
  duration: ['1周期の時間', '秒', 2, (p) => p.duration],
  contact: [sideLabels.N + 'の接地時期', '%', 1, (p) => p.events[1]],
};

export function sortWalks(walks, current, key = 'near', descending = false) {
  const value = key === 'near' ? (p) => distance(current, p) : measures[key][3];
  const scores = new Map(walks.map((walk) => [walk, value(measuredProfile(walk))]));
  return [...walks].sort((a, b) =>
    (scores.get(a) - scores.get(b)) * (descending ? -1 : 1) || a.id - b.id);
}

export function supportAt(events, phase) {
  const [offN, icN, offP] = events.map((e) => e / 100);
  if (phase < offN || (phase >= icN && phase < offP) || phase >= 1) return 'both';
  return phase < icN ? 'P' : 'N';
}

// The MAT coordinates put P on the right. Restore the recorded P heel's
// anatomical side for the whole body, keeping phase and P/N channels intact.
// The user's selected leg only affects the synthetic model.
export function measuredPose(walk, phase) {
  const selected = walk.side;
  if (!sides.includes(selected)) throw Error('実測例のP側の左右を確認できません。');
  const f = clamp(phase), i = Math.min(99, Math.floor(f * 100)), t = f * 100 - i;
  const row = walk.frames[i], next = walk.frames[i + 1], sign = selected === 'right' ? 1 : -1;
  const value = (j) => lerp(row[j], next[j], t) / 1000;
  const point = (j) => [sign * value(3*j + 1), value(3*j + 2), value(3*j)];
  const [offN, icN, offP] = walk.events.map((e) => e / 100);
  const legs = {};
  for (const side of sides) {
    const affected = side === selected, j = affected ? 0 : 8;
    const hip = point(j), knee = point(j+1), [x, y, z] = point(j+2);
    const heel = point(j+3), toe = point(j+4);
    const shoulder = point(j+5), elbow = point(j+6), wrist = point(j+7);
    const arm = { upper: diff(elbow, shoulder), lower: diff(wrist, elbow) };
    const [dx, dy, dz] = diff(toe, heel);
    const pitch = Math.atan2(-dy, Math.hypot(dx, dz));
    const yaw = Math.atan2(dx, dz);
    const lift = affected ? offP : offN, land = affected ? 1 : icN;
    const contact = f < lift || f >= land;
    const kneeAngle = lerp(walk.knees[j/8][i], walk.knees[j/8][i+1], t) * Math.PI / 180;
    const leg = { side, affected, hip, knee, x, y, z, kneeAngle, shoulder, arm, contact,
      pitch, yaw, kneeYaw: yaw * 0.5, toeBend: -Math.max(0, pitch), roll: 0 };
    // Barefoot measurements do not locate the sole of the avatar's shoe.
    // Ease the shoe onto the floor at both event boundaries, keeping the
    // measured ankle's horizontal trajectory and the original event times.
    const depth = sole(leg).depth;
    const edge = clamp(Math.min(f - lift, land - f) / 0.04);
    leg.soleClearance = Math.max(0, y - depth) * edge * edge * (3 - 2 * edge);
    leg.y = depth + leg.soleClearance;
    legs[side] = leg;
  }
  const { left, right } = legs;
  const [x,y,z] = midpoint(left.hip, right.hip);
  const across = diff(left.hip, right.hip);
  const shoulders = diff(left.shoulder, right.shoulder);
  const trunk = diff(midpoint(left.shoulder, right.shoulder), [x,y,z]);
  const head = diff(point(16), [x,y,z]);
  return {
    ...legs, measured: true, hip: { x, y, z }, distance: f * walk.duration * walk.speed,
    pelvicRoll: Math.atan2(across[1], Math.hypot(across[0], across[2])),
    pelvicYaw: Math.atan2(-across[2], across[0]), pelvicPitch: 0,
    forwardLean: Math.atan2(trunk[2], trunk[1]), lean: Math.atan2(trunk[0], trunk[1]),
    chestYaw: Math.atan2(-shoulders[2], shoulders[0]),
    event: { lean: Math.atan2(head[2], head[1]) },
  };
}
