import { PHASES, PATTERNS, validate } from './analysis.js';

// Invented teaching examples. No patient, clip, reference ID or timestamps.
export function example(second) {
  const levels = second
    ? ['mild', 'not_observable', 'moderate', 'mild', 'mild', 'none', 'mild']
    : ['moderate', 'mild', 'moderate', 'mild', 'none', 'none', 'moderate'];
  const facts = [
    second ? '右脚が少し外を通る。' : '右足先が外側へ弧を描く。',
    second ? '観察不可（膝が服で隠れる）' : '右膝がわずかに後方へ反って見える。',
    '右の靴先が床の近くを通る。',
    '右の骨盤が少し上がる。',
    second ? '右脚を出す間に体幹がやや前に傾く。' : '明らかな体幹の傾きは見られない。',
    '腕の振りに顕著な屈曲は見られない。',
    second ? '左右の歩幅に少し差がある。' : '左の一歩が右に比べて短い。',
  ];
  const phaseFacts = [
    '右足が床に着く。',
    '左足先が離れ始める。',
    facts[1],
    '右踵が浮く。',
    '左足が床に着く。',
    facts[0],
    facts[2],
    '右膝が伸び始める。',
  ];
  const data = validate({
    metadata: {
      camera_views: ['lateral', 'anterior_posterior'],
      playback_speed: 'normal',
      assistive_devices: { afo_detected: second, cane_detected: null, notes: '杖は画角外を想定。' },
      estimated_affected_side: 'right',
      affected_side_rationale: '右の振り出しに差がある架空の例です。',
    },
    gait_deviations: Object.keys(PATTERNS).map((pattern, i) => ({
      pattern,
      phase: ['swing', 'stance', 'swing', 'swing', 'swing', 'both', 'both'][i],
      severity: levels[i],
      side: i >= 4 ? 'both' : 'right',
      observed_evidence: facts[i],
      biomechanical_note: [
        '足先を通すための動きの可能性。',
        '関節角度は未測定。',
        '足首の動きだけでは原因は分かりません。',
        '脚の振り出しに伴う変化の可能性。',
        '身体重心は未測定。',
        '筋緊張は判断できません。',
        '立脚時間の差は未確認。',
      ][i],
    })),
    phase_observations: PHASES.map((phase, i) => ({
      phase,
      side: 'right',
      opposite_phase: [
        '前遊脚期',
        '前遊脚期',
        '遊脚中期',
        '遊脚終期',
        '荷重応答期',
        '立脚中期',
        '立脚中期',
        '立脚終期',
      ][i],
      objective: phaseFacts[i],
      assessment: '説明用の例です。',
    })),
    phase_summary: { stance_phase: facts[1], swing_phase: facts[0] + facts[2] },
    overall_summary_ja: '架空の比較例です。' + facts[0] + '装具による効果を示すデータではありません。',
    limitations: ['画面の操作確認用です。実際の動画や症例には対応しません。'],
  });
  return { data, sample: true, review: null };
}
