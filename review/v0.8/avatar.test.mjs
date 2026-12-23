// Node >= 22.15: use the same local Three.js module as the browser import map.
import { registerHooks } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { config, presets } from './settings.js';
import { samplePose } from './gait.js';
import { moments } from './metrics.js';

registerHooks({
  resolve(specifier, context, next) {
    return specifier === 'three'
      ? { url: new URL('../../assets/three.module.js', import.meta.url).href, shortCircuit: true }
      : next(specifier, context);
  },
});
const { Scene, Vector3 } = await import('three');
const { buildAvatar } = await import('./scene.js');

test('continuous leg meshes follow the pose without changing joints or sole contacts', () => {
  const avatar = buildAvatar(new Scene());
  const legs = avatar.meshes.filter((m) => Array.isArray(m.material));
  assert.equal(legs.length, 2);
  for (const side of ['right', 'left']) {
    for (const [, detail] of presets) {
      const c = config(detail, side);
      for (const t of [moments(c).peak, 0.96, 1, 1.06, c.detail.toeOff / 100]) {
        const p = samplePose(c, t);
        const before = structuredClone(p);
        avatar.update(p, c);
        assert.deepEqual(p, before);
        for (const m of legs) {
          const leg = [p.right, p.left].find((l) => m.position.equals(new Vector3(...l.knee)));
          assert.ok(leg);
          const { position, normal } = m.geometry.attributes;
          assert.ok(normal.array.every(Number.isFinite));
          const ankle = new Vector3(leg.x, leg.y, leg.z).sub(m.position);
          // The terminal ring must fit inside the rounded shoe collar.
          for (let i = position.count - 28; i < position.count; i++)
            assert.ok(new Vector3().fromBufferAttribute(position, i).distanceTo(ankle) < 0.04);
        }
      }
    }
  }
});

test('AFO is display-only, mirrors the selection and keeps both hinges on the shoe', () => {
  const scene = new Scene();
  const avatar = buildAvatar(scene);
  for (const side of ['right', 'left']) {
    const other = side === 'right' ? 'left' : 'right';
    for (const detail of [{}, { toeClearance: 65, contactPitch: 3 }, { circumduction: 75 },
      { footRoll: -100, footYaw: 30, hipTurn: -20, vaulting: 100 }]) {
      const c = config(detail, side);
      for (let i = 0; i <= 100; i++) {
        const pose = samplePose(c, i / 100);
        const before = structuredClone(pose);
        for (const visible of [true, false]) {
          avatar.showAfo(visible);
          avatar.update(pose, c);
          scene.updateMatrixWorld(true);
          assert.deepEqual(pose, before);
          for (const part of ['shank', 'shoe']) {
            assert.equal(scene.getObjectByName('afo-' + part + '-' + side).visible, visible);
            assert.equal(scene.getObjectByName('afo-' + part + '-' + other).visible, false);
          }
          if (!visible) continue;
          const shank = scene.getObjectByName('afo-shank-' + side);
          const shoe = scene.getObjectByName('afo-shoe-' + side);
          const l = pose[side];
          assert.ok(shoe.getWorldPosition(new Vector3()).distanceTo(new Vector3(l.x, l.y, l.z)) < 1e-8);
          assert.ok(shank.localToWorld(new Vector3(0, 0.455, 0)).distanceTo(new Vector3(...l.knee)) < 1e-4);
          for (const sign of [-1, 1]) {
            const end = shank.getObjectByName('upright' + sign).localToWorld(new Vector3(0, 1, 0));
            const hinge = shoe.getObjectByName('pivot' + sign).getWorldPosition(new Vector3());
            assert.ok(end.distanceTo(hinge) < 1e-8);
          }
        }
      }
    }
  }
});
