import {
  exportSlots,
  readBackup,
  restoreSlots,
  loadSlot,
  saveSlot,
  removeSlot,
  slots,
} from './slots.js?v=0.6.4';
import { EXAMPLES, moments, clipEnd } from './episode.js?v=0.6.4';
import { timingFor } from './gait.js?v=0.6.4';
import { AREAS, SCALE, CONDITIONS, SENSATIONS, comparisonRows } from './observations.js?v=0.6.4';
import {
  speedFor,
  FEELINGS,
  FEATURES,
  LEVELS,
  DETAIL_FIELDS,
  normalizeDetail,
  strideFor,
  periodFor,
  featureOf,
} from './patterns.js?v=0.6.4';
import { createState, changeConfig, saveA, toggleA, enterDetail, changeDetail } from './state.js?v=0.6.4';
import { encodeSettings, decodeSettings } from './settings.js?v=0.6.4';
import { phaseById, OBSERVATION_PHASES, cycleAtPhase } from './phases.js?v=0.6.4';
const $ = (id) => document.getElementById(id),
  state = createState();
let scene,
  ready = false,
  frameId = null,
  lastTime = 0,
  lastUI = 0,
  stage = 'preset',
  detailInitialized = false;
const fields = new Map();
let page = 'walk',
  activeArea = 'plantar',
  previous = null,
  lastEdit = null;
let kind = 'trip',
  inClip = false,
  returnTo = null;
const areaButtons = [],
  slotButtons = [];
const getTimes = () => moments(timingFor(state.config).affected);
function remember(key = null) {
  if (state.viewingA) return;
  // One continuous range gesture should be reversible with one tap.
  if (!key || key !== lastEdit) {
    previous = { config: state.config, observationPhase: state.observationPhase, cycles: state.cycles };
    $('undo').disabled = false;
  }
  lastEdit = key;
}
function undo() {
  if (!previous || state.viewingA || inClip) return;
  pause();
  Object.assign(state, previous);
  previous = null;
  lastEdit = null;
  stage = state.config.mode;
  detailInitialized = stage === 'detail';
  sync();
  announce('ひとつ前の状態に戻しました');
}
function loadRecord(data) {
  remember();
  pause();
  state.config = data.config;
  state.cycles = data.cycles;
  state.observationPhase = data.sceneId;
  stage = state.config.mode;
  detailInitialized = stage === 'detail';
  alignPhase();
  sync();
}
function refreshSlots() {
  let count = 0,
    broken = 0;
  for (const { id, open, remove, status } of slotButtons) {
    let stored;
    try {
      stored = loadSlot(id);
    } catch {
      broken++;
      status.textContent = '読込不可';
      open.disabled = true;
      remove.disabled = false;
      continue;
    }
    if (stored) count++;
    status.textContent = stored ? '保存済み' : '未保存';
    open.disabled = !stored;
    remove.disabled = !stored;
  }
  $('backup-export').disabled = !count || broken > 0;
  $('transfer-help').hidden = count > 0 || broken > 0;
  $('slot-info').textContent = broken
    ? '読み込めない枠があります。保存領域の利用制限やデータの破損が考えられます。'
    : count
      ? '保存済み ' + count + ' / 4 枠'
      : '記録なし';
}
function downloadJSON(text, filename) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function setupTransfer() {
  const standalone = () =>
    window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  $('storage-place').textContent = standalone() ? 'ホーム画面版' : 'このブラウザー';
  $('backup-export').onclick = () => {
    pause();
    if (!confirm('保存済みの全枠を1ファイルにまとめます。保存した感覚や状況も含まれます。書き出しますか？'))
      return;
    try {
      downloadJSON(exportSlots(), 'ippo-v06-slots.json');
      $('transfer-status').textContent =
        'もう一方の「保存」で「保存枠を取り込む」を押し、書き出したファイルを選んでください。';
    } catch {
      $('transfer-status').textContent = '保存枠を書き出せませんでした。';
      refreshSlots();
    }
  };
  $('backup-import').onclick = () => {
    pause();
    $('backup-file').click();
  };
  $('backup-file').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const status = $('transfer-status');
    try {
      if (file.size > 100000) throw Error();
      const text = await file.text();
      const entries = readBackup(text);
      const names = entries.map(([id]) => slots[id]).join('、');
      if (
        !confirm(
          '「' +
            names +
            '」を取り込みますか？ 同名の保存枠は上書きされます。感覚や状況を含む場合があります。',
        )
      )
        return;
      try {
        restoreSlots(text);
        $('storage-status').textContent = '';
        status.textContent = '「' + names + '」を取り込みました。上の「開く」で確認できます。';
        announce('保存枠を取り込みました');
      } catch {
        status.textContent = '書き込めませんでした。保存領域を確認してください。';
      }
      refreshSlots();
    } catch {
      status.textContent =
        '取り込めませんでした。保存枠のJSONを選んでください。1件の設定は下の「設定を開く」から読み込みます。';
    } finally {
      e.target.value = '';
    }
  };
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key.startsWith('ippo.v06.')) {
      $('storage-status').textContent = '';
      refreshSlots();
    }
  });
  window.addEventListener('pageshow', refreshSlots);
  window.addEventListener('focus', refreshSlots);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshSlots();
  });
}
function buildSlots() {
  setupTransfer();
  for (const [id, name] of Object.entries(slots)) {
    const row = document.createElement('div'),
      title = document.createElement('strong');
    row.className = 'slot';
    title.textContent = name;
    const status = document.createElement('small');
    title.append(status);
    row.append(title);
    const action = (text, fn) => {
      const el = document.createElement('button');
      el.textContent = text;
      el.setAttribute('aria-label', name + 'を' + text);
      el.onclick = () => {
        try {
          fn();
          refreshSlots();
        } catch {
          $('storage-status').textContent =
            '端末の保存領域を利用できないか、データが壊れています。ファイル保存をご利用ください。';
        }
      };
      row.append(el);
      return el;
    };
    const save = action('保存', () => {
      pause();
      const include = $('include-notes').checked;
      if (
        !confirm(
          '「' +
            name +
            '」に' +
            (include ? '感覚と状況を含めて' : '動きだけを') +
            '保存しますか？ 以前の内容は上書きされます。',
        )
      )
        return;
      saveSlot(id, state, include);
      announce('「' + name + '」の保存を確認しました');
      $('storage-status').textContent =
        '「' + name + '」に保存しました。' + (id === 'usual' ? '次回起動時に表示します。' : '');
    });
    const open = action('開く', () => {
      const data = loadSlot(id);
      if (!data) {
        $('storage-status').textContent = 'この保存枠は空です。';
        return;
      }
      if (state.viewingA) {
        if (!confirm('比較のAを残して、Bに「' + name + '」を開きますか？')) return;
        toggleA(state);
      }
      loadRecord(data);
      $('storage-status').textContent = '「' + name + '」を開きました。';
      go('walk');
      announce('「' + name + '」を開きました');
    });
    const remove = action('消す', () => {
      if (!confirm('この端末に保存した「' + name + '」を削除しますか？')) return;
      removeSlot(id);
      $('storage-status').textContent = '「' + name + '」の保存を削除しました。';
    });
    save.setAttribute('aria-label', name + 'に保存');
    slotButtons.push({ id, open, remove, status });
    $('slots').append(row);
  }
  $('factory').onclick = () => {
    loadRecord({ config: createState().config, cycles: 0, sceneId: null });
    go('walk');
    announce('最初の見本に戻しました。端末の保存は残ります。');
  };
  refreshSlots();
  try {
    const usual = loadSlot('usual');
    if (usual) {
      state.config = usual.config;
      state.cycles = usual.cycles;
      state.observationPhase = usual.sceneId;
      stage = state.config.mode;
      detailInitialized = stage === 'detail';
      alignPhase();
      $('preset-status').textContent = '保存した「いつも」で開始しました。';
    }
  } catch {
    $('preset-status').textContent = 'いつもの設定を開けないため見本を表示します。';
  }
}
function syncMap() {
  const record = state.config.observations.phases[state.observationPhase] ?? {};
  $('body-map').classList.toggle('left', state.config.side === 'left');
  document.querySelectorAll('[data-area]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.area === activeArea));
    b.dataset.marked = String(Boolean(record[b.dataset.area]));
    b.setAttribute(
      'aria-label',
      AREAS[b.dataset.area] + ' ' + (SCALE[record[b.dataset.area] - 1] || '未記録'),
    );
  });
  $('area-label').textContent =
    (state.config.side === 'left' ? '左' : '右') + '・' + AREAS[activeArea] + 'の感覚';
  areaButtons.forEach((button, n) => {
    button.disabled = state.viewingA;
    button.setAttribute('aria-pressed', String((record[activeArea] ?? 0) === n));
  });
}
function buildMap() {
  for (const b of document.querySelectorAll('[data-area]'))
    b.onclick = () => {
      activeArea = b.dataset.area;
      syncMap();
      if (matchMedia('(max-width:880px)').matches) {
        const top = document.querySelector('.viewer').getBoundingClientRect().height;
        window.scrollBy(0, $('scale').getBoundingClientRect().top - top - 6);
      } else $('scale').scrollIntoView({ block: 'nearest' });
    };
  ['未記録', ...SCALE].forEach((text, n) => {
    const button = document.createElement('button');
    button.textContent = text;
    button.onclick = () => {
      const id = state.observationPhase,
        { conditions, phases } = state.config.observations;
      if (!id || state.viewingA) return;
      change({
        observations: { conditions, phases: { ...phases, [id]: { ...phases[id], [activeArea]: n } } },
      });
    };
    areaButtons.push(button);
    $('scale-options').append(button);
  });
}
const explanations = {
  usual: '同じ条件で普段の一歩を表示します。',
  low: '足先が低く通る例です。床には触れません。',
  brush: '靴の先が床を擦りながら前へ進みます。',
  catch: '靴の先が一時的に止まり、その後ふたたび前に進みます。',
  trip: '足先が止まったあと、上体が前に傾き、次の接地後に姿勢を戻す一例です。',
};
function clipSeek(time) {
  pause();
  state.cycles = time;
  draw();
}
function runClip(from) {
  pause();
  state.cycles = from;
  state.running = true;
  playback();
  draw();
}
function setKind(name) {
  kind = name;
  scene?.setExample(name);
  for (const b of document.querySelectorAll('[data-kind]'))
    b.setAttribute('aria-pressed', String(b.dataset.kind === kind));
  $('example-info').textContent = explanations[kind];
  draw();
}
function go(next) {
  pause();
  clearTimeout(timer);
  $('status').textContent = '';
  if (inClip && next !== 'trip') {
    scene?.setExample('usual');
    inClip = false;
    state.cycles = returnTo.cycles;
    state.observationPhase = returnTo.phase;
    $('rate').value = returnTo.rate;
    scene?.restoreCamera(returnTo.camera);
    syncFocus();
    document
      .querySelectorAll('[data-view]')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === returnTo.view)));
  }
  page = next;
  document.body.dataset.page = page;
  for (const b of document.querySelectorAll('nav [data-page]')) {
    b.setAttribute('aria-pressed', String(b.dataset.page === page));
    $(b.dataset.page).hidden = b.dataset.page !== page;
  }
  $(page === 'notes' ? 'phases-notes' : 'phases-home').append($('phases-group'));
  if (page === 'trip' && !inClip) {
    returnTo = {
      camera: scene?.cameraState(),
      view: document.querySelector('[data-view][aria-pressed=true]')?.dataset.view,
      cycles: state.cycles,
      phase: state.observationPhase,
      rate: $('rate').value,
    };
    inClip = true;
    state.observationPhase = null;
    state.cycles = getTimes().touch;
    $('rate').value = '.3';
    setKind(kind);
    view('side');
  }
  if (page === 'notes' && document.querySelector('[data-view=face][aria-pressed=true]')) view('angle');
  if (page === 'notes' && !state.observationPhase) {
    const nearest = OBSERVATION_PHASES.map((p) => ({
      id: p.id,
      time: cycleAtPhase(state.cycles, p.id, state.config),
    })).sort((a, b) => Math.abs(a.time - state.cycles) - Math.abs(b.time - state.cycles))[0];
    state.observationPhase = nearest.id;
    state.cycles = nearest.time;
  }
  sync();
  window.scrollTo(0, 0);
}
function buildNavigation() {
  document
    .querySelectorAll('nav [data-page],[data-go]')
    .forEach((b) => (b.onclick = () => go(b.dataset.page || b.dataset.go)));
  $('undo').onclick = undo;
  const hand = (right) => {
    document.body.classList.toggle('right', right);
    $('handed').textContent = right ? '右手操作' : '左手操作';
    $('handed').setAttribute('aria-label', right ? '左手操作に切り替える' : '右手操作に切り替える');
  };
  try {
    hand(localStorage.getItem('ippo.v06.hand') === 'right');
  } catch {
    hand(false);
  }
  $('handed').onclick = () => {
    const right = !document.body.classList.contains('right');
    hand(right);
    try {
      localStorage.setItem('ippo.v06.hand', right ? 'right' : 'left');
    } catch {
      announce('今回はこの画面だけで切り替えます');
    }
  };
  for (const [id, name] of Object.entries(EXAMPLES)) {
    const b = document.createElement('button');
    b.textContent = name;
    b.dataset.kind = id;
    b.onclick = () => {
      pause();
      setKind(id);
    };
    $('examples').append(b);
  }
  $('replay').onclick = () => runClip(getTimes().start);
  $('run-example').onclick = () => runClip(0);
  $('scrub').oninput = () =>
    clipSeek(getTimes().start + ((clipEnd - getTimes().start) * Number($('scrub').value)) / 1000);
  for (const b of document.querySelectorAll('[data-moment]'))
    b.onclick = () => clipSeek(getTimes()[b.dataset.moment]);
  buildSlots();
  buildMap();
}

let timer;
function announce(text) {
  clearTimeout(timer);
  $('status').textContent = text;
  timer = setTimeout(() => ($('status').textContent = ''), 2800);
}
function pause() {
  if (state.running) draw();
  state.running = false;
  state.stepTarget = null;
  playback();
}
function playback() {
  $('play').textContent = state.running ? '止まる' : '歩く';
  $('play').setAttribute('aria-pressed', String(state.running));
}
function syncObservationPhase() {
  syncNotes();
  document
    .querySelectorAll('[data-observation-phase]')
    .forEach((button) =>
      button.setAttribute('aria-pressed', String(button.dataset.observationPhase === state.observationPhase)),
    );
}
function updateUI(p) {
  $('event-label').hidden = !inClip;
  if (inClip) {
    const start = getTimes().start;
    $('scrub').value = (1000 * (state.cycles - start)) / (clipEnd - start);
    $('event-label').textContent = p.event.label || (state.cycles < start ? '普通の歩き' : EXAMPLES[kind]);
  }
  const n = Math.round((state.cycles % 1) * 100);
  $('phase').value = n;
  $('phase-value').textContent = n + '%';
  $('phase-label').textContent = p.event.contact ? '足先が床に接触' : p.support.label;
  $('distance').textContent = p.distance.toFixed(1) + ' / 20 m';
  $('constraint-note').hidden = !p.constrained;
  const a = p[state.config.side];
  $('gait-readout').textContent =
    'モデル内の姿勢：膝 ' +
    ((a.kneeAngle * 180) / Math.PI).toFixed(1) +
    '°（＋曲がる／−反る）・足先 ' +
    ((a.pitch * 180) / Math.PI).toFixed(1) +
    '°（＋下向き）';
  for (const side of ['left', 'right']) {
    $(side + '-bar').style.transform = 'scaleX(' + p.support[side] + ')';
    $(side + '-contact').textContent = p[side].contact ? '接地中' : '振り出し';
    $(side + '-duration').textContent =
      (side === 'left' ? '左' : '右') +
      '足：接地 ' +
      Math.round(p[side].stance * 100) +
      '% ／ 振り出し ' +
      Math.round((1 - p[side].stance) * 100) +
      '%';
    $(side + '-timeline').style.width = p[side].stance * 100 + '%';
  }
  $('cane-contact').textContent = state.config.cane
    ? '杖：' + (p.cane.contact ? '接地中' : '移動中') + '（' + (p.cane.side === 'left' ? '左' : '右') + '手）'
    : '杖：なし';
}
function draw() {
  if (scene) updateUI(scene.render(state.config, state.cycles));
}
function syncComparison() {
  const a = state.a,
    b = state.viewingA ? state.b : state.config;
  $('import-b').disabled = !a;
  $('save-a').disabled = state.viewingA;
  $('quick-compare').hidden = !a || inClip;
  $('quick-compare').textContent = state.viewingA ? 'A → Bへ' : 'B → Aへ';
  $('quick-compare').setAttribute(
    'aria-label',
    state.viewingA ? '保存したAを表示中、Bに戻る' : '現在のBを表示中、Aに切り替える',
  );
  for (const key of Object.keys(FEELINGS)) $('feel-' + key).value = state.config.feelings[key];
  renderSummary(a, b);
}
function buildObservationControls() {
  for (const [group, fields] of [
    ['conditions', CONDITIONS],
    ['sensations', SENSATIONS],
  ]) {
    for (const [key, options] of Object.entries(fields)) {
      if (key in AREAS) continue;
      const label = document.createElement('label'),
        select = document.createElement('select');
      label.textContent = options[0];
      select.id = 'note-' + key;
      options.forEach((text, i) => select.add(new Option(i ? text : '選ばない', i)));
      select.onchange = () => {
        const { conditions, phases } = state.config.observations;
        const id = state.observationPhase,
          n = Number(select.value);
        if (group === 'conditions')
          change({ observations: { conditions: { ...conditions, [key]: n }, phases } });
        else if (id)
          change({ observations: { conditions, phases: { ...phases, [id]: { ...phases[id], [key]: n } } } });
      };
      label.append(select);
      $(group).append(label);
    }
  }
  $('clear-notes').onclick = () => {
    if (
      window.confirm(
        '表示中の歩いた状況・全場面の感覚・歩き心地を消しますか？ 3Dの設定と保存済みのAは残ります。',
      )
    )
      change({ observations: {}, feelings: {} });
  };
}
function syncNotes() {
  syncMap();
  const { conditions, phases } = state.config.observations;
  const id = state.observationPhase;
  $('scene-notes').hidden = !id;
  $('scene-title').textContent = id ? '「' + phaseById(id).label + '」で感じたこと' : '';
  for (const [fields, values] of [
    [CONDITIONS, conditions],
    [SENSATIONS, phases[id]],
  ]) {
    for (const key of Object.keys(fields)) {
      const select = $('note-' + key);
      if (!select) continue;
      select.value = values?.[key] ?? 0;
      select.disabled = state.viewingA;
    }
  }
  $('clear-notes').disabled = state.viewingA;
  $('notes-count').textContent = Object.keys(phases).length + ' / 6 場面に記録あり';
  for (const button of document.querySelectorAll('[data-observation-phase]')) {
    const key = button.dataset.observationPhase;
    button.textContent = phaseById(key).label + (phases[key] ? ' ✓' : '');
  }
}
function renderSummary(a, b) {
  const box = $('comparison-summary');
  box.replaceChildren();
  const rows = comparisonRows(a, b, OBSERVATION_PHASES, FEELINGS);
  if (!rows.length) return;
  const table = document.createElement('table');
  const describe = (c) => (c.side === 'left' ? '左側' : '右側') + '・杖' + (c.cane ? 'あり' : 'なし');
  const header = table.createTHead().insertRow();
  for (const title of [
    '本人の記録',
    ...(a ? ['A（' + describe(a) + '）'] : []),
    (a ? 'B' : '現在') + '（' + describe(b) + '）',
  ]) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = title;
    header.append(th);
  }
  const body = table.createTBody();
  for (const [title, label, x, y] of rows) {
    const row = body.insertRow(),
      th = document.createElement('th'),
      name = document.createElement('small');
    th.scope = 'row';
    name.textContent = title;
    th.append(name, label);
    row.append(th);
    if (a) row.insertCell().textContent = x;
    row.insertCell().textContent = y;
    if (a && x !== y) row.classList.add('different');
  }
  box.append(table);
}
function alignPhase() {
  if (state.observationPhase) state.cycles = cycleAtPhase(state.cycles, state.observationPhase, state.config);
}
function sync() {
  syncComparison();
  if (page === 'store') refreshSlots();
  $('undo').disabled = !previous || state.viewingA || inClip;
  $('factory').disabled = state.viewingA;
  $('speed').textContent = 'モデル速度 ' + speedFor(state.config).toFixed(2) + ' km/h';
  $('step').disabled = !ready || inClip;
  $('step').hidden = inClip;
  $('reset').setAttribute('aria-label', inClip ? '一歩の直前に戻る' : 'はじめに戻る');
  const c = state.config,
    detail = stage === 'detail';
  document
    .querySelectorAll('[data-feature]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.feature === c.feature)));
  document
    .querySelectorAll('[data-side]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.side === c.side)));
  for (const el of document.querySelectorAll(
    'aside button:not(#export-settings,#export-motion,#import-settings), aside select, aside input:not(#settings-file)',
  ))
    el.disabled = state.viewingA;
  $('preset-panel').hidden = detail;
  $('detail-panel').hidden = !detail;
  $('settings-title').textContent = detail ? 'くわしく調整' : 'かんたん調整';
  $('mode-description').textContent = detail
    ? '見た目を少しずつ調整します。複数の特徴を組み合わせられます。'
    : '自分に近い動きを選びます。歩幅や歩調は「くわしく調整する」へ。';
  $('level').value = c.level;
  $('level-value').textContent = LEVELS[c.level];
  for (const f of DETAIL_FIELDS) {
    const el = fields.get(f.id);
    el.input.value = c.detail[f.id];
    el.output.textContent = c.detail[f.id] + f.unit;
  }
  $('cane').checked = c.cane;
  $('direction').value = c.direction;
  $('timing').value = c.timing;
  $('trunk-options').hidden = c.mode === 'detail' ? c.detail.trunkLean === 0 : c.feature !== 'trunkLean';
  $('hint').textContent =
    c.mode === 'detail'
      ? 'ひとつずつ調整し、同じ瞬間・同じ向きでA/Bを見比べてください。似ていない点は専門職との相談に役立ちます。'
      : featureOf(c).hint;
  $('side-label').textContent = (c.side === 'right' ? '右' : '左') + '側・杖' + (c.cane ? 'あり' : 'なし');
  for (const side of ['left', 'right']) {
    $(side + '-bar').classList.toggle('affected', side === c.side);
    $(side + '-label').textContent = (side === 'left' ? '左' : '右') + '足' + (side === c.side ? ' ●' : '');
  }
  $('toggle-a').disabled = !state.a;
  $('toggle-a').textContent = state.viewingA ? '条件Bへ戻る' : 'Aと見比べる';
  $('compare-label').textContent = state.viewingA
    ? '保存した条件Aを表示中です。調整はBに戻って行えます。'
    : state.a
      ? '条件Aを保存済み。現在の条件Bと比較できます。'
      : '条件Aは未保存です。';
  playback();
  syncObservationPhase();
  draw();
}
function change(patch) {
  remember();
  changeConfig(state, patch);
  alignPhase();
  sync();
}
function choosePreset(patch) {
  if (detailInitialized && !window.confirm('詳細調整を初期化して、選び直しますか？')) return;
  detailInitialized = false;
  change({ ...patch, mode: 'preset', detail: normalizeDetail({}) });
}
function setPhase(n, observationPhase = null) {
  pause();
  state.observationPhase = observationPhase;
  state.cycles = Math.floor(state.cycles) + Math.max(0, Math.min(99.999999, n)) / 100;
  syncObservationPhase();
  draw();
}
function selectObservationPhase(id) {
  const phase = OBSERVATION_PHASES.find((item) => item.id === id);
  state.cycles = cycleAtPhase(state.cycles, id, state.config);
  state.observationPhase = id;
  pause();
  syncObservationPhase();
  draw();
  announce(phase.label + 'の場面で停止しました。');
}
function reset() {
  if (inClip) {
    clipSeek(getTimes().start);
    return;
  }
  pause();
  state.cycles = 0;
  state.observationPhase = null;
  syncObservationPhase();
  draw();
  announce('出発点へ戻りました。');
}
function syncFocus() {
  $('follow').setAttribute('aria-pressed', String(Boolean(scene?.following)));
  $('follow').textContent = scene?.following ? '全身に戻す' : '足を追う';
}
function view(name) {
  scene?.view(name, state.config, state.cycles * strideFor(state.config));
  syncFocus();
  document
    .querySelectorAll('[data-view]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === name)));
}
function buildControls() {
  buildNavigation();
  buildObservationControls();
  for (const [key, options] of Object.entries(FEELINGS)) {
    const label = document.createElement('label'),
      select = document.createElement('select');
    label.textContent = options[0];
    select.id = 'feel-' + key;
    options.forEach((text, i) => select.add(new Option(i ? text : '選ばない', i)));
    select.onchange = () => change({ feelings: { ...state.config.feelings, [key]: Number(select.value) } });
    label.append(select);
    $('feelings').append(label);
  }
  for (const phase of OBSERVATION_PHASES) {
    const button = document.createElement('button');
    button.textContent = phase.label;
    button.dataset.observationPhase = phase.id;
    button.setAttribute('aria-pressed', 'false');
    button.disabled = true;
    button.onclick = () => selectObservationPhase(phase.id);
    $('observation-phases').append(button);
  }
  for (const f of FEATURES) {
    const b = document.createElement('button');
    b.textContent = f.label;
    b.dataset.feature = f.id;
    b.onclick = () => choosePreset({ feature: f.id });
    $('features').append(b);
  }
  const groups = {};
  for (const name of ['歩幅・歩調・杖', '脚と足首', '骨盤と上体', '肩と肘']) {
    const details = document.createElement('details'),
      title = document.createElement('summary');
    title.textContent = name;
    details.append(title);
    groups[name] = details;
    $('detail-fields').append(details);
  }
  groups['歩幅・歩調・杖'].open = true;
  for (const f of DETAIL_FIELDS) {
    const box = document.createElement('div');
    box.className = 'detail-field';
    const label = document.createElement('label');
    label.htmlFor = 'detail-' + f.id;
    label.textContent = f.label;
    const output = document.createElement('output');
    label.append(output);
    const row = document.createElement('div');
    row.className = 'slider';
    const input = document.createElement('input');
    input.type = 'range';
    input.id = label.htmlFor;
    Object.assign(input, { min: f.min, max: f.max, step: f.step });
    const edit = (n, key) => {
      remember(key);
      changeDetail(state, f.id, n);
      alignPhase();
      detailInitialized = true;
      sync();
    };
    input.oninput = () => edit(Number(input.value), input);
    input.onchange = () => {
      lastEdit = null;
    };
    for (const sign of [-1, 1]) {
      const button = document.createElement('button');
      button.textContent = sign < 0 ? '−' : '＋';
      button.setAttribute('aria-label', f.label + (sign < 0 ? 'を減らす' : 'を増やす'));
      button.onclick = () => edit(state.config.detail[f.id] + sign * f.step);
      row.append(button);
      if (sign < 0) row.append(input);
    }
    const hint = document.createElement('p');
    hint.className = 'meta';
    hint.id = 'hint-' + f.id;
    hint.textContent = f.hint;
    input.setAttribute('aria-describedby', hint.id);
    box.append(label, row, hint);
    const section = ['leftStep', 'rightStep', 'cadence', 'caneTiming'].includes(f.id)
      ? '歩幅・歩調・杖'
      : ['shoulderRaise', 'elbowBend'].includes(f.id)
        ? '肩と肘'
        : ['pelvis', 'hipHiking', 'chest', 'trunkLean', 'sway', 'advance'].includes(f.id)
          ? '骨盤と上体'
          : '脚と足首';
    groups[section].append(box);
    fields.set(f.id, { input, output });
  }
}
function bind() {
  $('enter-detail').onclick = () => {
    remember();
    if (detailInitialized) changeConfig(state, { mode: 'detail' });
    else enterDetail(state);
    detailInitialized = true;
    stage = 'detail';
    alignPhase();
    sync();
    $('settings-title').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };
  $('back-preset').onclick = () => {
    pause();
    stage = 'preset';
    sync();
    $('settings-title').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };
  $('play').onclick = () => {
    if (!ready) return;
    if (state.running) {
      pause();
      return;
    }
    if (inClip) {
      runClip(state.cycles >= clipEnd ? getTimes().start : state.cycles);
      return;
    }
    if (state.cycles * strideFor(state.config) >= 20) reset();
    state.running = !state.running;
    state.stepTarget = null;
    state.observationPhase = null;
    syncObservationPhase();
    playback();
  };
  $('step').onclick = () => {
    if (!ready || inClip) return;
    if (state.cycles * strideFor(state.config) >= 20) reset();
    state.stepTarget = state.cycles + 0.5;
    state.running = true;
    state.observationPhase = null;
    syncObservationPhase();
    playback();
  };
  $('reset').onclick = reset;
  $('phase').oninput = (e) => setPhase(Number(e.target.value));
  $('phase-minus').onclick = () => setPhase(Number($('phase').value) - 5);
  $('phase-plus').onclick = () => setPhase(Number($('phase').value) + 5);
  $('level').oninput = (e) => choosePreset({ level: Number(e.target.value) });
  $('level-minus').onclick = () => choosePreset({ level: state.config.level - 1 });
  $('level-plus').onclick = () => choosePreset({ level: state.config.level + 1 });
  $('cane').onchange = (e) => change({ cane: e.target.checked });
  $('direction').onchange = (e) => change({ direction: e.target.value });
  $('timing').onchange = (e) => change({ timing: e.target.value });
  document.querySelectorAll('[data-side]').forEach(
    (b) =>
      (b.onclick = () => {
        if (state.config.side === b.dataset.side) return;
        if (
          Object.keys(state.config.observations.phases).length &&
          !window.confirm('場面の感覚も変更後の側の記録として残ります。左右を変更しますか？')
        )
          return;
        change({ side: b.dataset.side });
        const active = document.querySelector('[data-view][aria-pressed=true]')?.dataset.view;
        if (['side', 'feet'].includes(active)) view(active);
      }),
  );
  document.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => view(b.dataset.view)));
  $('recommended-view').onclick = () => view(featureOf(state.config).view);
  $('follow').onclick = () => {
    scene.track(!scene.following);
    syncFocus();
    document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    draw();
  };
  $('zoom-in').onclick = () => scene?.zoom(0.84);
  $('zoom-out').onclick = () => scene?.zoom(1.19);

  $('save-a').onclick = () => {
    pause();
    if (state.a && !window.confirm('保存中のAを今の条件で置き換えますか？')) return;
    saveA(state);
    previous = null;
    sync();
  };
  $('toggle-a').onclick = () => {
    toggleA(state);
    stage = state.config.mode;
    detailInitialized = stage === 'detail';
    alignPhase();
    sync();
  };
  $('world').onkeydown = (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      $('play').click();
    }
    if (e.code === 'Escape') pause();
  };
  $('export-settings').onclick = () => download(false);
  $('export-motion').onclick = () => download(true);
  function download(motionOnly) {
    pause();
    downloadJSON(
      encodeSettings(state.config, state.cycles, state.observationPhase, motionOnly),
      motionOnly ? 'ippo-v06-motion.json' : 'ippo-v06-settings.json',
    );
    $('file-status').textContent = '設定ファイルの保存を開始しました。ダウンロード先を確認してください。';
  }
  $('quick-compare').onclick = () => $('toggle-a').click();
  let asB = false;
  $('import-settings').onclick = () => {
    pause();
    asB = false;
    $('settings-file').click();
  };
  $('import-b').onclick = () => {
    pause();
    asB = true;
    $('settings-file').click();
  };
  $('settings-file').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      if (file.size > 20000) throw Error('設定ファイルが大きすぎます（上限20 KB）。');
      const data = decodeSettings(await file.text());
      if (asB) {
        if (!window.confirm('Aを残して条件Bを置き換えます。今の場面で比較しますか？')) return;
        previous = null;
        pause();
        state.config = data.config;
        state.b = null;
        state.viewingA = false;
        alignPhase();
        stage = state.config.mode;
        detailInitialized = stage === 'detail';
        sync();
        return;
      }
      if (!window.confirm('現在の設定とA/B比較を置き換えます。読み込みますか？')) return;
      previous = null;
      pause();
      state.config = data.config;
      state.cycles = data.cycles;
      state.a = null;
      state.b = null;
      state.viewingA = false;
      state.observationPhase = data.sceneId;
      alignPhase();
      stage = state.config.mode;
      detailInitialized = stage === 'detail';
      sync();
      $('file-status').textContent = '設定を読み込みました。停止した状態で表示しています。';
    } catch (error) {
      $(asB ? 'compare-label' : 'file-status').textContent = '読み込めませんでした。' + error.message;
    } finally {
      e.target.value = '';
    }
  };
  document.addEventListener('visibilitychange', () => {
    pause();
    if (document.hidden) {
      cancelAnimationFrame(frameId);
      frameId = null;
    } else {
      lastTime = 0;
      if (ready && frameId === null) frameId = requestAnimationFrame(frame);
    }
  });
}
function frame(t) {
  frameId = null;
  if (document.hidden || !ready) return;
  const dt = lastTime ? Math.min((t - lastTime) / 1000, 0.15) : 0;
  lastTime = t;
  if (state.running) {
    state.cycles += (dt / periodFor(state.config)) * Number($('rate').value);
    if (inClip && state.cycles >= clipEnd) {
      if ($('loop').checked) state.cycles = getTimes().start;
      else {
        state.cycles = clipEnd;
        pause();
      }
    }
    if (state.stepTarget !== null && state.cycles >= state.stepTarget) {
      state.cycles = state.stepTarget;
      pause();
    }
    if (state.cycles * strideFor(state.config) >= 20) {
      state.cycles = 20 / strideFor(state.config);
      pause();
      announce('20 mに到着しました。');
    }
    playback();
  }
  const p = scene.render(state.config, state.cycles);
  if (state.running && t - lastUI > 80) {
    updateUI(p);
    lastUI = t;
  }
  frameId = requestAnimationFrame(frame);
}
export async function start() {
  buildControls();
  bind();
  sync();
  const { createScene } = await import('./scene.js?v=0.6.4');
  scene = createScene($('world'), state.config);
  draw();
  $('trace').disabled = false;
  $('trace').onchange = $('point').onchange = () => {
    scene.showTrace($('trace').checked, $('point').value);
    draw();
  };
  ready = true;
  $('play').disabled = false;
  go('walk');
  document.querySelector('main').inert = false;
  document.querySelectorAll('[data-observation-phase]').forEach((button) => {
    button.disabled = false;
  });
  scene.controls.addEventListener('start', () =>
    document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', 'false')),
  );
  frameId = requestAnimationFrame(frame);
}
