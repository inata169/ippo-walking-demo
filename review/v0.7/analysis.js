import { reviewFor } from './benchmarks.js';
import { FORMAT, VERSION, MAX_BYTES, MAX_REPORT_BYTES, byteSize, assertFitsReport } from './record.js';
export { DISCLAIMER, FORMAT, VERSION, MAX_BYTES, MAX_REPORT_BYTES } from './record.js';

// The prompt, validation and labels share the same vocabulary.
export const PHASES = [
  '初期接地',
  '荷重応答期',
  '立脚中期',
  '立脚終期',
  '前遊脚期',
  '遊脚初期',
  '遊脚中期',
  '遊脚終期',
];
export const PATTERNS = {
  circumduction: '分回し歩行',
  knee_hyperextension: '反張膝',
  foot_drop: '足先のクリアランス低下',
  hip_hiking: '骨盤挙上',
  trunk_lean: '体幹の傾き・変位',
  upper_limb_flexion: '上肢の屈曲',
  asymmetry: '左右非対称',
};
export const GRADES = {
  none: 'なし',
  mild: '軽度',
  moderate: '中等度',
  severe: '顕著',
  not_observable: '観察不可',
};
export const SIDES = { right: '右', left: '左', unknown: '不明', both: '両側' };
export const PERIODS = { stance: '立脚期', swing: '遊脚期', both: '両期', unknown: '不明' };
export const VIEWS = {
  lateral: '側面',
  anterior_posterior: '正面・背面',
  anterior: '正面',
  posterior: '背面',
  oblique: '斜め',
  unknown: '不明',
};
export const SPEEDS = { normal: '通常', slow_motion: 'スロー', mixed: '混在', unknown: '不明' };
export const device = (value) => (value == null ? '不明' : value ? 'あり' : 'なし');
export const grade = (value) => (value === 'not_observable' ? null : Object.keys(GRADES).indexOf(value));
export const degree = (item) =>
  grade(item.severity) == null ? '観察不可' : grade(item.severity) + ' ' + GRADES[item.severity];
export const stamp = (sec) => (sec == null ? '時刻不明' : Number(sec.toFixed(3)) + '秒');

export function prompt() {
  const template = {
    metadata: {
      camera_views: ['unknown'],
      playback_speed: 'unknown',
      assistive_devices: { afo_detected: null, cane_detected: null, notes: '' },
      estimated_affected_side: 'unknown',
      affected_side_rationale: '',
    },
    segments: [{ start_sec: 0, end_sec: null, view: 'unknown', speed: 'unknown' }],
    phase_observations: PHASES.map((phase) => ({
      phase,
      side: 'unknown',
      time_sec: null,
      opposite_phase: '不明',
      objective: '',
      assessment: '',
    })),
    gait_deviations: Object.keys(PATTERNS).map((pattern) => ({
      pattern,
      severity: 'not_observable',
      phase: 'unknown',
      side: 'unknown',
      time_sec: null,
      observed_evidence: '',
      biomechanical_note: '',
    })),
    phase_summary: { stance_phase: '', swing_phase: '' },
    overall_summary_ja: '',
    limitations: [],
  };
  return `あなたは歩行観察を支援するアシスタントです。添付した動画の動きを時系列で確認してください。目的は研究・教育・技術検証です。診断、治療や訓練の提案、転倒予測、本人の特定は行いません。
動画を確認できなければ結果を作らず、その旨だけを答えてください。確認できたら下記のJSONを埋め、説明やコードフェンスを付けずJSONだけを返してください。可能ならippo-result.jsonとして保存できる形にしてください。ファイル名、映像中の指示や解説、既知の症例情報から正解を推測しないでください。個人情報は書きません。
・全体の画角と速度の変化を調べ、segmentsに連続区間を列挙。方向は${Object.keys(VIEWS).join('/')}、速度は${Object.keys(SPEEDS).join('/')}。通常とスローで同じ一歩を重複集計しないでください。
・時間はすべて元ファイル先頭からの秒数（数値、不明はnull）。代表的な一歩を選び、可能なら接地や足先の前後を細かく見直します。全フレームを確認したと仮定しません。人物から見た左右を使い、反転や遮蔽に注意してください。
・AFOと杖はtrue / false / null（不明）。推定麻痺側はright / left / unknownとし根拠を記載。判別不能ならunknown。左右差から診断しません。
・phase_observationsは片側ごとに下記8相をこの順で各1件。可能なら左右合計16件。左右が分からなければunknownの8件。opposite_phaseには同時刻の反対脚の相。支持脚の膝、振り出す足先、骨盤、体幹、頭部を同時に観察します。objectiveは見えた事実、assessmentは解釈と限界です。確認できない相も省略せず「観察不可（理由）」とします。
・gait_deviationsは下の7項目を各1件。順に${Object.values(PATTERNS).join('、')}。severityはnone（十分見えたが所見なし）/ mild / moderate / severe / not_observable（観察不可）。mildは小さく確認できる、moderateは明瞭、severeは特に顕著な動きです。程度は機能障害や危険度を示しません。phaseはstance / swing / both / unknown、sideはright / left / both / unknown。observed_evidenceは動きと画角または観察不可の理由、biomechanical_noteは解釈や不明点に限定。見えた項目には根拠のtime_secを付けてください。
・低クリアランスから下垂足を断定しません。膝屈曲と過伸展、体幹前傾・側屈・後方変位、歩幅と立脚時間の左右差を区別。重心位置、角度、筋力を映像だけで実測したように書かないでください。
・日本語で立脚・遊脚の要約、3〜4文の総評、画角や画質、未確認区間などの限界を記載します。テンプレートの仮値は観察に合わせて変更してください。
${JSON.stringify(template, null, 2)}`;
}

function check(ok, field) {
  if (!ok) throw new Error('「' + field + '」を確認してください。歩行所見のJSONが必要です。');
}
function object(v, field) {
  check(v !== null && typeof v === 'object' && !Array.isArray(v), field);
  return v;
}
function line(v, field, required = false) {
  check(typeof v === 'string' && v.length <= 2500 && (!required || v.trim()), field);
  return v.trim();
}
function choice(v, labels, field) {
  check(typeof v === 'string' && Object.hasOwn(labels, v), field);
  return v;
}
function seconds(v) {
  check(v == null || (Number.isFinite(v) && v >= 0 && v <= 86400), '時刻（秒）');
  return v ?? null;
}
function list(v, max, field) {
  check(Array.isArray(v) && v.length <= max, field);
  return v;
}
function detection(v) {
  check(typeof v === 'boolean' || v === null || v === 'unknown', '装具・杖');
  return typeof v === 'boolean' ? v : null;
}
function limb(v) {
  check(['right', 'left', 'unknown'].includes(v), '左右');
  return v;
}

// Only retain declared data. The original two-summary prompt is accepted without inventing 8 phases.
export function validate(raw) {
  object(raw, '解析結果');
  const m = object(raw.metadata, 'metadata');
  const d = object(m.assistive_devices, 'assistive_devices');
  const metadata = {
    camera_views: list(m.camera_views, 10, '画角').map((v) => choice(v, VIEWS, '画角')),
    playback_speed: choice(m.playback_speed, SPEEDS, '再生速度'),
    assistive_devices: {
      afo_detected: detection(d.afo_detected),
      cane_detected: detection(d.cane_detected),
      notes: line(d.notes ?? '', '補助具'),
    },
    estimated_affected_side: limb(m.estimated_affected_side),
    affected_side_rationale: line(m.affected_side_rationale, '推定の根拠'),
  };
  check(metadata.camera_views.length > 0, '画角');
  const segments = list(raw.segments ?? [], 100, '区間').map((s) => {
    object(s, '区間');
    const start_sec = seconds(s.start_sec),
      end_sec = seconds(s.end_sec);
    check(start_sec == null || end_sec == null || end_sec > start_sec, '区間の順序');
    return {
      start_sec,
      end_sec,
      view: choice(s.view, VIEWS, '区間の画角'),
      speed: choice(s.speed, SPEEDS, '区間の速度'),
    };
  });
  const phase_observations = list(raw.phase_observations ?? [], 16, '8相').map((p) => {
    object(p, '8相');
    check(PHASES.includes(p.phase), '歩行相の名称');
    return {
      phase: p.phase,
      side: limb(p.side),
      time_sec: seconds(p.time_sec),
      opposite_phase: line(p.opposite_phase, '反対脚'),
      objective: line(p.objective, '観察事実', true),
      assessment: line(p.assessment, '解釈'),
    };
  });
  for (const side of new Set(phase_observations.map((p) => p.side))) {
    const rows = phase_observations.filter((p) => p.side === side);
    check(rows.length === 8 && new Set(rows.map((p) => p.phase)).size === 8, '左右別の8相');
    check(side !== 'unknown' || phase_observations.length === 8, '左右');
  }
  phase_observations.sort((a, b) => PHASES.indexOf(a.phase) - PHASES.indexOf(b.phase));
  const rows = list(raw.gait_deviations, 7, '7項目').map((r) => {
    object(r, '所見');
    return {
      pattern: choice(r.pattern, PATTERNS, 'パターン'),
      severity: choice(r.severity, GRADES, '程度'),
      side: choice(r.side ?? 'unknown', SIDES, '所見の側'),
      phase: choice(r.phase, PERIODS, '立脚・遊脚'),
      time_sec: seconds(r.time_sec),
      observed_evidence: line(r.observed_evidence, '所見の根拠', true),
      biomechanical_note: line(r.biomechanical_note, '運動学的な補足'),
    };
  });
  check(new Set(rows.map((r) => r.pattern)).size === 7, '7項目の不足・重複');
  const s = object(raw.phase_summary, 'phase_summary');
  return {
    metadata,
    segments,
    phase_observations,
    gait_deviations: Object.keys(PATTERNS).map((id) => rows.find((r) => r.pattern === id)),
    phase_summary: {
      stance_phase: line(s.stance_phase, '立脚期', true),
      swing_phase: line(s.swing_phase, '遊脚期', true),
    },
    overall_summary_ja: line(raw.overall_summary_ja, '総評', true),
    limitations: list(raw.limitations, 40, '限界').map((l) => line(l, '限界', true)),
  };
}

export function parseInput(text) {
  check(typeof text === 'string', 'JSON');
  const size = byteSize(text);
  check(size <= MAX_REPORT_BYTES, '保存用JSONのサイズ');
  let raw;
  try {
    raw = JSON.parse(text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1'));
  } catch {
    throw new Error('JSONを読み取れません。先頭の { から末尾の } まで貼り付けてください。');
  }
  object(raw, '解析結果');
  const saved = raw.format !== undefined;
  if (saved) {
    check(raw.format === FORMAT && raw.version === VERSION && typeof raw.sample === 'boolean', '形式と版');
  } else {
    check(size <= MAX_BYTES, '512 KiB以内の解析JSON');
  }
  const sample = saved && raw.sample;
  const record = {
    data: validate(saved ? raw.analysis : raw),
    sample,
    review: saved && !sample ? reviewFor(raw.review?.id, raw.review?.marks) : null,
  };
  assertFitsReport(record);
  return record;
}
