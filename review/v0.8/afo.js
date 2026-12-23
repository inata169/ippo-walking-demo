import * as THREE from 'three';

// Schematic hinged orthosis. All transforms are downstream of the solved
// pose. The uprights terminate at the actual shoe pivots, even with yaw/roll.
export function buildAfo(shank, shoe, mesh, material) {
  const shell = material('#5acedd'), strap = material('#163f62');
  const trim = material('#edffff'), hub = material('#247699', 0.35);
  shell.side = THREE.DoubleSide;
  const up = new THREE.Vector3(0, 1, 0);
  const supports = [];
  // [height from ankle, radius, posterior offset] in mm.
  function wrap(parent, mat, rows, start = 0, arc = 2 * Math.PI) {
    const geo = new THREE.LatheGeometry(
      rows.map(([y, r]) => new THREE.Vector2(r / 1000, y / 1000)), 36, start, arc,
    );
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) - rows[i % rows.length][2] / 1000);
    geo.computeVertexNormals();
    return mesh(geo, mat, parent);
  }
  wrap(shank, shell, [
    [58, 42, 1], [83, 43, 2], [148, 51, 8], [216, 64, 15],
    [273, 69, 19], [312, 70, 20], [347, 68, 16],
  ], 1.12, 2 * Math.PI - 2.24);
  wrap(shank, strap, [[295, 72, 20], [325, 72, 20]]);
  wrap(shank, trim, [[314, 73, 20], [318, 73, 20]]);
  wrap(shank, strap, [[80, 45, 1], [100, 46, 2]]);
  wrap(shoe, shell, [[-45, 56, 11], [-32, 60, 12], [0, 57, 7], [14, 54, 6]],
    1.1, 2 * Math.PI - 2.2);
  const upright = new THREE.CylinderGeometry(1, 1, 1, 12).translate(0, 0.5, 0);
  for (const sign of [-1, 1]) {
    const base = new THREE.Vector3(0.042 * sign, 0.085, -0.008);
    const pivot = new THREE.Vector3(0.057 * sign, 0, 0);
    const bar = mesh(upright, hub, shank);
    bar.name = 'upright' + sign;
    bar.position.copy(base);
    for (const [mat, radius, offset] of [[strap, 0.022, 0], [trim, 0.015, 0.006], [hub, 0.008, 0.01]]) {
      const cap = mesh(new THREE.CylinderGeometry(radius, radius, 0.012, 24), mat, shoe);
      cap.position.copy(pivot);
      cap.position.x += sign * offset;
      cap.rotation.z = Math.PI / 2;
      if (!offset) cap.name = 'pivot' + sign;
    }
    supports.push({ base, pivot, bar });
  }
  const lateral = new THREE.Vector3(), forward = new THREE.Vector3(), axis = new THREE.Vector3();
  const basis = new THREE.Matrix4(), target = new THREE.Vector3(), inverse = new THREE.Quaternion();
  function update(ankle, knee, yaw, footRotation) {
    shank.position.copy(ankle);
    axis.subVectors(knee, ankle).normalize();
    lateral.set(Math.cos(yaw), 0, -Math.sin(yaw)).projectOnPlane(axis).normalize();
    forward.crossVectors(lateral, axis);
    shank.quaternion.setFromRotationMatrix(basis.makeBasis(lateral, axis, forward));
    inverse.copy(shank.quaternion).invert();
    for (const { base, pivot, bar } of supports) {
      target.copy(pivot).applyQuaternion(footRotation).applyQuaternion(inverse).sub(base);
      bar.scale.set(0.009, target.length(), 0.013);
      bar.quaternion.setFromUnitVectors(up, target.normalize());
    }
  }
  return { shank, shoe, update };
}
