// Common contact plane and landmarks for the renderer and the dotted paths.
// Local +Z points forward. The toe segment hinges at the metatarsal line.
const pivot = 0.104;
const sections = [
  [-0.101, 0.005],
  [-0.092, 0.038],
  [-0.062, 0.053],
  [0, 0.05],
  [0.06, 0.059],
  [pivot, 0.064],
  [0.147, 0.061],
  [0.177, 0.046],
  [0.193, 0.022],
  [0.196, 0.001],
];
export const pads = sections.map(([z, width]) => ({ z, width }));
export function solePoint(leg, x, z) {
  const bend = z > pivot ? leg.toeBend : 0;
  const y = -0.063 - Math.sin(bend) * (z - pivot);
  z = pivot + Math.cos(bend) * (z - pivot);
  const r = Math.cos(leg.roll),
    s = Math.sin(leg.roll),
    p = Math.cos(leg.pitch),
    q = Math.sin(leg.pitch);
  const h = s * x + r * y;
  return [leg.x + r * x - s * y, p * h - q * z, leg.z + q * h + p * z];
}
export function shoePosition(leg) {
  let bottom = Infinity;
  const edge = leg.roll > 0 ? -1 : 1;
  for (const { width, z } of pads) bottom = Math.min(bottom, solePoint(leg, edge * width, z)[1]);
  return 0.001 + Math.max(0, leg.soleClearance - 0.007) - bottom;
}
export function marker(leg, point) {
  if (point === 'ankle') return [leg.x, leg.y, leg.z];
  const xyz = solePoint(leg, 0, point === 'toe' ? 0.196 : -0.101);
  xyz[1] += shoePosition(leg);
  return xyz;
}
