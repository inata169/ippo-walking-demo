// Only choice indices are persisted. Zero means unanswered, never "no symptom".
export const CONDITIONS = {
  bodyFatigue: ['体の疲れ', '感じない', '少し', '強い', 'わからない'],
  mentalFatigue: ['頭の疲れ', '感じない', '少し', '強い', 'わからない'],
  stiffness: ['こわばり', '気にならない', '少し', '強い', 'わからない'],
  result: [
    '実際に経験したこと',
    '特になし',
    '足を擦った',
    '引っかかった',
    'つんのめった',
    '転びかけた',
    'わからない',
  ],
  when: ['いつの歩き方？', '歩き始め', 'しばらく歩いた後', '移動の後半', '休んだ後'],
  fatigue: ['疲れを感じるところ', '疲れは感じない', '体', '頭', '体と頭'],
  cold: ['寒さ', '気にならない', '寒く感じた'],
  floor: ['足もと', '硬い床', 'じゅうたん', '屋外の道', '段差の近く'],
  space: ['周りの広さ', '広い所', '狭い所'],
  brace: ['装具', '使った', '使わなかった'],
};
export const AREAS = {
  heel: 'かかと',
  ball: '親指の付け根',
  edge: '小指側',
  toes: '足指',
  plantar: '足裏全体',
  ankle: '足首',
  knee: '膝',
  hip: '股関節',
  upper: '肩・わき',
  hand: '手指',
};
export const SCALE = [
  'はっきり分かる',
  '少し分かりにくい',
  'かなり鈍い',
  'ほとんど分からない',
  '判断できない',
];
export const SENSATIONS = {
  ...Object.fromEntries(Object.entries(AREAS).map(([id, label]) => [id, [label + 'の感覚', ...SCALE]])),
  sole: ['足裏で床を感じた場所', 'かかと', '足裏全体', '親指の付け根', '指先', '感じにくい', 'わからない'],
  weight: ['体重が移る感じ', '移りやすい', '移りにくい', 'わからない'],
  leg: ['脚の感じ', 'ふわっと軽い', '重い', '突っ張る', 'わからない'],
  shoulder: ['肩・わきの感じ', '力が抜けている', '力が入る', 'わからない'],
  fingers: ['手指の感じ', 'ゆるんでいる', '握り込む感じ', 'わからない'],
};
const phaseKeys = ['footContact', 'acceptWeight', 'midSupport', 'footOff', 'midSwing', 'nextContact'];
function choices(fields, source) {
  const result = {};
  for (const [key, options] of Object.entries(fields)) {
    const n = source?.[key];
    if (Number.isInteger(n) && n > 0 && n < options.length) result[key] = n;
  }
  return result;
}
export function observationsOf(input) {
  const phases = {};
  for (const id of phaseKeys) {
    const row = choices(SENSATIONS, input?.phases?.[id]);
    if (Object.keys(row).length) phases[id] = row;
  }
  return { conditions: choices(CONDITIONS, input?.conditions), phases };
}

export function comparisonRows(a, b, phases, feelings) {
  const rows = [];
  const add = (title, fields, first, second) => {
    for (const [key, options] of Object.entries(fields)) {
      const x = first?.[key],
        y = second?.[key];
      if (!x && !y) continue;
      rows.push([title, options[0], options[x] || '未選択', options[y] || '未選択']);
    }
  };
  add('歩いたとき', CONDITIONS, a?.observations.conditions, b.observations.conditions);
  add('全体', feelings, a?.feelings, b.feelings);
  for (const phase of phases) {
    add(phase.label, SENSATIONS, a?.observations.phases[phase.id], b.observations.phases[phase.id]);
  }
  return rows;
}
