import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT, normalize } from '../v0.6/patterns.js';
import { encodeSettings, decodeSettings } from '../v0.6/settings.js';
import { DISCLAIMER, PATTERNS, PHASES, grade, parseInput, prompt, validate } from './analysis.js';
import { MAX_BYTES, MAX_REPORT_BYTES } from './record.js';
import { SOURCES, tally, reviewFor, sourceLinks, sourceOf } from './benchmarks.js';
import { example } from './examples.js';
import { delta, jsonReport, markdown } from './report.js';
import { phaseAt, timeAt, validRange, phases, previewMotion, detailConfig } from './motion.js';

test('接地2点の逆転・動画外・未設定を拒否し、動画⇔3Dを往復する', () => {
  for (const pair of [
    [null, 1],
    [2, 1],
    [1, 1],
    [-1, 1],
    [1, 6],
    [1, 1.05],
    [NaN, 3],
  ])
    assert(!validRange(...pair, 5));
  assert(validRange(0, 1, 5));
  for (let i = 0; i <= 100; i++)
    assert(Math.abs(phaseAt(timeAt(i / 100, 1.25, 2.9), 1.25, 2.9) - i / 100) < 1e-8);
  assert.equal(phaseAt(0, 1, 3), 0);
  assert.equal(timeAt(2, 1, 3), 3);
});
test('支持時間が変わっても全8相を選択できる', () => {
  for (const side of ['right', 'left'])
    for (const reducedSupport of [0, 45, 100]) {
      const timeline = phases(normalize({ side, mode: 'detail', detail: { reducedSupport } }));
      PHASES.forEach((_, i) => assert.equal(timeline.index(timeline.middle(i)), i));
      assert.equal(timeline.index(1), 0);
    }
});
test('装具比較は1本の4章。元の2本は別URLで、装具記載のない動画を「なし」と扱わない', () => {
  const chapters = sourceLinks(sourceOf('khuHQ-Nx5bM'));
  assert.deepEqual(
    chapters.map(({ label, href }) => [label, new URL(href).search]),
    [
      ['AFOなし 通常 0:00', '?v=khuHQ-Nx5bM&t=0s'],
      ['AFOあり 通常 3:06', '?v=khuHQ-Nx5bM&t=186s'],
      ['AFOなし 1/4速 0:37', '?v=khuHQ-Nx5bM&t=37s'],
      ['AFOあり 1/4速 3:53', '?v=khuHQ-Nx5bM&t=233s'],
    ],
  );
  for (const [id, title, count] of [
    ['IV_IsstW-gA', 'AFO記載なし（3分27秒）', 3],
    ['7jJVj2ZNk_E', 'AFOあり（3分42秒）', 4],
  ]) {
    const ref = sourceOf(id);
    assert(ref.title.includes(title));
    assert.deepEqual(sourceLinks(ref), [{ label: ref.title, href: 'https://www.youtube.com/watch?v=' + id }]);
    const review = { id, marks: Array(count).fill('一致') };
    const saved = jsonReport({ ...example(false), sample: false, review });
    assert.deepEqual(parseInput(saved).review, review);
  }
});
test('10教材の情報・正解を指示文に渡さない。雛形は8相、7所見', () => {
  assert.equal(new Set(SOURCES.map((s) => s.id)).size, 10);
  assert.deepEqual(
    [0, 1, 2].map((i) => SOURCES.filter((s) => s.group === i).length),
    [6, 2, 2],
  );
  const p = prompt();
  for (const s of SOURCES) assert(!p.includes(s.id) && !p.includes(s.note));
  const template = JSON.parse(p.slice(p.indexOf('{')));
  assert.deepEqual(
    template.phase_observations.map((r) => r.phase),
    PHASES,
  );
  assert.deepEqual(
    template.gait_deviations.map((r) => r.pattern),
    Object.keys(PATTERNS),
  );
});
test('JSONとコードフェンス、旧形式の2相要約、順不同に対応する', () => {
  const data = example(false).data;
  delete data.phase_observations;
  data.gait_deviations.reverse();
  for (const r of data.gait_deviations) {
    delete r.side;
    delete r.time_sec;
  }
  const result = parseInput('```json\n' + JSON.stringify(data) + '\n```').data;
  assert.equal(result.gait_deviations[0].pattern, 'circumduction');
  assert.equal(result.gait_deviations[0].side, 'unknown');
  assert.equal(result.phase_observations.length, 0);
});
test('左右それぞれの8相と、反対脚の所見を維持する', () => {
  const data = example(false).data;
  data.phase_observations.push(...data.phase_observations.map((p) => ({ ...p, side: 'left' })));
  data.phase_observations[10].objective = '左膝屈曲';
  const saved = validate(data);
  assert.equal(saved.phase_observations.length, 16);
  assert(
    saved.phase_observations.some(
      (p) => p.side === 'left' && p.phase === '立脚中期' && p.objective === '左膝屈曲',
    ),
  );
});
test('不明とfalse、観察不可と0を区別。左右・相が異なる比較を保留する', () => {
  const d = example(false).data.metadata.assistive_devices;
  assert.equal(d.afo_detected, false);
  assert.equal(d.cane_detected, null);
  assert.equal(grade('none'), 0);
  assert.equal(grade('not_observable'), null);
  const row = example(false).data.gait_deviations[0];
  assert.equal(delta(row, { ...row, severity: 'not_observable' }), '比較不可');
  assert.equal(delta(row, { ...row, side: 'left' }), '条件確認');
  assert.equal(delta(row, { ...row, phase: 'stance' }), '条件確認');
  assert.equal(delta(row, { ...row, severity: 'mild' }), '−1');
});
test('破損、不足、重複、異常な時刻、大きすぎる入力を拒否する', () => {
  for (const change of [
    (d) => d.gait_deviations.pop(),
    (d) => (d.gait_deviations[1] = d.gait_deviations[0]),
    (d) => d.phase_observations.pop(),
    (d) => (d.phase_observations[1].phase = PHASES[0]),
    (d) => (d.gait_deviations[0].severity = 'constructor'),
    (d) => (d.gait_deviations[1].time_sec = -0.1),
    (d) => (d.gait_deviations[0].observed_evidence = ''),
    (d) => (d.metadata.assistive_devices.afo_detected = 'false'),
    (d) => (d.segments = [{ start_sec: 20, end_sec: 1, view: 'lateral', speed: 'normal' }]),
  ]) {
    const d = example(true).data;
    change(d);
    assert.throws(() => validate(d));
  }
  for (const text of ['{', 'null', '[]', 'x'.repeat(525000), encodeSettings(normalize(DEFAULT), 0)])
    assert.throws(() => parseInput(text));
});
test('3D反映は同側と対応する相だけ。元設定・観察不可・左右不明を保護する', () => {
  const c = detailConfig(normalize({ ...DEFAULT, level: 0 }));
  c.detail.kneeHyperextension = 55;
  const r = example(true).data;
  r.gait_deviations[2].side = 'unknown';
  r.gait_deviations[3].phase = 'stance';
  const { next } = previewMotion(c, r);
  assert.equal(next.detail.kneeHyperextension, 55);
  assert.equal(next.detail.circumduction, 35);
  assert.equal(next.detail.toeClearance, 0);
  assert.equal(next.detail.hipHiking, 0);
  assert.equal(c.detail.circumduction, 0);
  assert.equal(previewMotion({ ...c, side: 'left' }, r).changes.length, 0);
  const text = encodeSettings(next, 0, null, true);
  assert(!text.includes('observations') && !text.includes('feelings'));
  assert.equal(decodeSettings(text).config.detail.circumduction, 35);
});
test('照合結果の分母は確認可能項目だけ。解説動画は対象外', () => {
  const record = reviewFor('NCxMLMHsYkQ', ['一致', '不一致', '観察不可', 'その他']);
  assert.equal(tally(record.marks), '一致 1 / 比較可能 2 件　観察不可 1 件　未確認 2 件');
  assert.equal(reviewFor('nZVydCHBqNY'), null);
});
test('再読込と免責、資料との照合、模擬ラベル、未知フィールド削除、Markdownの文字処理', () => {
  const a = example(false),
    b = example(true);
  a.data.overall_summary_ja = '<img src=x> [link](file)';
  a.sample = false;
  a.review = reviewFor('NCxMLMHsYkQ', ['一致']);
  const result = parseInput(jsonReport(a));
  assert.deepEqual(result, a);
  assert(parseInput(jsonReport(b)).sample);
  const md = markdown([
    ['A', result],
    ['B', b],
  ]);
  assert(!md.includes('<img') && !md.includes('[link]('));
  assert(md.includes('模擬') && md.includes('対象外') && md.includes('左立脚中期'));
  assert(md.includes(DISCLAIMER) && jsonReport(b).includes(DISCLAIMER));
  const safe = validate({ ...a.data, filename: 'private.mp4', video: 'data:video' });
  assert(!JSON.stringify(safe).includes('private.mp4'));
});

// Fill retained fields with UTF-8 content, not whitespace or extra keys that validation discards.
function sizedInput(bytes, serialize = JSON.stringify) {
  const data = example(false).data;
  data.limitations = Array(40).fill('歩'.repeat(2500));
  let remaining = bytes - Buffer.byteLength(serialize(data));
  for (const row of data.phase_observations) {
    for (const key of ['objective', 'assessment', 'opposite_phase']) {
      const n = Math.min(2500 - row[key].length, Math.floor(remaining / 3));
      row[key] += '左'.repeat(n);
      remaining -= n * 3;
    }
  }
  for (const row of data.gait_deviations) {
    for (const key of ['observed_evidence', 'biomechanical_note']) {
      const n = Math.min(2500 - row[key].length, Math.floor(remaining / 3));
      row[key] += '膝'.repeat(n);
      remaining -= n * 3;
    }
  }
  data.overall_summary_ja += 'a'.repeat(remaining);
  const text = serialize(data);
  assert.equal(Buffer.byteLength(text), bytes);
  return text;
}

test('512 KiBちょうどの解析を保存し、照合結果を加えても繰り返し読み戻せる', () => {
  const text = sizedInput(MAX_BYTES);
  assert.throws(() => parseInput(text + ' '), /512 KiB/);
  const record = parseInput(text);
  const saved = jsonReport(record);
  assert(Buffer.byteLength(saved) > MAX_BYTES);
  assert.deepEqual(parseInput(saved), record);
  record.review = reviewFor('NCxMLMHsYkQ', Array(5).fill('観察不可'));
  const withReview = jsonReport(record);
  assert(Buffer.byteLength(withReview) <= MAX_REPORT_BYTES);
  assert.deepEqual(parseInput(withReview), record);
  assert.equal(jsonReport(parseInput(withReview)), withReview);
});

test('保存形式の上限まで照合欄を確保し、1バイトでも不足する場合は受け入れない', () => {
  const review = reviewFor('NCxMLMHsYkQ', Array(5).fill('観察不可'));
  const wrap = (data) => jsonReport({ data, sample: false, review });
  const text = sizedInput(MAX_REPORT_BYTES, wrap);
  const record = parseInput(text);
  assert.equal(jsonReport(record), text);
  assert.throws(() => parseInput(text + ' '), /サイズ/);
  record.review = null;
  record.data.overall_summary_ja += 'a';
  const short = jsonReport(record);
  assert(Buffer.byteLength(short) < MAX_REPORT_BYTES);
  assert.throws(() => parseInput(short), /再保存/);
});
