// Educational kinematics in metres and radians. +X is the person's left.
// Each sample is seekable; analytic events and anchors do not use frame history.
import { kneeBetween } from '../v0.6/gait.js';
import { supportFor } from '../v0.6/support.js';
import { events, timingFor } from './events.js';
import { sole, rollForward, marker, turn } from './foot.js';
export { timingFor };
export { caneElbowBetween, groundAt } from '../v0.6/gait.js';

export const rig = { thigh: 0.465, shin: 0.455, halfHip: 0.093 };
const { thigh: A, shin: B, halfHip } = rig;
const { sin, cos, sqrt, min, max, acos, hypot, PI } = Math;
const rad = PI / 180,
  sign = (side) => (side === 'right' ? -1 : 1);
const clamp = (t) => min(1, max(0, t));
const smooth = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const mix = (a, b, t) => a + (b - a) * t;
const envelope = (t) => sin(PI * clamp(t)) ** 2;
const length = (k) => sqrt(A * A + B * B + 2 * A * B * cos(k));
const phase = (t) => t - Math.floor(t);
const height = (l, len) =>
  l.y + sqrt(max(0, len ** 2 - (l.hip[0] - l.x) ** 2 - (l.hip[2] - l.z) ** 2)) - l.dy;
const coord = (l) => [l.x, l.y, l.z];

// Cubic Hermite interpolation, monotone within each interval, zero endpoint slopes.
function curve(t, points) {
  const slope = (i) => {
    if (i === 0 || i === points.length - 1) return 0;
    const [x, a] = points[i - 1],
      [y, b] = points[i],
      [z, c] = points[i + 1];
    const l = (b - a) / (y - x),
      r = (c - b) / (z - y);
    return l * r > 0 ? (2 * l * r) / (l + r) : 0;
  };
  for (let i = 1; i < points.length; i++) {
    const [x, a] = points[i - 1],
      [y, b] = points[i];
    if (t <= y) {
      const u = clamp((t - x) / (y - x));
      return mix(a, b, smooth(u)) + (y - x) * u * (1 - u) * ((1 - u) * slope(i - 1) - u * slope(i));
    }
  }
  return points.at(-1)[1];
}

function legAt(c, cycles, side, timing, stride) {
  const d = c.detail,
    affected = c.side === side,
    s = sign(side);
  const t = cycles + (affected ? 0 : timing.oppositeOffset);
  const f = phase(t),
    stance = affected ? timing.affected : timing.opposite;
  const contact = f < stance,
    u = contact ? f / stance : (f - stance) / (1 - stance);
  // The flat-foot reference for each landing is independent of stance times.
  const firstStep = d[c.side + 'Step'] / 100;
  const anchor =
    (Math.floor(t) - (affected ? 0 : 1)) * stride + firstStep / 2 + (affected ? 0 : stride - firstStep);
  const v = contact ? u : u < 0.5 ? 1 : 0;
  const initial = affected ? d.contactPitch : -12;
  const stiffness = affected ? d.stiffKnee / 100 : 0;
  const pitch = rad * (initial * (1 - smooth(v / 0.19)) + (31 - 15 * stiffness) * smooth((v - 0.67) / 0.33));
  const yaw = affected ? s * rad * d.footYaw : 0;
  const kneeYaw = affected ? s * rad * d.hipTurn : 0;
  const l = {
    side,
    affected,
    phase: f,
    stance,
    contact,
    u,
    pitch,
    yaw,
    kneeYaw,
    roll: affected ? (-s * rad * 12 * d.footRoll) / 100 : 0,
    toeBend: -max(0, pitch),
    x: s * 0.105,
    z: anchor + (!contact && u >= 0.5 ? stride : 0),
    anchor,
    stiffness,
  };
  const [dx, dz] = turn(0, rollForward(l), yaw);
  l.x += dx;
  l.z += dz;
  l.y = sole(l).depth;
  return l;
}

function pelvis(c, cycles, legs, distance) {
  const d = c.detail,
    s = sign(c.side),
    l = legs[c.side],
    f = l.phase;
  const { otherOff, otherContact, toeOff } = events(c);
  const t = cycles * PI * 2;
  const roll = s * (rad * 1.2 * sin(t) + ((rad * 8 * d.hipHiking) / 100) * (l.contact ? 0 : envelope(l.u)));
  const yaw = -s * rad * 4 * cos(t);
  // At the second landing, centre the pelvis between the two footprints.
  // A smooth timing shift maintains forward progress across cycle boundaries.
  const offset = ((0.5 - otherContact) * (d.leftStep + d.rightStep)) / 100;
  const shift = offset * smooth(f < otherContact ? f / otherContact : (1 - f) / (1 - otherContact));
  const hip = {
    x: ((s * d.sway) / 1000) * cos(t - PI * toeOff),
    z: distance + shift + (d.advance / 1000) * cos(t - 2 * PI * toeOff),
  };
  for (const leg of Object.values(legs)) {
    const w = sign(leg.side) * halfHip;
    leg.dy = w * sin(roll);
    leg.hip = [hip.x + w * cos(roll) * cos(yaw), 0, hip.z - w * cos(roll) * sin(yaw)];
  }
  const supporting = Object.values(legs).filter((leg) => leg.contact);
  const hyper = envelope((f - otherOff) / (otherContact - otherOff));
  let cap = Infinity;
  // Both feet may impose different maximum hip heights in double support.
  // Preserve the two planted feet; retain the residual for inspection.
  // Anticipate landing and release toe-off continuously. Instantly adding
  // a reach limit at contact makes the opposite knee jump during scrubbing.
  for (const leg of Object.values(legs)) {
    if (leg.contact) continue;
    const edge = min(leg.u, 1 - leg.u);
    if (edge < 0.45)
      cap = min(
        cap,
        height(leg, A + B) + (0.28 * smooth(edge / 0.43) ** 2) / (1 - smooth((edge - 0.31) / 0.14)),
      );
  }
  // Only cross through extension when the pelvis can actually reach
  // the straight-leg pose. Otherwise an IK branch flip snaps the knee.
  let goal = 0,
    total = 0,
    extension = 0;
  for (const leg of supporting) {
    const v = leg.u;
    const base = curve(v, [
      [0, 9],
      [0.17, 17],
      [0.54, 6],
      [0.76, 8],
      [1, 40 - 17 * leg.stiffness],
    ]);
    const straight = height(leg, A + B);
    if (leg.affected) extension = (hyper * smooth((cap - straight) / 0.14) * d.kneeHyperextension) / 100;
    leg.targetKnee = rad * (base - (leg.affected ? (base + 11) * extension : 0));
    const weight = smooth(v / 0.2) * smooth((1 - v) / 0.2);
    goal += weight * height(leg, length(leg.targetKnee));
    total += weight;
    cap = min(cap, straight);
  }
  const target = goal / total;
  const ease = 0.005 * (1 - smooth(extension / 0.19));
  const gap = target - cap;
  const margin = ease ? max(0, ease - Math.abs(gap)) ** 2 / (4 * ease) : 0;
  hip.y = min(target, cap) - margin - 0.001 * clamp(ease / 0.005) * smooth(gap / 0.004);
  for (const leg of Object.values(legs)) leg.hip[1] = hip.y + leg.dy;
  return {
    hip,
    pelvicRoll: roll,
    pelvicYaw: yaw,
    pelvicPitch: rad * (6 + d.pelvis + cos(2 * t)),
    pelvisCorrection: max(0, target - hip.y),
  };
}

function inverse(l, bend = 1) {
  const [dx, dz] = turn(l.x - l.hip[0], l.z - l.hip[2], -l.kneeYaw);
  const local = kneeBetween([0, 0, 0], [dx, l.y - l.hip[1], dz], A, B, bend);
  const [x, z] = turn(local[0], local[2], l.kneeYaw);
  l.knee = [l.hip[0] + x, l.hip[1] + local[1], l.hip[2] + z];
  const dist = hypot(...coord(l).map((n, i) => n - l.hip[i]));
  l.kneeAngle = bend * acos(max(-1, min(1, (dist ** 2 - A ** 2 - B ** 2) / (2 * A * B))));
}

// The two segments rotate independently of the world's foot height.
// Only the ends of swing blend back into the fixed footprint constraints.
function swing(l, d) {
  const u = l.u,
    e = envelope(u),
    q = l.stiffness;
  const shift = l.affected ? d.kneeStart / 100 : 0,
    rate = l.affected ? d.kneeRate / 100 : 0;
  const k = u + u * (1 - u) * (-shift + 0.9 * rate * (1 - 2 * u));
  const flex =
    rad *
    curve(k, [
      [0, 39 - 18 * q],
      [0.28, 61 - 30 * q],
      [0.52, 49 - 26 * q],
      [0.76, 27 - 13 * q],
      [1, 9],
    ]);
  const thigh =
    rad *
    curve(u, [
      [0, 3],
      [0.26, 17 - 5 * q],
      [0.55, 25 - 8 * q],
      [0.75, 24 - 7 * q],
      [1, 14],
    ]);
  const shank = flex - thigh;
  const lateral = sign(l.side) * rad * (l.affected ? d.circumduction * 0.085 : 0) * e;
  const down = A * cos(thigh) + B * cos(shank);
  const [dx, dz] = turn(down * sin(lateral), A * sin(thigh) - B * sin(shank), l.kneeYaw);
  const ankle = [l.hip[0] + dx, l.hip[1] - down * cos(lateral), l.hip[2] + dz];
  // Relative dorsiflexion in the sagittal plane. Keep the added drop separate
  // from the knee trajectory and preserve the pre-correction clearance.
  const dorsiflex =
    rad *
    curve(u, [
      [0, 0],
      [0.22, 5],
      [0.5, 10],
      [0.75, 5],
      [1, 3],
    ]);
  const drop = l.affected ? ((rad * 17 * d.toeClearance) / 100) * e : 0;
  const w = smooth(u / 0.25) * smooth((1 - u) / 0.31);
  l.pitch = mix(l.pitch, shank - dorsiflex + drop, w);
  l.toeBend = mix(l.toeBend, 0, w);
  l.x = mix(l.x, ankle[0], w);
  // Smoothly leave the toe pivot and settle onto the new contact.
  l.y = mix(l.y, ankle[1], w) + 0.018 * envelope(u / 0.25) + 0.011 * envelope((1 - u) / 0.31);
  l.z = mix(l.z, ankle[2], w);
  l.requestedKnee = flex;
  const depth = sole(l).depth;
  l.rawClearance = l.y - depth;
  const reachable = height(l, A + B);
  const edge = smooth(min(u, 1 - u) / 0.11);
  const need = l.hip[1] - l.dy - reachable;
  // Leave a small, smoothly introduced flexion margin at full extension.
  const margin = 0.005 * edge;
  const lift = max(0, need) + (margin ? max(0, margin - Math.abs(need)) ** 2 / (4 * margin) : 0);
  l.correction = max(0, -l.rawClearance, lift);
  l.y += l.correction;
  if (w === 1 && l.correction === 0) {
    const [x, z] = turn(A * cos(thigh) * sin(lateral), A * sin(thigh), l.kneeYaw);
    l.knee = [l.hip[0] + x, l.hip[1] - A * cos(thigh) * cos(lateral), l.hip[2] + z];
    l.kneeAngle = flex;
  } else inverse(l);
}

export function samplePose(c, cycles) {
  const d = c.detail,
    timing = timingFor(c),
    stride = (d.leftStep + d.rightStep) / 100;
  const distance = stride * cycles;
  const legs = {
    left: legAt(c, cycles, 'left', timing, stride),
    right: legAt(c, cycles, 'right', timing, stride),
  };
  const body = pelvis(c, cycles, legs, distance);
  for (const l of Object.values(legs)) {
    if (l.contact) {
      inverse(l, l.targetKnee < 0 ? -1 : 1);
      l.correction = 0;
      l.rawClearance = 0;
    } else swing(l, d);
    const { depth, toeDepth, pad } = sole(l);
    l.soleClearance = l.y - depth;
    l.toeEdge = l.y - toeDepth;
    l.toeHeight = marker(l, 'toe')[1];
    l.touch = l.soleClearance < 0.0005;
    l.contactName = !l.touch
      ? '空中'
      : Math.abs(l.pitch) < 0.002 && Math.abs(l.roll) < 0.002
        ? '足裏'
        : Math.abs(l.roll) > 0.04
          ? d.footRoll > 0
            ? '外側縁'
            : '内側縁'
          : pad.z < 0
            ? 'かかと'
            : '前足部';
    const [, forward] = turn(l.knee[0] - l.x, l.knee[2] - l.z, -l.yaw);
    l.dorsiflex = Math.atan2(forward, l.knee[1] - l.y) - l.pitch;
  }
  const a = legs[c.side],
    s = sign(c.side),
    clock = cycles - d.caneTiming / 100;
  const cu = clamp((phase(clock) - timing.affected) / (1 - timing.affected));
  return {
    ...legs,
    ...body,
    distance,
    support: supportFor(legs),
    phase: 2 * PI * cycles,
    forwardLean: rad * (4 + d.chest + 1.5 * cos(4 * PI * cycles)),
    lean: a.contact ? ((s * rad * 10 * d.trunkLean) / 100) * envelope(a.u) : 0,
    event: { lean: 0, contact: !a.contact && a.touch },
    constrained: body.pelvisCorrection > 1e-7 || Object.values(legs).some((l) => l.correction > 1e-7),
    cane: {
      x: -s * 0.38,
      y: 0.052 * envelope(cu),
      z: d[c.side + 'Step'] / 200 + stride * (Math.floor(clock) + smooth(cu)) + 0.09,
      side: s === 1 ? 'right' : 'left',
      contact: c.cane && cu === 0,
    },
  };
}
