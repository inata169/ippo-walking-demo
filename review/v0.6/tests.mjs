import assert from 'node:assert/strict';
import { DEFAULT, DETAIL_FIELDS, normalize, periodFor, strideFor, PARAMETERS as P } from './patterns.js';
import { createState, enterDetail, changeDetail, saveA, toggleA } from './state.js';
import { samplePose, caneElbowBetween } from './gait.js';
import { encodeSettings, decodeSettings } from './settings.js';
import { OBSERVATION_PHASES, cycleAtPhase, phaseById } from './phases.js';

assert.equal(OBSERVATION_PHASES.length, 6);
assert.equal(new Set(OBSERVATION_PHASES.map((p) => p.id)).size, 6);
assert.ok(
  OBSERVATION_PHASES.every(
    (p, i, a) => p.position >= 0 && p.position < 1 && (!i || p.position > a[i - 1].position),
  ),
);
for (const p of OBSERVATION_PHASES) {
  assert.equal(phaseById(p.id), p);
  assert.ok(Math.abs(cycleAtPhase(2.47, p.id) - (2 + p.position)) < 1e-10);
  for (const side of ['left', 'right']) {
    const pose = samplePose(normalize({ ...DEFAULT, side }), p.position);
    assert.ok(Math.abs(pose[side].phase - p.position) < 1e-10);
  }
}
assert.throws(() => cycleAtPhase(0, 'unknown'));

for (const affectedSide of ['left', 'right']) {
  const pose = samplePose(normalize({ ...DEFAULT, side: affectedSide, cane: true }), 0.31);
  assert.ok(pose.right.x < 0 && pose.left.x > 0, 'anatomical right must be -X and left +X');
  assert.ok(pose.right.hip[0] < pose.left.hip[0]);
  assert.equal(pose.cane.side, affectedSide === 'right' ? 'left' : 'right');
  assert.equal(Math.sign(pose.cane.x), affectedSide === 'right' ? 1 : -1);
}
const shoulder = [-0.205, 1.255, 0],
  caneHand = [-0.38, 0.77, 0.08];
const caneElbow = caneElbowBetween(shoulder, caneHand);
assert.ok(caneElbow[2] < (shoulder[2] + caneHand[2]) / 2, 'cane elbow must flex posteriorly');
assert.ok(Math.abs(Math.hypot(...caneElbow.map((v, i) => v - shoulder[i])) - 0.29) < 1e-10);
assert.ok(Math.abs(Math.hypot(...caneElbow.map((v, i) => v - caneHand[i])) - 0.28) < 1e-10);

const s = createState();
s.cycles = 0.37;
enterDetail(s);
assert.equal(s.config.mode, 'detail');
assert.equal(s.config.detail.circumduction, 65);
assert.equal(s.config.detail.hipHiking, 0);
saveA(s);
changeDetail(s, 'hipHiking', 50);
assert.equal(s.a.detail.hipHiking, 0);
toggleA(s);
assert.equal(s.config.detail.hipHiking, 0);
toggleA(s);
assert.equal(s.config.detail.hipHiking, 50);
assert.equal(s.cycles, 0.37);
s.observationPhase = 'midSwing';
toggleA(s);
assert.equal(s.observationPhase, 'midSwing');
toggleA(s);
const decoded = decodeSettings(encodeSettings(s.config, s.cycles));
assert.deepEqual(decoded.config, s.config);
assert.ok(Math.abs(decoded.cycles - s.cycles) < 1e-10);
assert.throws(() => decodeSettings('not json'));
assert.throws(() => decodeSettings(encodeSettings(s.config, 0).replace('"version": 2', '"version": 99')));
const invalid = JSON.parse(encodeSettings(s.config, 0));
invalid.config.detail.cadence = 999;
assert.throws(() => decodeSettings(JSON.stringify(invalid)));
const extra = JSON.parse(encodeSettings(s.config, 0));
extra.config.patientName = 'not retained';
assert.equal(decodeSettings(JSON.stringify(extra)).config.patientName, undefined);

const all = Object.fromEntries(DETAIL_FIELDS.map((f) => [f.id, f.max]));
const configurations = [
  normalize(DEFAULT),
  s.config,
  ...['left', 'right'].map((side) => normalize({ ...DEFAULT, mode: 'detail', side, detail: all })),
];
let poses = 0;
for (const config of configurations)
  for (let i = 0; i < 16; i++) {
    const p = samplePose(config, i / 16);
    poses++;
    assert.ok(Math.abs(p.support.left + p.support.right - 1) < 1e-10);
    for (const side of ['left', 'right']) {
      const l = p[side];
      assert.ok(l.contact || p.support[side] === 0);
      assert.ok([l.x, l.y, l.z, l.roll, ...l.hip, ...l.knee].every(Number.isFinite));
      assert.ok(Math.abs(Math.hypot(...l.knee.map((v, j) => v - l.hip[j])) - P.legLength) < 1e-5);
      assert.ok(Math.abs(Math.hypot(...l.knee.map((v, j) => v - [l.x, l.y, l.z][j])) - P.legLength) < 1e-5);
      assert.ok(
        l.y - (0.063 + 0.203 * Math.abs(Math.sin(l.pitch)) + 0.075 * Math.abs(Math.sin(l.roll))) >= -1e-8,
      );
    }
  }
const faster = normalize({ ...s.config, detail: { ...s.config.detail, cadence: 80 } });
assert.equal(strideFor(faster), strideFor(s.config));
assert.ok(periodFor(faster) < periodFor(s.config));
console.log(
  'PASS: preset -> detail, A/B independence, JSON round-trip/rejection, independent cadence, anatomical laterality, cane-elbow flexion, ' +
    poses +
    ' representative poses.',
);

// Regressions for the reported controls: measure rendered joint geometry,
// not only the intended coefficients.
for (const side of ['left', 'right']) {
  let previousAngle = Infinity,
    previousClearance = Infinity,
    previousPitch = -Infinity,
    previousStance = Infinity;
  for (const amount of [0, 10, 20, 50, 100]) {
    const detail = normalize({ ...DEFAULT, side, mode: 'detail', detail: { kneeHyperextension: amount } });
    const knee = samplePose(detail, 0.31)[side];
    assert.ok(knee.kneeAngle < previousAngle - 0.001, 'knee must change across the full slider');
    previousAngle = knee.kneeAngle;
    if (amount === 10) assert.ok(knee.kneeAngle > 0, '10 must not suddenly hyperextend');
    const toe = samplePose({ ...detail, detail: { toeClearance: amount } }, 0.81)[side];
    assert.ok(toe.pitch > previousPitch, 'toe angle must increase');
    previousPitch = toe.pitch;
    assert.ok(toe.soleClearance < previousClearance, 'sole clearance must decrease');
    previousClearance = toe.soleClearance;
    const config = { ...detail, detail: { reducedSupport: amount } };
    const pose = samplePose(config, 0.2);
    assert.ok(pose[side].stance < previousStance);
    previousStance = pose[side].stance;
    const off = cycleAtPhase(0, 'footOff', config);
    assert.ok(!samplePose(config, off)[side].contact, 'foot off must follow configured stance');
    assert.ok(samplePose(config, off - 1e-6)[side].contact);
  }
}
let geometrySamples = 0,
  maxKneeStep = 0;
for (const side of ['left', 'right'])
  for (const amount of [0, 10, 20, 50, 100]) {
    const config = normalize({
      ...DEFAULT,
      side,
      mode: 'detail',
      detail: {
        kneeHyperextension: amount,
        toeClearance: amount,
        reducedSupport: amount,
        hipHiking: amount,
        footRoll: amount,
        stepLength: 40,
      },
    });
    let previous = samplePose(config, -0.001);
    for (let i = 0; i <= 1000; i++) {
      const pose = samplePose(config, i / 1000);
      geometrySamples++;
      assert.ok(pose.left.contact || pose.right.contact, 'walking must not develop a flight phase');
      for (const s of ['left', 'right']) {
        const l = pose[s],
          before = previous[s];
        for (const point of [l.hip, [l.x, l.y, l.z]])
          assert.ok(Math.abs(Math.hypot(...l.knee.map((v, j) => v - point[j])) - P.legLength) < 1e-6);
        assert.ok(l.soleClearance >= -1e-8, 'shoe must stay above ground');
        const jump = Math.hypot(...l.knee.map((v, j) => v - before.knee[j]));
        maxKneeStep = Math.max(maxKneeStep, jump);
        assert.ok(jump < 0.035, 'no discontinuous knee flip');
        if (l.contact && before.contact && l.phase > before.phase) {
          assert.ok(Math.abs(l.x - before.x) < 1e-10);
          assert.ok(Math.abs(l.z - before.z) < 1e-10);
        }
      }
      previous = pose;
    }
  }
console.log(
  `PASS: graded controls, adaptive phases, ${geometrySamples} geometry samples; maximum knee movement per 0.1% cycle: ${(maxKneeStep * 1000).toFixed(1)} mm.`,
);

// Neutral walking must not jerk at load acceptance (10% / 60%), or when
// the swinging foot crosses horizontal. Finite differences are per cycle,
// not clinical acceleration thresholds. Test finer steps to catch IK cusps.
const neutral = { mode: 'detail', detail: {} };
let peakHipSpeed = 0,
  peakHipAcceleration = 0,
  peakKneeAcceleration = 0;
for (const dt of [0.0002, 0.0001])
  for (let i = 0; i < 2000; i++) {
    const t = i / 2000,
      a = samplePose(neutral, t - dt),
      p = samplePose(neutral, t),
      b = samplePose(neutral, t + dt);
    for (const side of ['left', 'right']) {
      const acceleration = Math.hypot(
        ...p[side].knee.map((v, j) => (a[side].knee[j] - 2 * v + b[side].knee[j]) / (dt * dt)),
      );
      peakKneeAcceleration = Math.max(peakKneeAcceleration, acceleration);
      assert.ok(acceleration < 100, 'neutral knee trajectory must not develop a velocity cusp');
    }
    if ((t >= 0.05 && t <= 0.15) || (t >= 0.55 && t <= 0.65)) {
      const speed = Math.abs((b.hip.y - a.hip.y) / (2 * dt));
      const acceleration = Math.abs((b.hip.y - 2 * p.hip.y + a.hip.y) / (dt * dt));
      peakHipSpeed = Math.max(peakHipSpeed, speed);
      peakHipAcceleration = Math.max(peakHipAcceleration, acceleration);
      assert.ok(speed < 0.15, 'load acceptance must not abruptly drop the pelvis');
      assert.ok(acceleration < 3, 'load acceptance pelvis acceleration must remain gradual');
    }
  }
console.log('PASS: neutral gait continuity at two step sizes', {
  peakHipSpeed,
  peakHipAcceleration,
  peakKneeAcceleration,
});

// An observation is independent from all kinematic inputs.
const record = normalize({ ...DEFAULT, feelings: { ease: 1, endurance: 3, catching: 2, note: 'discard' } });
assert.deepEqual(record.feelings, { ease: 1, endurance: 3, catching: 2 });
assert.deepEqual(samplePose(record, 0.81), samplePose(DEFAULT, 0.81));
assert.deepEqual(decodeSettings(encodeSettings(record, 0.81)).config, record);
const old = JSON.parse(encodeSettings(record, 0.81));
old.version = 1;
old.config.detail.stepLength = 32;
delete old.config.detail.leftStep;
delete old.config.detail.rightStep;
delete old.config.detail.stiffKnee;
delete old.config.feelings;
assert.deepEqual(decodeSettings(JSON.stringify(old)).config, normalize(DEFAULT));
for (const side of ['left', 'right']) {
  let lastPeak = Infinity;
  for (let amount = 0; amount <= 100; amount += 5) {
    const c = normalize({ ...DEFAULT, mode: 'detail', side, detail: { stiffKnee: amount } });
    let peak = 0;
    for (let i = 620; i <= 1000; i++) {
      const l = samplePose(c, i / 1000)[side];
      peak = Math.max(peak, l.kneeAngle);
      assert.ok(l.soleClearance >= 0);
      assert.ok(Math.abs(Math.hypot(...l.knee.map((v, j) => v - l.hip[j])) - P.legLength) < 1e-6);
    }
    assert.ok(peak < lastPeak);
    lastPeak = peak;
    assert.deepEqual(samplePose(c, 0.31)[side], samplePose({ ...c, detail: {} }, 0.31)[side]);
  }
}
console.log('PASS: independent observations, legacy files, graded swing knee flexion on both sides.');

import { comparisonRows } from './observations.js';
import { FEELINGS } from './patterns.js';
const notes = {
  conditions: { floor: 2, cold: 1, other: 'discard' },
  phases: {
    footContact: { sole: 1, shoulder: 'discard' },
    midSwing: { leg: 1, fingers: 99 },
    unknown: { leg: 1 },
  },
};
const described = normalize({ ...record, observations: notes });
assert.deepEqual(described.observations, {
  conditions: { floor: 2, cold: 1 },
  phases: { footContact: { sole: 1 }, midSwing: { leg: 1 } },
});
assert.deepEqual(samplePose(described, 0.81), samplePose(record, 0.81));
assert.deepEqual(Object.keys(described.observations.phases), ['footContact', 'midSwing']);
const saved = encodeSettings(described, 0.81, 'midSwing');
assert.equal(decodeSettings(saved).sceneId, 'midSwing');
assert.deepEqual(decodeSettings(saved).config, described);
const motion = encodeSettings(described, 0.81, 'midSwing', true);
assert.doesNotMatch(motion, /feelings|observations|discard/);
assert.deepEqual(decodeSettings(motion).config, normalize(DEFAULT));
const legacy = JSON.parse(saved);
legacy.version = 1;
legacy.config.detail.stepLength = 32;
delete legacy.config.detail.leftStep;
delete legacy.config.detail.rightStep;
delete legacy.config.observations;
delete legacy.config.detail.shoulderRaise;
delete legacy.config.detail.elbowBend;
delete legacy.sceneId;
assert.deepEqual(decodeSettings(JSON.stringify(legacy)).config, record);
const next = normalize({ ...described, observations: { phases: { midSwing: { leg: 2 } } } });
const rows = comparisonRows(described, next, OBSERVATION_PHASES, FEELINGS);
assert.ok(rows.some((r) => r[0] === '足を前へ出す' && r[2] === 'ふわっと軽い' && r[3] === '重い'));
assert.ok(rows.some((r) => r[0] === '足を着く' && r[2] === 'かかと' && r[3] === '未選択'));
assert.deepEqual(
  OBSERVATION_PHASES.map((p) => p.id),
  Object.keys(
    normalize({
      observations: {
        phases: Object.fromEntries(OBSERVATION_PHASES.map((p) => [p.id, { leg: 1 }])),
      },
    }).observations.phases,
  ),
);
console.log('PASS: scene notes, comparison, motion-only export, old settings and whitelist.');

import { speedFor } from './patterns.js';
import { timingFor } from './gait.js';
import { EXAMPLES, clipEnd, moments } from './episode.js';
import { marker, shoePosition, solePoint, pads } from './shoe.js';
import { loadSlot, saveSlot, removeSlot, exportSlots, restoreSlots } from './slots.js';
import { encodeSettings as previousEncoder } from '../v0.5/settings.js';
const from05 = decodeSettings(
  previousEncoder({ ...record, mode: 'detail', detail: { stepLength: 38, cadence: 60 } }, 0.81, 'midSwing'),
);
assert.equal(from05.config.detail.leftStep, 38);
assert.equal(from05.config.detail.rightStep, 38);
assert.deepEqual(from05.config.feelings, record.feelings);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} differs from ${b}`);
let examined = 0;
for (const side of ['left', 'right']) {
  const other = side === 'left' ? 'right' : 'left';
  for (const reducedSupport of [0, 50, 100]) {
    const config = normalize({
      ...DEFAULT,
      mode: 'detail',
      side,
      detail: { leftStep: 43, rightStep: 40, cadence: 100, reducedSupport },
    });
    const timing = timingFor(config),
      stop = moments(timing.affected);
    const at = (u, example) => samplePose(config, 1 + timing.affected + u * (1 - timing.affected), example);
    near(speedFor(config), 2.49);
    for (const [time, leading] of [
      [0, side],
      [1 - timing.oppositeOffset, other],
    ]) {
      const p = samplePose(config, time);
      near(Math.abs(p.left.z - p.right.z), config.detail[leading + 'Step'] / 100);
    }
    const toe = (u, k) => marker(at(u, k)[side], 'toe');
    near(toe(0.46, 'catch')[2], toe(0.52, 'catch')[2]);
    assert.ok(toe(0.46, 'brush')[2] < toe(0.52, 'brush')[2]);
    near(toe(0.46, 'brush')[1], 0.001);
    assert.ok(toe(0.46, 'low')[1] > 0.001 && toe(0.46, 'low')[1] < toe(0.46, 'usual')[1]);
    assert.ok(at(0.84, 'trip').forwardLean > at(0.84, 'catch').forwardLean + 0.35);
    assert.equal(samplePose(config, stop.touch, 'trip').event.contact, true);
    for (const t of [0, 0.81, 1.25, clipEnd, 2.81])
      assert.deepEqual(samplePose(config, t, 'trip'), samplePose(config, t));
    const early = { ...config, detail: { ...config.detail, caneTiming: -5 } };
    assert.ok(samplePose(early, 0.97).cane.contact && !samplePose(config, 0.97).cane.contact);
    for (const kind of Object.keys(EXAMPLES)) {
      const extreme = normalize({
        ...config,
        detail: { ...all, reducedSupport, footRoll: side === 'left' ? 100 : -100 },
      });
      for (let i = 0; i <= 500; i++) {
        const sample = samplePose(extreme, 1.25 + i / 500, kind);
        assert.ok(sample.left.contact || sample.right.contact);
        for (const l of [sample.left, sample.right]) {
          for (const end of [l.hip, [l.x, l.y, l.z]])
            near(Math.hypot(...l.knee.map((n, j) => n - end[j])), 0.46);
          const y = shoePosition(l);
          let min = Infinity;
          for (const { z, width } of pads)
            for (const x of [-width, width]) min = Math.min(min, y + solePoint(l, x, z)[1]);
          assert.ok(min >= 0.001 - 1e-8);
          if (l.affected && sample.event.contact) near(min, 0.001);
        }
        examined++;
      }
    }
  }
}
console.log(
  'PASS: asymmetric steps, speed, timing, scuff, catch, recovery and ' + examined + ' extreme poses.',
);
const dataStore = new Map();
const store = {
  setItem: (k, v) => dataStore.set(k, v),
  getItem: (k) => dataStore.get(k) ?? null,
  removeItem: (k) => dataStore.delete(k),
};
const personal = {
  ...s,
  config: normalize({
    ...record,
    observations: { conditions: { bodyFatigue: 2 }, phases: { midSwing: { ankle: 4, knee: 2, heel: 3 } } },
  }),
};
saveSlot('usual', personal, false, store);
saveSlot('today', personal, true, store);
assert.deepEqual(loadSlot('today', store).config, personal.config);
assert.deepEqual(loadSlot('usual', store).config.observations, { conditions: {}, phases: {} });
removeSlot('today', store);
assert.equal(loadSlot('today', store), null);
assert.throws(() => saveSlot('unknown', personal, false, store));
console.log('PASS: local presets, sensory map, removal and default motion-only storage.');

saveSlot('today', personal, true, store);
const bundle = exportSlots(store);
const packed = JSON.parse(bundle);
assert.deepEqual(Object.keys(packed.records), ['usual', 'today']);
assert(!packed.records.usual.config.observations);
assert.equal(packed.records.today.config.observations.phases.midSwing.ankle, 4);
dataStore.clear();
saveSlot('good', personal, false, store);
restoreSlots(bundle, store);
assert.deepEqual(loadSlot('today', store).config, personal.config);
assert.ok(loadSlot('good', store));
saveSlot('usual', personal, true, store);
const snapshot = new Map(dataStore);
packed.records.today.config.detail.cadence = 999;
assert.throws(() => restoreSlots(JSON.stringify(packed), store));
assert.deepEqual(dataStore, snapshot);
assert.throws(() =>
  restoreSlots(bundle, {
    ...store,
    setItem(k, v) {
      if (k.endsWith('.today')) throw Error('storage full');
      store.setItem(k, v);
    },
  }),
);
assert.deepEqual(dataStore, snapshot);
assert.throws(() => saveSlot('tired', personal, false, { ...store, setItem() {} }));
assert.throws(() => restoreSlots(encodeSettings(personal.config, 0), store));
assert.throws(() => removeSlot('hand', store));
console.log('PASS: saved-slot transfer, validation, rollback, write verification and privacy.');
