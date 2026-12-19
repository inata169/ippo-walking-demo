// Reference information stays outside the prompt and model input.
export const GROUPS = ['実写の比較・照合', '動作のデモ', '評価方法の参考'];
export const SOURCES = [
  [
    'khuHQ-Nx5bM',
    '慢性期脳卒中・AFOの有無を見比べる',
    'Mission Gait',
    0,
    '4つのリンクは同じ側面動画（6分30秒）の別の場面です。短下肢装具（AFO）の有無を同じ速度で見比べてください。',
    ['側面のみ', '前半はAFOなし', '後半はAFOあり', '通常とスロー'],
    [
      ['AFOなし', '通常', 0],
      ['AFOあり', '通常', 186],
      ['AFOなし', '1/4速', 37],
      ['AFOあり', '1/4速', 233],
    ],
  ],
  [
    'IV_IsstW-gA',
    '慢性片麻痺・AFO記載なし（3分27秒）',
    'Mission Gait',
    0,
    '投稿者の説明だけでは装具の有無は不明です。側面は0:00から通常、0:30から1/4速。前後は1:47、2:12から。脳腫瘍切除歴の記載があります。',
    ['左片麻痺の記載', '側面と前後', '通常とスロー'],
  ],
  [
    '7jJVj2ZNk_E',
    '慢性片麻痺・AFOあり（3分42秒）',
    'Mission Gait',
    0,
    'タイトルに「Ankle Foot Orthosis (AFO)」と明記されています。側面は0:00から通常、0:32から1/4速。前後は1:48、2:21から。脳腫瘍切除歴の記載があります。',
    ['左片麻痺の記載', 'AFOあり', '側面と前後', '通常とスロー'],
  ],
  [
    'NCxMLMHsYkQ',
    '右片麻痺・左右の動き',
    'Rehabilitation Plus',
    0,
    '投稿者による参照所見。右脚を振り出すときの左膝と上体を確認します。身体重心の実測値はありません。',
    [
      '右片麻痺の記載',
      '右遊脚と左立脚の対応',
      '左立脚中期からの左膝屈曲',
      '体幹の後方変位',
      '頭部の後方変位',
    ],
  ],
  [
    'ihz74Zv6D84',
    '伸展緊張を伴う例',
    'Mission Gait',
    0,
    '側面は0:00から通常、0:25から1/4速。前後は1:17、1:39から。スローでの再掲を別の歩行として数えません。',
    ['側面と前後', '通常とスロー'],
  ],
  [
    'CrToYDUN89A',
    '慢性期CVA・側面のみ',
    'Mission Gait',
    0,
    '0:16から1/4速。横方向の動きが見えないときに観察不可とできるかを確認します。',
    ['側面のみ', '通常とスロー'],
  ],
  [
    'y160w4sAQNw',
    '片麻痺歩行のデモ',
    'onlinemedicalvideo',
    1,
    '腕と脚の動きを分けて記述します。',
    ['上肢の屈曲', '下肢の伸展', '分回し'],
  ],
  ['dc7cnLxbpKU', '分回し歩行のデモ', 'MSK Medicine', 1, '足先が描く軌道に注目します。', ['分回し']],
  [
    'nZVydCHBqNY',
    '歩行分析の手順',
    'すなリハチャンネル',
    2,
    '1:35頃から、振り出す脚と同時に反対側の支持脚にも注目します。',
    [],
  ],
  [
    'RYmpbZVLblE',
    '片麻痺歩行の特徴6選',
    '脳卒中専門リハビリ研究室-SHOW-',
    2,
    '9:15頃からの解説が参考になります。膝の伸展・屈曲・固定を区別します。',
    [],
  ],
].map(([id, title, channel, group, note, checks, chapters]) => ({
  id,
  title,
  channel,
  group,
  note,
  checks,
  chapters,
}));

export function sourceLinks({ id, title, chapters }) {
  const url = 'https://www.youtube.com/watch?v=' + id;
  if (!chapters) return [{ label: title, href: url }];
  return chapters.map(([condition, speed, seconds]) => {
    const time = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    return { label: [condition, speed, time].join(' '), href: url + '&t=' + seconds + 's' };
  });
}

export const VERDICTS = ['未確認', '一致', '不一致', '観察不可'];
export const sourceOf = (id) => SOURCES.find((s) => s.id === id);

export function reviewFor(id, marks = []) {
  const ref = sourceOf(id);
  if (!ref?.checks.length) return null;
  return { id, marks: ref.checks.map((_, i) => (VERDICTS.includes(marks?.[i]) ? marks[i] : VERDICTS[0])) };
}
export function tally(marks) {
  const n = (label) => marks.filter((m) => m === label).length;
  return (
    '一致 ' +
    n('一致') +
    ' / 比較可能 ' +
    (n('一致') + n('不一致')) +
    ' 件　観察不可 ' +
    n('観察不可') +
    ' 件　未確認 ' +
    n('未確認') +
    ' 件'
  );
}
