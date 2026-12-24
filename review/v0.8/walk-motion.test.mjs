import { registerHooks } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from './settings.js';
import { otherLeg } from './sides.js';
import { pads, solePoint } from './foot.js';
import { walks } from './walk-data.js';
import {
  distance, measuredPose, measuredProfile, measures, modelProfile, sortWalks, supportAt,
} from './walk-motion.js';

registerHooks({
  resolve(specifier, context, next) {
    return specifier === 'three'
      ? { url: new URL('../../assets/three.module.js', import.meta.url).href, shortCircuit: true }
      : next(specifier, context);
  },
});
const { Scene, Vector3 } = await import('three');
const { buildAvatar } = await import('./scene.js');
const base = modelProfile(config());
const ids = (items) => items.map((item) => item.id);
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9);
const mirror = (a, b) => a.forEach((v, i) => near(v, i === 0 ? -b[i] : b[i]));

test('48 distinct examples have complete synchronized motion, knees and events', () => {
  assert.deepEqual(ids(walks), Array.from({ length: 48 }, (_, i) => i + 1));
  // Independent cross-check against C3D left/right knees and hip heights.
  assert.deepEqual(ids(walks.filter((w) => w.side === 'left')),
    [2, 4, 6, 12, 15, 16, 19, 24, 25, 26, 28, 29, 30, 33, 36, 37, 48]);
  assert.equal(walks.filter((w) => w.side === 'right').length, 31);
  for (const walk of walks) {
    const p = measuredProfile(walk);
    assert.equal(walk.frames.length, 101);
    assert.ok(walk.frames.every((row) => row.length === 51 && row.every(Number.isInteger)));
    assert.equal(walk.knees.length, 2);
    assert.ok(walk.knees.every((knee) => knee.length === 101 && knee.every(Number.isFinite)));
    assert.equal(p.peaks.length, 2);
    assert.ok(p.peaks.every((v, i) => Number.isFinite(v) && v + 0.06 >= Math.max(...p.knees[i])));
    assert.ok(p.speed > 0 && p.duration > 0);
    assert.equal(p.events.length, 3);
    const [offN, icN, offP] = p.events;
    assert.ok(0 < offN && offN < icN && icN < offP && offP < 100);
    near(p.seconds, ((offN + offP - icN) * p.duration) / 100);
    assert.equal(p.path.length, 404);
    assert.ok(p.path.every(Number.isFinite));
    near(distance(p, p), 0);
  }
});

test('all measures and proximity sort both ways without changing example identities', () => {
  const original = ids(walks);
  assert.deepEqual(ids(sortWalks(walks, base).slice(0, 3)), [31, 45, 41]);
  for (const key of ['near', ...Object.keys(measures)]) {
    const value = key === 'near' ? (p) => distance(base, p) : measures[key][3];
    for (const desc of [false, true]) {
      const list = sortWalks(walks, base, key, desc);
      assert.deepEqual(ids(list).sort((a, b) => a - b), original);
      for (let i = 1; i < list.length; i++) {
        const [a, b] = [list[i - 1], list[i]];
        const delta = value(measuredProfile(b)) - value(measuredProfile(a));
        assert.ok(delta === 0 ? a.id < b.id : desc ? delta < 0 : delta > 0);
      }
    }
  }
  assert.deepEqual(ids(walks), original);
});

test('the Japanese P/N labels refer to the published sides on the same P-based stride', () => {
  assert.equal(measures.pKnee[0], '麻痺側の最大膝屈曲');
  assert.equal(measures.nKnee[0], '非麻痺側の最大膝屈曲');
  assert.equal(measures.contact[0], '非麻痺側の接地時期');
  for (const w of walks) {
    const profile = measuredProfile(w);
    assert.equal(measures.pKnee[3](profile), w.peaks[0]);
    assert.equal(measures.nKnee[3](profile), w.peaks[1]);
    assert.equal(measures.contact[3](profile), w.events[1]);
  }
});

test('model profiles align the selected leg by reflection and retain asymmetric events', () => {
  near(base.speed, 0.64 / 2.4);
  near(base.support, 24);
  near(base.seconds, 0.576);
  const detail = { stiffKnee: 45, hipHiking: 17, circumduction: 35, otherOff: 14, otherContact: 52, toeOff: 68 };
  const a = modelProfile(config({ ...detail, leftStep: 41, rightStep: 30 }));
  const b = modelProfile(config({ ...detail, leftStep: 30, rightStep: 41 }, 'left'));
  near(a.support, 30);
  near(distance(a, b), 0);
  assert.ok(distance(a, base) > 0);
  assert.deepEqual(ids(sortWalks(walks, a)), ids(sortWalks(walks, b)));
});

test('support labels agree with the feet at both contacts and either side of each transition', () => {
  for (const walk of walks) {
    const phases = [0, ...walk.events.map((event) => event / 100), 1];
    const states = ['both', 'P', 'both', 'N', 'both'];
    phases.forEach((phase, i) => {
      for (const at of i === 0 ? [phase] : [phase - 1e-6, phase]) {
        const state = states[at < phase ? i - 1 : i];
        assert.equal(supportAt(walk.events, at), state);
        const pose = measuredPose(walk, at);
        assert.equal(pose[walk.side].contact, state !== 'N');
        assert.equal(pose[otherLeg(walk.side)].contact, state !== 'P');
      }
    });
  }
});

test('hip, knee, ankle and arm motion restore the recorded P leg, including halfway between frames', () => {
  for (const walk of walks) {
    const pose = measuredPose(walk, 0.375);
    for (const [j, leg] of [pose[walk.side], pose[otherLeg(walk.side)]].entries()) {
      assert.equal(leg.affected, j === 0);
      const value = (offset) => {
        const index = j * 24 + offset;
        const sign = offset % 3 === 1 && walk.side === 'left' ? -1 : 1;
        return sign * (walk.frames[37][index] + walk.frames[38][index]) / 2000;
      };
      // The model uses lateral, up, forward, while MAT uses forward, lateral, up.
      [1, 2, 0].forEach((axis, i) => {
        near(leg.hip[i], value(axis));
        near(leg.knee[i], value(3 + axis));
        near(leg.shoulder[i], value(15 + axis));
        near(leg.arm.upper[i], value(18 + axis) - value(15 + axis));
        near(leg.arm.lower[i], value(21 + axis) - value(18 + axis));
      });
      near(leg.x, value(7));
      near(leg.z, value(6));
      near(leg.kneeAngle * 180 / Math.PI, (walk.knees[j][37] + walk.knees[j][38]) / 2);
    }
  }
});

test('measured joints and arm vectors mirror, and interpolated shoes stay above the floor', () => {
  for (const walk of walks) {
    const reflected = { ...walk, side: otherLeg(walk.side) };
    for (let i = 0; i <= 200; i++) {
      const p = measuredPose(walk, i / 200), flipped = measuredPose(reflected, i / 200);
      assert.ok([p.distance, p.pelvicRoll, p.pelvicYaw, p.pelvicPitch, p.forwardLean,
        p.lean, p.chestYaw, p.event.lean].every(Number.isFinite));
      assert.ok(p.left.hip[0] > p.right.hip[0]);
      [p.hip.x, p.hip.y, p.hip.z].forEach((v, k) => near(v, (p.left.hip[k] + p.right.hip[k]) / 2));
      for (const [leg, other] of [[p.right, flipped.left], [p.left, flipped.right]]) {
        assert.equal(leg.affected, other.affected);
        assert.equal(leg.contact, other.contact);
        near(leg.kneeAngle, other.kneeAngle);
        near(leg.pitch, other.pitch);
        near(leg.yaw, -other.yaw);
        mirror(leg.hip, other.hip);
        mirror(leg.knee, other.knee);
        mirror([leg.x, leg.y, leg.z], [other.x, other.y, other.z]);
        mirror(leg.shoulder, other.shoulder);
        for (const part of ['upper', 'lower']) {
          mirror(leg.arm[part], other.arm[part]);
          assert.ok(Math.hypot(...leg.arm[part]) > 0);
        }
        let clearance = Infinity;
        for (const { z, width } of pads) {
          for (const x of [-width, width]) {
            clearance = Math.min(clearance, leg.y + solePoint(leg, x, z)[1]);
          }
        }
        assert.ok(clearance >= -1e-9);
        near(clearance, leg.soleClearance);
        if (leg.contact) near(clearance, 0);
      }
    }
  }
});

test('the clothed v0.8 avatar fits measured legs without changing their pose', () => {
  const scene = new Scene();
  const avatar = buildAvatar(scene);
  const trousers = avatar.meshes.filter((m) => Array.isArray(m.material));
  assert.equal(trousers.length, 2);
  for (const walk of walks) {
    const c = config({}, walk.id % 2 ? 'left' : 'right', walk.id % 3 === 0);
    for (const phase of [0, walk.events[2] / 100, 0.835, 1]) {
      const pose = measuredPose(walk, phase);
      const before = structuredClone(pose);
      avatar.update(pose, c);
      scene.updateMatrixWorld(true);
      assert.deepEqual(pose, before);
      assert.ok(avatar.meshes.every((mesh) => mesh.matrixWorld.elements.every(Number.isFinite)));
      for (const mesh of trousers) {
        const leg = [pose.left, pose.right].find((l) => mesh.position.equals(new Vector3(...l.knee)));
        assert.ok(leg);
        const { position, normal } = mesh.geometry.attributes;
        assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite));
        const ankle = new Vector3(leg.x, leg.y, leg.z).sub(mesh.position);
        for (let i = position.count - 28; i < position.count; i++) {
          assert.ok(new Vector3().fromBufferAttribute(position, i).distanceTo(ankle) < 0.04);
        }
      }
    }
  }
});
