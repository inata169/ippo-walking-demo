// Descriptive only. Both models are synthetic, and neither was calibrated to
// the participants. The two cohort curves each start at their own foot contact.
import { samplePose as legacy } from '../v0.6/gait.js';
import { samplePose } from './gait.js';
import { marker } from '../v0.6/shoe.js';
import { config, presets } from './settings.js';
import { degrees } from './metrics.js';
import { RESEARCH } from './research.js';

const cases = [
  ['旧版の基準', legacy, {}],
  ...presets.map(([name, d]) => [name, samplePose, d]),
  ['足先の下がり＋骨盤挙上75', samplePose, { ...presets[1][1], hipHiking: 75 }],
];
const table = cases.map(([name, model, d]) => {
  const c = config(d);
  const legs = Array.from({ length: 101 }, (_, i) => model(c, i / 100).right);
  const knee = legs.map((leg) => degrees(leg.kneeAngle));
  const peak = Math.max(...knee);
  const difference = (group) =>
    knee.reduce((sum, v, i) => sum + Math.abs(v - group.knee.median[i]), 0) / knee.length;
  return {
    条件: name,
    '膝最大°': peak.toFixed(2),
    '最大時期%': knee.indexOf(peak),
    'Psideとの差°': difference(RESEARCH.paretic).toFixed(2),
    'Nsideとの差°': difference(RESEARCH.nonparetic).toFixed(2),
    '81%時の膝°': knee[81].toFixed(2),
    '81%時の靴先mm': (1000 * (legs[81].toeHeight ?? marker(legs[81], 'toe')[1])).toFixed(2),
  };
});
console.table(table);
console.log('差は時点別中央値との平均絶対差です。医学的な精度や歩き方の良し悪しを表しません。');
