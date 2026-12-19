import {
  FORMAT,
  VERSION,
  DISCLAIMER,
  device,
  degree,
  stamp,
  PATTERNS,
  SIDES,
  PERIODS,
  SPEEDS,
  VIEWS,
  grade,
} from './analysis.js';
import { sourceOf, tally } from './benchmarks.js';

export function jsonReport(record) {
  return JSON.stringify(
    {
      format: FORMAT,
      version: VERSION,
      sample: record.sample,
      disclaimer: DISCLAIMER,
      analysis: record.data,
      review: record.review,
    },
    null,
    2,
  );
}
export function delta(a, b) {
  if (grade(a.severity) == null || grade(b.severity) == null) return '比較不可';
  if (a.side !== b.side || a.phase !== b.phase || a.side === 'unknown' || a.phase === 'unknown')
    return '条件確認';
  const n = grade(b.severity) - grade(a.severity);
  return n === 0 ? '同じ' : (n > 0 ? '＋' : '−') + Math.abs(n);
}
// Untrusted report text must not create HTML, links, or additional rows.
const escape = (text) =>
  String(text)
    .replace(/[\r\n]+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[\\`*_[\]()|#!~$+-]/g, '\\$&');
export function markdown(records) {
  const out = [
    '# 一歩ずつ　歩行観察レポート',
    '',
    DISCLAIMER,
    '',
    '程度はデモ用の順序尺度です。観察不可は0点に含めません。',
  ];
  if (records.length === 2) {
    const [a, b] = records.map(([, r]) => r);
    out.push(
      '',
      '## AとBの比較' + (a.sample || b.sample ? '（模擬結果を含む）' : ''),
      '',
      '同じ画角・速度・対象者かご確認ください。差は段階の違いで、効果の判定には使えません。',
      '',
      '|項目|A|B|B−A|',
      '|---|---|---|---|',
    );
    a.data.gait_deviations.forEach((x, i) => {
      const y = b.data.gait_deviations[i];
      out.push(
        `|${PATTERNS[x.pattern]}|${degree(x)}|${degree(y)}|${a.sample !== b.sample ? '対象外' : delta(x, y)}|`,
      );
    });
  }
  for (const [slot, { data: r, sample, review }] of records) {
    const m = r.metadata,
      d = m.assistive_devices;
    out.push(
      '',
      '## ' + slot + (sample ? '（模擬結果・架空の例）' : '（取り込み結果・未検証）'),
      '',
      escape(r.overall_summary_ja),
      '',
      '### 観察条件',
      '',
      m.camera_views.map((v) => VIEWS[v]).join('・') +
        ' / ' +
        SPEEDS[m.playback_speed] +
        ' / AFO ' +
        device(d.afo_detected) +
        ' / 杖 ' +
        device(d.cane_detected),
      '',
      escape(d.notes),
    );
    for (const s of r.segments)
      out.push(
        '',
        stamp(s.start_sec) + '〜' + stamp(s.end_sec) + '　' + VIEWS[s.view] + '　' + SPEEDS[s.speed],
      );
    out.push(
      '',
      '### 解釈・推定麻痺側',
      '',
      SIDES[m.estimated_affected_side] + '　' + escape(m.affected_side_rationale),
      '',
      '### 歩行周期',
      '',
      '立脚期　' + escape(r.phase_summary.stance_phase),
      '',
      '遊脚期　' + escape(r.phase_summary.swing_phase),
    );
    for (const p of r.phase_observations)
      out.push(
        '',
        '#### ' + SIDES[p.side] + '・' + p.phase + '　' + stamp(p.time_sec),
        '',
        '反対脚　' + escape(p.opposite_phase),
        '',
        '観察事実　' + escape(p.objective),
        '',
        '解釈　' + escape(p.assessment),
      );
    out.push('', '### 7項目の所見');
    for (const x of r.gait_deviations)
      out.push(
        '',
        '#### ' + PATTERNS[x.pattern] + '　' + degree(x),
        '',
        [SIDES[x.side], PERIODS[x.phase], stamp(x.time_sec)].join(' / '),
        '',
        '観察事実　' + escape(x.observed_evidence),
        '',
        '解釈　' + escape(x.biomechanical_note),
      );
    out.push('', '### 限界', '', ...r.limitations.map((x) => '- ' + escape(x)));
    if (review) {
      const ref = sourceOf(review.id);
      out.push(
        '',
        '### 参考資料との照合（手動）',
        '',
        ref.title,
        '',
        tally(review.marks),
        '',
        ...ref.checks.map((label, i) => '- ' + label + '　' + review.marks[i]),
      );
    }
  }
  return out.join('\n') + '\n';
}
