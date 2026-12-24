import test from 'node:test';
import assert from 'node:assert/strict';
import { config, encode, decode, presets } from './settings.js';
import { encodeSettings as saveV05 } from '../v0.5/settings.js';
import { encodeSettings as saveV06 } from '../v0.6/settings.js';
import { samplePose, rig } from './gait.js';
import { events, stages, videoCycle } from './events.js';
import { marker, pads, shoePosition, sole, solePoint } from './foot.js';
import { syncMap } from './video.js';

const sides = ['left', 'right'];
const near = (a, b, tolerance = 1e-8) =>
  assert.ok(Math.abs(a - b) <= tolerance, `${a} vs ${b} (±${tolerance})`);
const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const points = (leg) => [leg.hip, leg.knee, marker(leg, 'ankle'), marker(leg, 'toe'), marker(leg, 'heel')];
const cases = [
  ...presets,
  [
    'combined',
    {
      toeClearance: 100,
      hipHiking: 100,
      circumduction: 100,
      stiffKnee: 100,
      footRoll: 100,
      footYaw: 30,
      hipTurn: -20,
      kneeHyperextension: 100,
      otherOff: 4,
      otherContact: 34,
      toeOff: 44,
      rightStep: 52,
      leftStep: 20,
    },
  ],
  [
    'long stance',
    {
      otherOff: 24,
      otherContact: 62,
      toeOff: 82,
      footRoll: -100,
      contactPitch: 20,
      rightStep: 20,
      leftStep: 52,
      kneeStart: -50,
      kneeRate: 50,
    },
  ],
];

test('both legs preserve segment lengths and all sole edges stay above ground', () => {
  for (const [, detail] of cases)
    for (const side of sides) {
      const c = config(detail, side, true);
      for (let i = 0; i <= 500; i++) {
        const pose = samplePose(c, i / 500);
        assert.ok(pose.left.contact || pose.right.contact);
        for (const key of sides) {
          const l = pose[key];
          near(distance(l.hip, l.knee), rig.thigh, 0.0001);
          near(distance(l.knee, marker(l, 'ankle')), rig.shin, 0.0001);
          near(shoePosition(l), l.y);
          let depth = Infinity;
          for (const { z, width } of pads)
            for (const x of [-width, width]) {
              depth = Math.min(depth, l.y + solePoint(l, x, z)[1]);
            }
          near(l.soleClearance, depth);
          assert.ok(depth >= -0.001);
          if (l.contact) near(depth, 0, 0.001);
          else near(l.rawClearance + l.correction, depth);
          near(l.toeHeight, marker(l, 'toe')[1]);
          assert.ok(l.toeEdge <= l.toeHeight + 1e-8);
          assert.ok(Number.isFinite(l.kneeAngle) && Number.isFinite(l.dorsiflex));
        }
      }
    }
});

test('the planted point does not slide as pitch changes, excluding pivot transfers', () => {
  for (const [, detail] of cases) {
    const c = config(detail);
    let slide = 0;
    let last;
    for (let i = 0; i < 501; i++) {
      const l = samplePose(c, (events(c).toeOff * i) / 501).right;
      const { pad } = sole(l);
      const [x, , z] = solePoint(l, l.roll > 0 ? -pad.width : pad.width, pad.z);
      if (last?.pad === pad) slide += Math.hypot(last.x - x, last.z - z);
      last = { pad, x, z };
    }
    assert.ok(slide <= 0.003, `slide: ${slide} m`);
  }
});

test('switching the selected side mirrors positions and preserves angles', () => {
  for (const [, detail] of cases) {
    const r = config(detail, 'right', true);
    const l = config({ ...detail, leftStep: r.detail.rightStep, rightStep: r.detail.leftStep }, 'left', true);
    for (let i = 0; i < 100; i++) {
      const a = samplePose(r, i / 100);
      const b = samplePose(l, i / 100);
      near(a.cane.x, -b.cane.x);
      near(a.pelvicRoll, -b.pelvicRoll);
      for (const [first, second] of [
        [a.left, b.right],
        [a.right, b.left],
      ]) {
        near(first.kneeAngle, second.kneeAngle);
        const mirrored = points(second);
        points(first).forEach(([x, y, z], j) => near(distance([-x, y, z], mirrored[j]), 0));
      }
    }
  }
});

test('8 phases share the same contact events as the legs', () => {
  for (const [, detail] of cases) {
    const c = config(detail);
    const { otherOff, otherContact, toeOff } = events(c);
    const phases = stages(c);
    assert.equal(phases.length, 8);
    near(phases[2].start, otherOff);
    near(phases[4].start, otherContact);
    near(phases[5].start, toeOff);
    near(phases[7].end, 1);
    phases.forEach(({ start, end, at }, i) => {
      assert.ok(start <= at && at < end);
      if (i > 0) near(phases[i - 1].end, start);
    });
    for (const [t, right, left] of [
      [otherOff / 2, true, true],
      [(otherOff + otherContact) / 2, true, false],
      [(otherContact + toeOff) / 2, true, true],
      [(toeOff + 1) / 2, false, true],
    ]) {
      const p = samplePose(c, t);
      assert.equal(p.right.contact, right);
      assert.equal(p.left.contact, left);
    }
  }
});

test('footprints preserve left and right step lengths when event times change', () => {
  for (const [otherOff, otherContact, toeOff] of [
    [4, 34, 47],
    [12, 50, 62],
    [24, 62, 82],
  ]) {
    const c = config({ otherOff, otherContact, toeOff, leftStep: 46, rightStep: 26 });
    const t = events(c);
    const right = samplePose(c, t.toeOff / 2).right.z;
    const left = samplePose(c, (t.otherContact + 1 + t.otherOff) / 2).left.z;
    const next = samplePose(c, 1 + t.toeOff / 2).right.z;
    near(left - right, 0.46);
    near(next - left, 0.26);
  }
});

test('seeking a full cycle ahead adds one stride with no extra pose', () => {
  for (const [, detail] of cases) {
    const c = config(detail);
    const stride = (c.detail.leftStep + c.detail.rightStep) / 100;
    for (const t of [0, 0.181, 0.813]) {
      const a = samplePose(c, t);
      const b = samplePose(c, t + 1);
      for (const side of sides) {
        const next = points(b[side]);
        points(a[side]).forEach(([x, y, z], i) => near(distance([x, y, z + stride], next[i]), 0, 1e-6));
      }
    }
  }
});

test('no positional jumps immediately before and after contact or toe-off', () => {
  for (const [name, detail] of cases) {
    const c = config(detail);
    for (const t of [0, ...Object.values(events(c)), 1]) {
      const a = samplePose(c, t - 1e-7);
      const b = samplePose(c, t + 1e-7);
      for (const side of sides) {
        const after = points(b[side]);
        points(a[side]).forEach((p, i) =>
          assert.ok(
            distance(p, after[i]) < 0.001,
            `${name} at ${t}, ${side} point ${i}, jump ${distance(p, after[i])} m`,
          ),
        );
      }
    }
  }
});

test('swing stays over its own track without suppressing sway or deliberate circumduction', () => {
  const span = (values) => Math.max(...values) - Math.min(...values);
  for (const side of sides) {
    const c = config({}, side);
    const poses = Array.from({ length: 381 }, (_, i) => samplePose(c, 0.62 + i / 1000));
    assert.ok(span(poses.map((p) => p.hip.x)) > 0.015);
    assert.ok(span(poses.map((p) => p[side].x)) < 1e-6);
    assert.ok(span(poses.map((p) => p[side].knee[0])) < 0.01);
    assert.ok(span(poses.map((p) => p.left.knee[0] - p.right.knee[0])) < 0.005);
    const out = samplePose(config({ circumduction: 75 }, side), 0.81)[side];
    assert.ok((side === 'right' ? -1 : 1) * (out.x - poses[190][side].x) > 0.055);
  }
});

test('the knee settles without a sharp pullback across heel, flat and toe-down landings', () => {
  for (const side of sides) {
    for (const [detail, maxPullback, maxSecondDiff] of [
      [{}, 0.003, 0.000055],
      [{ contactPitch: 0 }, 0.003, 0.000055],
      [presets[1][1], 0.01, 0.00014],
    ]) {
      const c = config(detail, side);
      let peak = -Infinity,
        lastHeight,
        lastZ,
        lastStep;
      // Sample at 0.1% of a stride from late swing into double support.
      for (let i = 0; i <= 240; i++) {
        const pose = samplePose(c, 0.88 + i / 1000);
        const z = pose[side].knee[2];
        peak = Math.max(peak, z);
        assert.ok(peak - z < maxPullback, 'knee retreat in ground coordinates');
        if (i > 0) {
          assert.ok(Math.abs(pose.hip.y - lastHeight) < 0.0003, 'pelvic height change');
          const step = z - lastZ;
          if (i > 1) assert.ok(Math.abs(step - lastStep) < maxSecondDiff, 'knee velocity change');
          lastStep = step;
        }
        lastHeight = pose.hip.y;
        lastZ = z;
      }
    }
  }
});

test('swing and stance controls change distinct visible features', () => {
  const leg = (d, t = 0.81) => samplePose(config(d), t).right;
  const neutral = leg({});
  const raised = leg({ hipHiking: 75 });
  near(raised.kneeAngle, neutral.kneeAngle, 1e-4);
  assert.ok(raised.toeHeight > neutral.toeHeight + 0.01);
  assert.ok(leg({ stiffKnee: 75 }).kneeAngle < neutral.kneeAngle - 0.1);
  assert.ok(leg({ circumduction: 75 }).x < neutral.x - 0.04);
  assert.ok(leg({ toeClearance: 65 }).toeHeight < neutral.toeHeight);
  assert.ok(leg({ kneeHyperextension: 100 }, 0.31).kneeAngle < 0);
  assert.equal(leg({}, 0).contactName, 'かかと');
  assert.equal(leg({ contactPitch: 10, footRoll: 70 }, 0).contactName, '外側縁');
});

test('motion-only settings round trip and reject out-of-range, incomplete or ill-ordered data', () => {
  const c = config({ rightStep: 39, toeOff: 68, footRoll: -45 }, 'left', true);
  const text = encode(c, 0.82);
  assert.deepEqual(decode(text), { config: c, fraction: 0.82 });
  assert.ok(!text.includes('observations') && !text.includes('feelings'));
  for (const mutate of [
    (r) => {
      r.config.detail.rightStep = 200;
    },
    (r) => {
      r.config.detail.otherContact = 60;
      r.config.detail.toeOff = 59;
    },
    (r) => {
      delete r.config.detail.hipHiking;
    },
    (r) => {
      r.config.side = 'unknown';
    },
    (r) => {
      r.phase = -1;
    },
    (r) => {
      r.format = 'ippo-gait-analysis';
    },
    (r) => {
      r.version = 17;
    },
  ]) {
    const data = JSON.parse(text);
    mutate(data);
    assert.throws(() => decode(JSON.stringify(data)));
  }
});

test('vaulting starts before push-off and preserves the planted forefoot on both sides', () => {
  for (const side of sides) {
    const other = side === 'left' ? 'right' : 'left';
    for (const d of [{}, { otherContact: 39, toeOff: 53 }, { otherContact: 62, toeOff: 65, otherOff: 24 }]) {
      const base = config(d, side);
      const raised = config({ ...d, vaulting: 100 }, side);
      const { toeOff } = events(base);
      let travel = 0, previous;
      for (let i = 0; i <= 500; i++) {
        const t = toeOff + (1 - toeOff) * i / 500;
        const p = samplePose(raised, t), foot = p[other];
        assert.ok(foot.contact);
        if (foot.pitch <= 0) continue;
        const point = marker(foot, 'toe');
        near(point[1], 0, 1e-6);
        if (previous) travel += distance(point, previous);
        previous = point;
      }
      assert.ok(previous && travel < 0.003, 'forefoot travel: ' + travel);
      for (const t of [0, 0.12, toeOff - 0.01, toeOff, 1, 1.04])
        assert.deepEqual(samplePose(raised, t), samplePose(base, t));
      const t = (1 + toeOff) / 2;
      const a = samplePose(base, t), b = samplePose(raised, t);
      assert.ok(b.hip.y > a.hip.y && b[side].toeHeight > a[side].toeHeight);
      near(a.pelvicRoll, b.pelvicRoll);
      near(a[side].x, b[side].x);
      if (!d.toeOff) {
        near(marker(a[other], 'heel')[1], 0);
        assert.ok(marker(b[other], 'heel')[1] > 0.05);
      }
    }
  }
});

test('version 3 settings restore original motion and version 4 requires vaulting', () => {
  const c = config({ vaulting: 75 });
  const data = JSON.parse(encode(c, 0.81));
  assert.equal(decode(JSON.stringify(data)).config.detail.vaulting, 75);
  delete data.config.detail.vaulting;
  assert.throws(() => decode(JSON.stringify(data)));
  data.version = 3;
  assert.deepEqual(decode(JSON.stringify(data)).config, config());
});

test('legacy motion files from the original v0.5 and v0.6 encoders remain readable', () => {
  for (const save of [saveV05, saveV06]) {
    const original = { mode: 'detail', side: 'left', cane: false, detail: { stepLength: 36, hipHiking: 60 } };
    const result = decode(save(original, 2.25, null, true));
    near(result.fraction, 0.25);
    assert.equal(result.legacy.config.side, 'left');
    assert.equal(result.config.detail.hipHiking, 60);
    assert.equal(result.config.detail.rightStep, 36);
    assert.equal(result.config.detail.leftStep, 36);
  }
});

test('video synchronization maps both ways with optional intermediate contacts', () => {
  const e = { otherOff: 0.1, otherContact: 0.5, toeOff: 0.6 };
  const straight = syncMap([1, null, null, null, 4], e);
  near(straight.duration, 3);
  near(straight.at(0.5).value, 2.5);
  const split = syncMap([1, 1.5, 2.6, 3.5, 4], e);
  near(split.at(0.6).value, 3.5);
  near(split.fraction(2.6), 0.5);
  for (let i = 0; i <= 100; i++) near(split.fraction(split.at(i / 100).value), i / 100);
  assert.equal(syncMap([1, 3, 2, null, 4], e), null);
  assert.equal(syncMap([1, null, null, null, 1.01], e), null);
});

test('video anchored at the other leg preserves asymmetric event order and inverts seeks', () => {
  const c = config({ otherOff: 13, otherContact: 37, toeOff: 57 });
  const movie = videoCycle(c, 'left');
  near(movie.events.otherOff, 0.2);
  near(movie.events.otherContact, 0.63);
  near(movie.events.toeOff, 0.76);
  near(movie.toVideo(0.37), 0);
  for (let i = 0; i < 100; i++) {
    near(movie.toModel(movie.toVideo(i / 100)), i / 100);
    near(videoCycle(c, 'selected').toVideo(i / 100), i / 100);
  }
});

test('foot progression and knee plane are independently adjustable', () => {
  const base = samplePose(config(), 0.81).right;
  const yaw = samplePose(config({ footYaw: 20 }), 0.81).right;
  const hip = samplePose(config({ hipTurn: 20 }), 0.81).right;
  near(distance(base.knee, yaw.knee), 0);
  assert.ok(marker(yaw, 'toe')[0] < marker(base, 'toe')[0] - 0.04);
  assert.ok(hip.knee[0] < base.knee[0] - 0.04);
  near(hip.yaw, 0);
});

test('the trailing footprint no longer jerks the supporting knee as a long step begins', () => {
  const c = config({
    leftStep: 52,
    rightStep: 52,
    otherContact: 58,
    toeOff: 80,
    footRoll: 60,
    kneeHyperextension: 90,
  });
  let p = samplePose(c, 0.8);
  for (let i = 801; i <= 900; i++) {
    const next = samplePose(c, i / 1000);
    for (const side of sides) assert.ok(distance(p[side].knee, next[side].knee) < 0.014);
    p = next;
  }
});

test('avoid IK branch flips with asymmetric support and large steps', () => {
  for (const detail of [
    { otherOff: 20, otherContact: 34, toeOff: 82, contactPitch: 20, kneeHyperextension: 100 },
    { otherContact: 58, toeOff: 80, footRoll: 60, kneeHyperextension: 90 },
  ]) {
    const c = config({ leftStep: 52, rightStep: 52, ...detail });
    let prev = samplePose(c, 0).right;
    for (let i = 1; i <= 10000; i++) {
      const next = samplePose(c, i / 10000).right;
      assert.ok(distance(prev.knee, next.knee) < 0.012);
      prev = next;
    }
  }
});

import { exportCycle, moments } from './metrics.js';
import { RESEARCH } from './research.js';
import { researchCycle } from './research-cycle.js';
import { samplePose as sampleLegacy } from '../v0.6/gait.js';
test('the research chart uses the matching knee and its own contact on either side', () => {
  for (const side of sides) {
    const c = config({ otherContact: 39, toeOff: 56, stiffKnee: 75, leftStep: 34, rightStep: 27 }, side);
    for (const [group, leg, start] of [
      ['paretic', side, 0],
      ['nonparetic', side === 'left' ? 'right' : 'left', 0.39],
    ]) {
      const cycle = researchCycle(c, group);
      assert.equal(cycle.leg, leg);
      near(cycle.start, start);
      near(cycle.toChart(start), 0);
      near(cycle.toModel(0), start);
      near(cycle.toModel(1), start || 1);
      const data = cycle.current(), old = cycle.legacy();
      for (let i = 0; i <= 200; i++) {
        const f = i / 200, model = cycle.toModel(f);
        if (i < 200) near(cycle.toChart(model), f);
        near(data[i], samplePose(c, model)[leg].kneeAngle * 180 / Math.PI);
        near(old[i], sampleLegacy({ side, level: 0 }, f + (start ? 0.5 : 0))[leg].kneeAngle * 180 / Math.PI);
      }
    }
  }
});
test('the baseline clears the floor through swing and toe drop responds to pelvic elevation', () => {
  for (let i = 1; i < 100; i++) {
    assert.ok(samplePose(config(), 0.62 + (0.38 * i) / 100).right.soleClearance > 0);
  }
  const d = presets[1][1];
  const before = samplePose(config(d), 0.81).right;
  const after = samplePose(config({ ...d, hipHiking: 75 }), 0.81).right;
  assert.ok(before.touch && !before.contact);
  assert.ok(after.toeHeight - before.toeHeight > 0.015);
  assert.ok(Math.abs(before.kneeAngle - after.kneeAngle) < 0.01);
  const stops = moments(config(d));
  assert.ok(stops.off < 0.62 && stops.peak > 0.62 && stops.low > stops.peak);
});
test('cohort and cycle output have the expected shape and no nonfinite numbers', () => {
  const rows = exportCycle(config()).split('\r\n');
  assert.equal(rows.length, 403);
  assert.ok(rows.every((row) => row.split(',').length === 16 && !/NaN|Infinity/.test(row)));
  for (const group of [RESEARCH.paretic, RESEARCH.nonparetic]) {
    for (const data of Object.values(group)) {
      assert.equal(data.n, 50);
      assert.equal(data.median.length, 101);
      data.median.forEach((v, i) => assert.ok(data.q1[i] <= v && v <= data.q3[i]));
    }
  }
});
