// Local +Z is forward. All sole metrics and the mesh share the ankle origin.
import { pads, solePoint as unturned } from '../v0.6/shoe.js';
export { pads };
export function turn(x, z, angle) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return [c * x + s * z, c * z - s * x];
}
export function solePoint(leg, x, z) {
  const p = unturned(leg, x, z);
  if (!leg.yaw) return p;
  const [dx, dz] = turn(p[0] - leg.x, p[2] - leg.z, leg.yaw);
  return [leg.x + dx, p[1], leg.z + dz];
}
export const shoePosition = (leg) => leg.y;
export function marker(leg, point) {
  if (point === 'ankle') return [leg.x, leg.y, leg.z];
  const xyz = solePoint(leg, 0, point === 'toe' ? 0.196 : -0.101);
  xyz[1] += leg.y;
  return xyz;
}

export function sole(leg) {
  const side = leg.roll > 0 ? -1 : 1;
  let lowest = Infinity,
    toe = Infinity,
    pad;
  for (const p of pads) {
    const y = unturned(leg, side * p.width, p.z)[1];
    if (p.z >= 0.147) toe = Math.min(toe, y);
    if (y < lowest) {
      lowest = y;
      pad = p;
    }
  }
  return { depth: -lowest, toeDepth: -toe, pad };
}

// While pitch changes, dz(ankle)/d(pitch) equals the current sole depth.
// The front is straight or bends back by exactly the pitch, leaving the
// hinge on the ground. Roll stays constant in stance. Integrate from flat
// so changing contact timing cannot change the planned step coordinates.
export function rollForward(leg) {
  const step = leg.pitch / 12;
  if (!step) return 0;
  let sum = 0;
  const sample = { ...leg };
  for (let i = 0; i < 12; i++) {
    sample.pitch = (i + 0.5) * step;
    sample.toeBend = -Math.max(0, sample.pitch);
    sum += sole(sample).depth;
  }
  return sum * step;
}
