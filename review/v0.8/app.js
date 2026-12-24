import { $, node, button, pressed } from '../v0.7/ui.js';
import { createScene } from './scene.js';
import { config, fields, presets, defaults } from './settings.js';
import { stages, videoCycle } from './events.js';
import { marker } from './foot.js';
import { samplePose } from './gait.js';
import { setupResearch } from './research-view.js';
import { setupVideo } from './video.js';
import { setupFiles } from './files.js';
import { degrees, moments } from './metrics.js';
import { showSideKey, sideLabels } from './sides.js';

let c = config(),
  cycles = 0.96,
  running = false,
  last = 0,
  scene,
  view = 'side',
  timer,
  phaseList,
  marks;
const fraction = () => (!running && cycles === 1 ? 1 : cycles % 1);
const toast = (message) => {
  clearTimeout(timer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  timer = setTimeout(() => ($('toast').hidden = true), 3000);
};
const movieSide = $('movieSide');
let pinnedVideoEnd = false;
const movieCycle = () => videoCycle(c, movieSide.value);
const video = setupVideo($('movieBody'), {
  onSeek: (f) => {
    seek(movieCycle().toModel(f));
    pinnedVideoEnd = f === 1;
  },
  onPause: pause,
  onPlay: play,
});
movieSide.onchange = () => {
  video.reset();
  toast('動画の基準脚を変更しました。接地時刻を指定してください。');
};
const chart = setupResearch($('chart'), seek);
try {
  scene = createScene($('world'), c);
} catch (err) {
  $('webglError').hidden = false;
  console.warn(err);
}
const current = () => ({ c, f: fraction() });
// Load the 48 motion examples only when the atlas is opened.
let atlas;
$('openWalks').onclick = async () => {
  pause();
  $('openWalks').disabled = true;
  try {
    atlas ??= (await import('./walk-atlas.js')).setupAtlas(load);
    $('openWalks').disabled = false;
    atlas.open(c);
  } catch (err) {
    console.error(err);
    toast('歩行図鑑を開けませんでした。データを確認して再読み込みしてください。');
  } finally {
    $('openWalks').disabled = false;
  }
};
const trace = () => scene?.showTrace($('trace').getAttribute('aria-pressed') === 'true', $('point').value);
setupFiles({ current, pause, load, toast, trace });
function pause() {
  running = false;
  $('play').setAttribute('aria-label', '再生');
  $('play').querySelector('path').setAttribute('d', 'M6 3L21 12L6 21Z');
}
function play() {
  pinnedVideoEnd = false;
  last = performance.now();
  running = true;
  $('play').setAttribute('aria-label', '一時停止');
  $('play').querySelector('path').setAttribute('d', 'M6 4h4v16H6zM14 4h4v16h-4z');
}
function seek(f) {
  pause();
  cycles = f;
  pinnedVideoEnd = false;
}
$('seek').oninput = (e) => seek(+e.target.value / 1000);
$('play').onclick = () => (running ? pause() : play());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
function camera(name) {
  view = name;
  for (const b of document.querySelectorAll('[data-view]')) pressed(b, b.dataset.view === view);
  const p = scene?.render(c, cycles);
  scene?.view(name, c, p.distance);
}
document.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => camera(b.dataset.view)));
$('plus').onclick = () => scene?.zoom(0.84);
$('minus').onclick = () => scene?.zoom(1 / 0.84);
const on = (id) => $(id).getAttribute('aria-pressed') === 'true';
$('afo').onclick = () => {
  const visible = !on('afo');
  pressed($('afo'), visible);
  scene?.showAfo(visible);
  $('afoNote').hidden = !visible;
  if (visible) toast('選択脚に短下肢装具（AFO）を表示します。動きは変わりません。');
};
for (const id of ['bones', 'trace', 'contact'])
  $(id).onclick = () => {
    pressed($(id), !on(id));
    scene?.showSkeleton(on('bones'));
    scene?.showContact(on('contact'));
    trace();
    $('legend').hidden = !on('bones') && !on('contact');
    $('legend').textContent = [
      on('bones') ? '白＝関節中心　紫＝大転子の目安' : '',
      on('contact') ? '赤＝接触' : '',
    ].join(' ');
  };
$('compare').onclick = () => {
  const visible = $('movie').hidden;
  if (!visible) video.close();
  $('movie').hidden = !visible;
  $('compare').setAttribute('aria-expanded', String(visible));
  $('layout').classList.toggle('with-video', visible);
};
const icons = [
  'M8 33l6-7 3-8 6 7 3 8M6 17l5-7 6 1 5 6 7 1M17 11l-2 9',
  'M9 7l7 11 7 1 3 11m-3-11-1 9 4 4M12 21v10m-4-4 4 4 4-4',
  'M8 4l8 14 5 14h6M23 14l4-3m-3 8 6 1m-8 4 4 4',
  'M13 10l12-4 1 7-12 4zM15 17v16m10-20v13M7 22V5m-4 4 4-4 4 4',
  'M16 5l-2 12 2 14 6 1M22 7C37 14 36 24 25 28m2-5-2 5 6 1',
  'M21 4l-9 14 6 14h7M29 18H18m4-4-4 4 4 4',
];
const presetButtons = presets.map(([name, detail, angle], i) => {
  const b = button(name, () => {
    const d = { ...detail };
    for (const id of ['leftStep', 'rightStep', 'cadence']) d[id] = c.detail[id];
    const next = config(d, c.side, c.cane);
    load(next, [0.96, 0.81, 0.74, 0.81, 0.81, 0.31, 0, 0.42, 0.81][i], i);
    camera(angle);
  });
  if (i < 6) {
    b.insertAdjacentHTML(
      'afterbegin',
      '<svg viewBox="0 0 36 36" aria-hidden="true">' +
        (i === 0 ? '<circle cx="18" cy="5" r="3" fill="currentColor"/>' : '') +
        '<path stroke-width="2.8" d="' +
        icons[i] +
        '"/></svg>',
    );
  }
  if ('vaulting' in detail) $('vaultExample').append(b);
  else $(i < 6 ? 'presets' : 'morePresets').append(b);
  return b;
});
const params = new Map();
const primary = {
  toeClearance: 'つま先の下がり',
  stiffKnee: '膝の曲げにくさ',
  hipHiking: '骨盤の持ち上げ',
  vaulting: '非麻痺側の伸び上がり',
  circumduction: '分回し',
};
const names = { kneeHyperextension: '膝の反り返り', trunkLean: '上体の横傾き' };
for (const id of [...Object.keys(primary), ...fields.map((f) => f.id).filter((id) => !(id in primary))]) {
  const f = fields.find((x) => x.id === id);
  const row = node('label', primary[id] || names[id] || f.label, 'param');
  const input = node('input'),
    out = node('output');
  Object.assign(input, { type: 'range', id, min: f.min, max: f.max, step: f.step });
  out.setAttribute('for', id);
  row.append(input, out);
  $(id in primary ? 'primary' : 'extra').append(row);
  params.set(id, { input, out, unit: f.unit.trim() });
  input.oninput = () => {
    const d = { ...c.detail, [id]: Number(input.value) };
    if (d.toeOff < d.otherContact + 3) {
      if (id === 'toeOff') d.otherContact = d.toeOff - 3;
      else d.toeOff = d.otherContact + 3;
      toast('接地と離地の間を3%以上に調整しました');
    }
    load(config(d, c.side, c.cane), fraction());
  };
}
const phases = stages(c).map(({ label }, i) => {
  const b = button(label, () => seek(phaseList[i].at));
  $('phases').append(b);
  return b;
});
for (const id of ['off', 'peak', 'low']) $(id).onclick = () => seek(marks[id]);
const slots = {};
let reference = null;
function compare() {
  const id = $('overlay').value;
  reference = slots[id] ?? null;
  scene?.showReference(reference);
  $('overlayLabel').hidden = $('difference').hidden = !reference;
  $('overlayLabel').textContent = '紫の線　条件 ' + id;
  lastConfig = null;
}
$('overlay').onchange = compare;
for (const id of ['A', 'B']) {
  const save = $('save' + id),
    use = $('use' + id);
  save.insertAdjacentHTML(
    'afterbegin',
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5"/></svg>',
  );
  save.onclick = () => {
    slots[id] = c;
    $('saved').hidden = false;
    use.disabled = false;
    $('overlay').querySelector('[value=' + id + ']').disabled = false;
    compare();
    toast('条件' + id + 'をこの画面に保存しました');
    for (const key of ['A', 'B']) pressed($('use' + key), slots[key] === c);
  };
  use.onclick = () => load(slots[id], fraction());
}
document
  .querySelectorAll('[data-side]')
  .forEach((b) => (b.onclick = () => load(config(c.detail, b.dataset.side, c.cane), fraction())));
$('cane').onchange = () => load(config(c.detail, c.side, $('cane').checked), fraction());
$('reset').onclick = () => {
  load(config({}, c.side), 0.96, 0);
  camera('side');
};
function load(next, f, preset) {
  const changedSide = c.side !== next.side;
  if (changedSide && movieSide.value === 'selected') video.reset();
  c = next;
  seek(f);
  if (changedSide || !$('modelSides').childElementCount) showSideKey($('modelSides'), c.side);
  $('videoSelection').textContent = c.side === 'right' ? '選択脚（右）' : '選択脚（左）';
  phaseList = stages(c);
  marks = moments(c);
  $('warning').hidden = !marks.large;
  $('warning').textContent = marks.large
    ? 'この組み合わせは姿勢の補正が大きく、膝や骨盤が急に動くことがあります。歩幅と接地時間を確認してください。'
    : '';
  $('low').disabled = marks.low == null;
  $('low').textContent = marks.low == null ? '足先の明確な谷なし' : '遊脚中の足先の谷';
  for (const [id, { input, out, unit }] of params) {
    input.value = c.detail[id];
    out.textContent = c.detail[id] + unit;
  }
  $('cane').checked = c.cane;
  document.querySelectorAll('[data-side]').forEach((b) => pressed(b, b.dataset.side === c.side));
  presetButtons.forEach((b, i) =>
    pressed(
      b,
      i === preset ||
        (preset === undefined &&
          fields.every(
            ({ id }) =>
              ['leftStep', 'rightStep', 'cadence'].includes(id) ||
              c.detail[id] === (presets[i][1][id] ?? defaults[id]),
          )),
    ),
  );
  for (const key of ['A', 'B']) pressed($('use' + key), slots[key] === c);
  const d = c.detail;
  $('stance').style.width = d.toeOff + '%';
  $('swing').textContent = d.toeOff > 75 ? '遊脚' : '遊脚 ' + (100 - d.toeOff) + '%';
  $('stance').textContent = '立脚 ' + d.toeOff + '%';

  $('timing').textContent =
    '麻痺側の立脚 ' +
    d.toeOff +
    '%　非麻痺側の立脚 ' +
    (100 - d.otherContact + d.otherOff) +
    '%　歩行速度 ' +
    ((d.leftStep + d.rightStep) * d.cadence * 0.0003).toFixed(2) +
    ' km/h（モデル値）';
  if (changedSide) camera(view);
}
function measure(id, v, unit) {
  const value = v.toFixed(1);
  if ($(id).dataset.value === value) return;
  $(id).dataset.value = value;
  const small = node('small', unit);
  $(id).replaceChildren(value, small);
}
let drawn, lastConfig;
function draw(now) {
  const rate = Number($('rate').value);
  if (running)
    cycles += (Math.max(0, now - last) * 0.001 * rate) / (video.duration || 120 / c.detail.cadence);
  last = now;
  const f = fraction();
  const pose = scene?.render(c, cycles);
  const sync = movieCycle();
  video.update(pinnedVideoEnd ? 1 : sync.toVideo(f), running, rate, sync.events);
  if ($('chartPanel').open) chart.update(c, f);
  if (drawn !== cycles || lastConfig !== c) {
    drawn = cycles;
    lastConfig = c;
    const p = pose || samplePose(c, cycles),
      l = p[c.side];
    const i = f === 1 ? 0 : phaseList.findIndex((stage) => f < stage.end);
    phases.forEach((b, k) => pressed(b, k === i));
    $('phase').textContent = phaseList[i].label;
    $('percent').textContent = Math.round(f * 100) + '%';
    $('seek').value = Math.round(f * 1000);
    measure('knee', degrees(l.kneeAngle), '°');
    measure('toe', Math.max(0, l.toeHeight) * 1000, 'mm');
    $('sole').textContent = l.contactName;
    if (reference) {
      const other = c.side === 'right' ? 'left' : 'right';
      const baseline = samplePose(reference, cycles);
      const ref = baseline[reference.side];
      const heelDiff = marker(p[other], 'heel')[1] - marker(baseline[other], 'heel')[1];
      const signed = (x) => (x > 0 ? '+' : '') + x.toFixed(1);
      $('difference').textContent =
        c.side !== reference.side
          ? '選択脚が異なるため数値の差は表示しません。'
          : '現在 − 条件' +
            $('overlay').value +
            '　膝 ' +
            signed(degrees(l.kneeAngle - ref.kneeAngle)) +
            '°　非麻痺側のかかと ' +
            signed(1000 * heelDiff) +
            ' mm　骨盤中央高 ' +
            signed(1000 * (p.hip.y - baseline.hip.y)) +
            ' mm　麻痺側のつま先 ' +
            signed(1000 * (l.toeHeight - ref.toeHeight)) +
            ' mm';
    }
    measure('ankle', degrees(l.dorsiflex), '°');
    measure('edge', Math.max(0, l.soleClearance) * 1000, 'mm');
    measure('pelvis', degrees(p.pelvicRoll), '°');
    $('support').textContent = p.left.contact && p.right.contact
      ? p.support.label
      : sideLabels[l.contact ? 'P' : 'N'] + 'の' + p.support.label;
    $('motionNote').textContent =
      (c.side === 'right' ? '右' : '左') +
      '脚の' +
      phaseList[i].label +
      '。' +
      (!l.contact && l.touch ? '遊脚中に靴底が床に触れています。' : '') +
      (p.constrained ? '脚の長さや床に合わせて姿勢を補正しています。' : '');
    $('limits').textContent =
      '補正前の靴底最低高 ' +
      (l.rawClearance * 1000).toFixed(1) +
      ' mm　麻痺側の足首引き上げ ' +
      (l.correction * 1000).toFixed(1) +
      ' mm　骨盤引き下げ ' +
      (p.pelvisCorrection * 1000).toFixed(1) +
      ' mm';
  }
  requestAnimationFrame(draw);
}
load(c, cycles, 0);
camera(view);
trace();
requestAnimationFrame(draw);

function openLinkedAtlas() {
  if (location.hash === '#walks' && !$('walkAtlas').open) $('openWalks').click();
}
window.addEventListener('hashchange', openLinkedAtlas);
$('walkAtlas').addEventListener('close', () => {
  if (location.hash === '#walks') history.replaceState(history.state, '', location.pathname + location.search);
});
openLinkedAtlas();
