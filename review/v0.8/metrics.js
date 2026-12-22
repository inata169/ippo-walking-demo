import { samplePose } from './gait.js';
import { events } from './events.js';
export const degrees = (n) => (n * 180) / Math.PI;
export function moments(c) {
  const { toeOff } = events(c);
  const samples = Array.from({ length: 201 }, (_, i) => {
    const t = toeOff + ((1 - toeOff) * i) / 200;
    return { t, ...samplePose(c, t)[c.side] };
  });
  const peak = samples.reduce((a, b) => (a.kneeAngle > b.kneeAngle ? a : b));
  // Find a real local minimum (including a flat floor-contact interval).
  // Endpoints at toe-off/touchdown are not a mid-swing valley.
  const valleys = [];
  for (let i = 1; i < 200; i++) {
    const h = samples[i].toeHeight;
    if (h >= samples[i - 1].toeHeight - 1e-8) continue;
    let j = i;
    while (j < 200 && Math.abs(samples[j + 1].toeHeight - h) < 1e-8) j++;
    if (j < 200 && samples[j + 1].toeHeight > h) valleys.push(samples[Math.round((i + j) / 2)]);
    i = j;
  }
  valleys.sort((a, b) => a.toeHeight - b.toeHeight);
  // A display warning for geometrically incompatible settings only.
  let large = false;
  for (let i = 0; i <= 100 && !large; i++) {
    const pose = samplePose(c, i / 100);
    large = Math.max(pose.left.correction, pose.right.correction, pose.pelvisCorrection) > 0.03;
  }
  return { large, peak: peak.t, off: toeOff - 0.005, low: valleys[0]?.t };
}

export function exportCycle(c) {
  const rows = [
    '周期(%),脚,選択脚,立脚,膝屈曲(度),足関節相対背屈(度),骨盤左右傾斜(度),股関節中心高(mm),足首左右位置(mm),つま先中央高(mm),前足部外縁最低高(mm),靴底最低高(mm),靴底接触,補正前靴底最低高(mm),足首高補正(mm),骨盤高補正(mm)',
  ];
  for (let i = 0; i <= 200; i++) {
    const p = samplePose(c, i / 200);
    for (const side of ['left', 'right']) {
      const l = p[side];
      const nums = [
        degrees(l.kneeAngle),
        degrees(l.dorsiflex),
        degrees(p.pelvicRoll),
        ...[l.hip[1], l.x, l.toeHeight, l.toeEdge, l.soleClearance].map((x) => x * 1000),
      ];
      rows.push(
        [
          i / 2,
          side === 'left' ? '左' : '右',
          +l.affected,
          +l.contact,
          ...nums.map((x) => x.toFixed(3)),
          l.contactName,
          ...[l.rawClearance, l.correction, p.pelvisCorrection].map((x) => (x * 1000).toFixed(3)),
        ].join(','),
      );
    }
  }
  return '\ufeff' + rows.join('\r\n');
}
