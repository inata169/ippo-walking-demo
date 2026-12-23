import { BufferGeometry, BufferAttribute, Vector3 } from 'three';

// One continuous sleeve from hip to shoe. Rows are signed distance from
// knee, half width, anterior and posterior radii (mm). The posterior
// contour narrows at the crease; the calf bulges behind the tibia.
const profile = [
  [-500, 65, 68, 78], [-465, 87, 90, 99], [-380, 90, 99, 95],
  [-310, 87, 98, 88], [-220, 78, 90, 78], [-145, 69, 78, 67],
  [-95, 62, 67, 60], [-65, 58, 61, 54], [-39, 56, 63, 50],
  [-18, 56, 68, 46], [0, 57, 69, 44], [19, 55, 63, 46],
  [42, 51, 53, 50], [68, 52, 48, 61], [107, 58, 46, 78],
  [145, 60, 44, 85], [185, 58, 42, 81], [232, 52, 39, 70],
  [288, 44, 36, 54], [350, 36, 33, 39], [390, 33, 32, 34],
  [414, 33, 32, 33], [430, 37, 33, 34], [445, 40, 34, 36],
  [455, 37, 34, 35], [470, 25, 24, 25],
];
const count = 28;
const circle = Array.from({ length: count }, (_, i) => {
  const a = 2 * Math.PI * i / count;
  return [Math.cos(a), Math.sin(a)];
});

export function legSurface() {
  const geometry = new BufferGeometry();
  const pos = new BufferAttribute(new Float32Array(profile.length * count * 3), 3);
  geometry.setAttribute('position', pos);
  const indices = [];
  for (let r = 0; r < profile.length - 1; r++) {
    for (let i = 0; i < count; i++) {
      const a = r * count + i, b = r * count + (i + 1) % count;
      indices.push(a, b, a + count, b, b + count, a + count);
    }
  }
  geometry.setIndex(indices);
  const hem = profile.findIndex(([d]) => d === -65) * count * 6;
  geometry.addGroup(0, hem, 0);
  geometry.addGroup(hem, indices.length - hem, 1);
  const thigh = new Vector3(), shank = new Vector3(), axis = new Vector3();
  const center = new Vector3(), lateral = new Vector3(), forward = new Vector3();
  const point = new Vector3();
  function update(hip, knee, ankle, yaw, fit = false) {
    // The measured examples have different segment lengths. Fit the trouser
    // profile to their endpoints, keeping the original demo path unchanged.
    const above = fit ? hip.distanceTo(knee) / 0.465 : 1;
    const below = fit ? knee.distanceTo(ankle) / 0.455 : 1;
    thigh.subVectors(knee, hip).normalize();
    shank.subVectors(ankle, knee).normalize();
    // Blend the section normals through the knee, not the joint positions.
    // Vertices are relative to the knee to keep precision during long walks.
    for (let r = 0; r < profile.length; r++) {
      const [d, width, front, back] = profile[r];
      center.copy(d < 0 ? thigh : shank).multiplyScalar((d / 1000) * (d < 0 ? above : below));
      axis.copy(thigh).lerp(shank, Math.max(0, Math.min(1, 0.5 + d / 130))).normalize();
      lateral.set(Math.cos(yaw), 0, -Math.sin(yaw)).projectOnPlane(axis).normalize();
      forward.crossVectors(axis, lateral);
      for (let i = 0; i < count; i++) {
        const [x, z] = circle[i];
        point.copy(center).addScaledVector(lateral, x * width / 1000)
          .addScaledVector(forward, z * (z > 0 ? front : back) / 1000);
        pos.setXYZ(r * count + i, point.x, point.y, point.z);
      }
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
  return { geometry, update };
}
