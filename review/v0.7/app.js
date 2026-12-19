import { $, node, button, pressed, ask, notify, download } from './ui.js';
import {
  DISCLAIMER,
  MAX_REPORT_BYTES,
  parseInput,
  prompt,
  SIDES,
  PATTERNS,
  PERIODS,
  VIEWS,
  SPEEDS,
  grade,
  degree,
  device,
  stamp,
} from './analysis.js';
import { GROUPS, SOURCES, VERDICTS, reviewFor, sourceLinks, sourceOf, tally } from './benchmarks.js';
import { example } from './examples.js';
import { jsonReport, markdown, delta } from './report.js';
import { setupViewer } from './video.js';

const viewer = setupViewer();
const slots = { A: null, B: null };
const entries = () => Object.entries(slots).filter(([, r]) => r);
let current = 'A',
  destination = 'A';
$('disclaimer').textContent = DISCLAIMER;
function hand(right) {
  document.body.classList.toggle('right', right);
  $('hand').textContent = right ? '右手操作' : '左手操作';
  $('hand').title = right ? '左手操作に変更' : '右手操作に変更';
}
try {
  hand(localStorage.getItem('ippo.v07.hand') === 'right');
} catch {
  hand(false);
}
$('hand').onclick = () => {
  const right = !document.body.classList.contains('right');
  hand(right);
  try {
    localStorage.setItem('ippo.v07.hand', right ? 'right' : 'left');
  } catch {
    /* usable in memory */
  }
};
function selectSlot(slot) {
  destination = slot;
  for (const b of document.querySelectorAll('[data-slot]')) {
    pressed(b, b.dataset.slot === slot);
    b.textContent = b.dataset.slot + (slots[b.dataset.slot] ? '（使用中）' : 'に入れる');
  }
  $('occupied').textContent = slots[slot] ? '取り込み前に上書きの確認があります。' : '';
  $('parseError').textContent = '';
}
function go(id) {
  notify();
  if (id !== 'viewer') viewer.pause();
  for (const el of document.querySelectorAll('.page')) el.hidden = el.id !== id;
  for (const b of document.querySelectorAll('[data-tab]')) pressed(b, b.dataset.tab === id);
  if (id === 'link') selectSlot(!slots.A ? 'A' : !slots.B ? 'B' : current);
  if (id === 'results') renderResults();
  window.scrollTo(0, 0);
}
for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => go(b.dataset.tab);
for (const b of document.querySelectorAll('[data-slot]')) b.onclick = () => selectSlot(b.dataset.slot);
$('addResult').onclick = () => {
  go('link');
  $('destination').scrollIntoView({ block: 'center' });
};
$('prompt').value = prompt();
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('prompt').value);
    notify('指示文をコピーしました。ChatGPTに動画と一緒に貼り付けてください。');
  } catch {
    $('showPrompt').open = true;
    $('prompt').focus();
    $('prompt').select();
    $('prompt').setSelectionRange(0, $('prompt').value.length);
    notify('指示文を選択しました。端末の「コピー」を使うか、テキストで保存してください。');
  }
};
$('savePrompt').onclick = () => download('ippo-prompt.txt', $('prompt').value, 'text/plain');

async function importRecord(text, slot) {
  const record = parseInput(text);
  if (
    slots[slot] &&
    !(await ask(
      slot + 'を入れ替えますか？',
      '現在の所見と手動の照合記録は失われます。必要なら先にJSONを保存してください。',
      '入れ替える',
    ))
  )
    return;
  slots[slot] = record;
  current = slot;
  $('paste').value = '';
  go('results');
}
function parseFailure(error) {
  $('parseError').textContent = error.message;
  $('parseError').scrollIntoView({ block: 'nearest' });
}
$('openResult').onclick = () => $('resultFile').click();
$('resultFile').onchange = async (event) => {
  const file = event.target.files[0],
    slot = destination;
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > MAX_REPORT_BYTES)
      throw Error('解析JSONは512 KiB以内、アプリで保存したJSONは544 KiB以内で指定してください。');
    await importRecord(await file.text(), slot);
  } catch (error) {
    parseFailure(error);
  }
};
$('importText').onclick = () => importRecord($('paste').value, destination).catch(parseFailure);
async function tryExample() {
  if (
    entries().length &&
    !(await ask(
      'AとBを見本に替えますか？',
      '現在の2枠の内容が失われます。必要な所見は先にJSONで保存してください。',
      '見本に替える',
    ))
  )
    return;
  slots.A = example(false);
  slots.B = example(true);
  current = 'A';
  go('results');
}
$('tryExample').onclick = tryExample;

function card(title) {
  const el = node('article', '', 'card');
  el.append(node('h3', title));
  return el;
}
function row(...children) {
  const el = node('div', '', 'row');
  el.append(...children);
  return el;
}
function meter(slot, deviation) {
  const box = node('div'),
    value = grade(deviation.severity);
  box.append(node('span', slot + '　' + degree(deviation)));
  const bar = node('div', '', 'meter ' + slot.toLowerCase());
  bar.setAttribute('aria-hidden', 'true');
  if (value == null) bar.classList.add('na');
  else for (let i = 0; i < 3; i++) bar.append(node('i', '', i < value ? 'on' : ''));
  box.append(bar);
  return box;
}
function chart() {
  const two = slots.A && slots.B;
  const el = card(two ? '7項目の比較　A → B' : '7項目の所見');
  const mixed = two && slots.A.sample !== slots.B.sample;
  if (mixed) el.append(node('p', '模擬結果と取り込み結果が混在しています。差は表示しません。', 'notice'));
  for (const [id, label] of Object.entries(PATTERNS)) {
    const line = node('div', '', two ? 'chartline' : 'chartline single');
    line.append(node('b', label));
    const pair = entries().map(([slot, record]) => {
      const d = record.data.gait_deviations.find((x) => x.pattern === id);
      line.append(meter(slot, d));
      return d;
    });
    if (two) line.append(node('span', mixed ? '対象外' : delta(...pair)));
    el.append(line);
  }
  el.append(
    node(
      'p',
      '0〜3は説明用の段階です。斜線は観察不可です。' +
        (two ? ' B−Aは同じ側・相での段階差です。画角・速度・対象者が一致するか確認してください。' : ''),
    ),
  );
  return el;
}
function observation(title, sub, fact, note, time, sample) {
  const el = node('div', '', 'observation');
  const head = row(node('h4', title));
  if (!sample && time != null)
    head.append(
      button(
        stamp(time) + 'へ',
        async () => {
          if (await viewer.jump(time)) go('viewer');
        },
        'soft',
      ),
    );
  el.append(head, node('small', sub));
  for (const [key, text] of [
    ['観察事実', fact],
    ['解釈', note],
  ]) {
    const p = node('p');
    p.append(node('strong', key), document.createTextNode(text || '記載なし'));
    el.append(p);
  }
  return el;
}
function details(label) {
  const el = node('details');
  el.append(node('summary', label));
  return el;
}
function reviewPanel(record) {
  const el = card('参考所見と照合する');
  el.append(
    node(
      'p',
      '投稿者の説明などを参考に、項目ごとに手動で照合します。医学的な正解率を示すものではありません。',
    ),
  );
  const choose = node('select');
  choose.setAttribute('aria-label', '照合する動画');
  choose.add(new Option('資料を選ぶ', ''));
  for (const ref of SOURCES.filter((s) => s.checks.length)) choose.add(new Option(ref.title, ref.id));
  choose.value = record.review?.id ?? '';
  const body = node('div');
  function show() {
    body.replaceChildren();
    if (!record.review) return;
    const { id, marks } = record.review,
      ref = sourceOf(id);
    const counts = node('p', tally(marks), 'tag');
    body.append(node('p', ref.note));
    ref.checks.forEach((check, i) => {
      const label = node('label', check, 'review'),
        choice = node('select');
      for (const v of VERDICTS) choice.add(new Option(v, v));
      choice.value = marks[i];
      choice.onchange = () => {
        marks[i] = choice.value;
        counts.textContent = tally(marks);
      };
      label.append(choice);
      body.append(label);
    });
    body.append(counts);
  }
  choose.onchange = async () => {
    if (
      record.review?.marks.some((x) => x !== '未確認') &&
      !(await ask('照合先を変えますか？', '手動で付けた判定はリセットされます。', '変更する'))
    ) {
      choose.value = record.review.id;
      return;
    }
    record.review = reviewFor(choose.value);
    show();
  };
  show();
  el.append(choose, body);
  return el;
}
function summaryFor(slot, record) {
  const m = record.data.metadata,
    d = m.assistive_devices;
  const box = card(slot + (record.sample ? '　模擬結果（架空の例）' : '　取り込み結果（未検証）'));
  box.append(
    node(
      'p',
      m.camera_views.map((v) => VIEWS[v]).join('・') +
        '　' +
        SPEEDS[m.playback_speed] +
        '　AFO ' +
        device(d.afo_detected) +
        '　杖 ' +
        device(d.cane_detected),
    ),
  );
  if (d.notes) box.append(node('p', d.notes));
  box.append(node('p', record.data.overall_summary_ja));
  const info = details('推定麻痺側・撮影区間・観察の限界');
  info.open = true;
  info.append(
    node('p', '推定麻痺側　' + SIDES[m.estimated_affected_side] + '　' + m.affected_side_rationale),
  );
  for (const s of record.data.segments)
    info.append(
      node(
        'p',
        stamp(s.start_sec) + '〜' + stamp(s.end_sec) + '　' + VIEWS[s.view] + ' / ' + SPEEDS[s.speed],
      ),
    );
  for (const l of record.data.limitations) info.append(node('p', l));
  box.append(info);
  return box;
}
function renderResults() {
  const body = $('resultBody');
  body.replaceChildren();
  if (!entries().length) {
    const empty = card('まだ所見がありません');
    empty.append(
      node('p', 'JSONを取り込むか、2件の架空の例を使って比較できます。'),
      row(
        button('見本の所見を試す', tryExample, 'primary'),
        button('ChatGPT連携へ', () => go('link')),
      ),
    );
    body.append(empty);
    return;
  }
  const slot = current,
    record = slots[slot],
    r = record.data;
  const switches = node('div', '', 'switch');
  for (const [id, rec] of entries()) {
    const btn = button(
      id +
        (rec.sample ? '・模擬' : '・取込') +
        '　AFO ' +
        device(rec.data.metadata.assistive_devices.afo_detected),
      () => {
        current = id;
        renderResults();
      },
    );
    pressed(btn, id === slot);
    switches.append(btn);
  }
  body.append(switches, summaryFor(slot, record), chart());
  const controls = card(slot + 'の所見を使う');
  const apply = button(
    viewer.side() + '脚への反映を確認',
    async () => {
      if (await viewer.apply(record, slot)) go('viewer');
    },
    'soft',
  );
  controls.append(
    row(
      button(slot + 'をJSON保存', () => download('ippo-' + slot + '.json', jsonReport(record)), 'primary'),
      button(entries().length === 2 ? 'A/BをMarkdown保存' : 'Markdown保存', () =>
        download('ippo-report.md', markdown(entries()), 'text/markdown'),
      ),
      apply,
    ),
    node(
      'p',
      'JSONは1件ずつ保存します。動画やファイル名は含みません。所見には個人情報が含まれる場合があります。',
    ),
    node('small', '基準の脚は「動画と3D」で変更できます。3Dへの反映は説明用の強調度に限ります。'),
  );
  body.append(controls);
  const phases = card(slot + '　歩行周期の8相');
  phases.append(
    node('p', '立脚期　' + r.phase_summary.stance_phase),
    node('p', '遊脚期　' + r.phase_summary.swing_phase),
  );
  if (!r.phase_observations.length) phases.append(node('p', 'このJSONには8相別の所見がありません。'));
  for (const side of new Set(r.phase_observations.map((p) => p.side))) {
    const leg = details(side === 'unknown' ? '左右不明の8相' : SIDES[side] + '脚の8相');
    for (const p of r.phase_observations.filter((p) => p.side === side))
      leg.append(
        observation(
          p.phase,
          '反対脚　' + p.opposite_phase,
          p.objective,
          p.assessment,
          p.time_sec,
          record.sample,
        ),
      );
    phases.append(leg);
  }
  const facts = card(slot + '　観察事実と解釈');
  for (const d of r.gait_deviations)
    facts.append(
      observation(
        PATTERNS[d.pattern],
        [SIDES[d.side], PERIODS[d.phase], degree(d)].join(' / '),
        d.observed_evidence,
        d.biomechanical_note,
        d.time_sec,
        record.sample,
      ),
    );
  body.append(phases, facts);
  if (!record.sample) body.append(reviewPanel(record));
  body.append(
    button(
      slot + 'の所見を閉じる',
      async () => {
        if (!(await ask(slot + 'を閉じますか？', '未保存の所見と手動の照合内容は消えます。', '閉じる')))
          return;
        slots[slot] = null;
        current = slots.A ? 'A' : 'B';
        renderResults();
        window.scrollTo(0, 0);
      },
      'quiet',
    ),
  );
}
$('sourceCount').textContent = SOURCES.length + '本';
GROUPS.forEach((title, i) => {
  const el = card(title);
  for (const item of SOURCES.filter((s) => s.group === i)) {
    const div = node('div', '', 'source');
    const links = item.chapters ? node('div', '', 'chapters') : div;
    if (item.chapters) div.append(node('h4', item.title));
    for (const { label, href } of sourceLinks(item)) {
      const a = node('a', label + ' ↗');
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      links.append(a);
    }
    const info = node('small', item.channel + '　動画ID ');
    info.append(node('code', item.id));
    div.append(info, node('p', item.note));
    if (item.chapters) div.append(links);
    el.append(div);
  }
  $('sources').append(el);
});
