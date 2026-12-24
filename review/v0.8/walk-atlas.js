import { $, node, button, pressed } from '../v0.7/ui.js';
import { walks } from './walk-data.js?recorded-side=1';
import { measuredProfile, modelProfile, sortWalks, supportAt, measures } from './walk-motion.js';
import { readHistory, writeHistory, addPast } from './walk-history.js';
import { walkStage } from './walk-stage.js';
import { legName, showSideKey, sideLabels } from './sides.js';

const example = (w) => '実測例 ' + String(w.id).padStart(2, '0');
const stamp = (date) => new Date(date).toLocaleString('ja-JP', { hour12: false });
const model = (config, title) => ({ config, title, profile: modelProfile(config) });
const recorded = (walk, title = example(walk)) => ({
  walk, title, config: { side: walk.side, cane: false }, profile: measuredProfile(walk),
});
const sideText = (p) => (p.walk ? '記録のPは' : '麻痺側は') + legName(p.config.side);
const showValue = ([, unit, places, read], p) => read(p).toFixed(places) + (unit === 'm/s' ? ' ' : '') + unit;

export function setupAtlas(load) {
  const dialog = $('walkAtlas');
  const modes = dialog.querySelectorAll('[data-mode]'), views = dialog.querySelectorAll('[data-angle]');
  const sort = $('atlasSort'), past = $('atlasPast'), list = $('atlasList'), rate = $('atlasRate');
  const nearestMetric = $('atlasNearestMetric');
  const filters = dialog.querySelectorAll('[data-p-side]');
  let current, selected, ordered, pool, closest, history, canSave;
  let mode, angle, descending, stage, players, clock, phase, playing, last, animation, dirty;
  const status = (text) => { $('atlasStatus').textContent = text; };
  const invalidate = () => { dirty = true; };

  function pause() {
    playing = false;
    $('atlasPlay').textContent = '再生';
  }
  function draw(now) {
    if (!dialog.open) return;
    if (playing) {
      phase += Math.max(0, now - last) / 1000 * Number(rate.value) / clock.duration;
      if (phase >= 1) {
        if ($('atlasLoop').checked) phase %= 1;
        else {
          phase = 1;
          pause();
        }
      }
      dirty = true;
    }
    last = now;
    if (dirty) {
      dirty = false;
      stage?.render(players, phase);
      $('atlasSeek').value = Math.round(1000 * phase);
      $('atlasPercent').textContent = (phase * 100).toFixed(1) + '%';
      for (const [i, p] of players.entries()) {
        const support = supportAt(p.profile.events, phase);
        const text = support === 'both' ? '両脚支持' : sideLabels[support] + 'で支持';
        const el = $('atlasSupport').children[i];
        if (el.textContent !== text) el.textContent = text;
      }
    }
    animation = requestAnimationFrame(draw);
  }
  $('atlasPlay').onclick = () => {
    if (playing) return pause();
    if (phase >= 1) phase = 0;
    playing = true;
    last = performance.now();
    $('atlasPlay').textContent = '停止';
  };
  $('atlasSeek').oninput = (e) => {
    pause();
    phase = e.target.valueAsNumber / 1000;
    invalidate();
  };
  function camera(name) {
    angle = name;
    views.forEach((b) => pressed(b, b.dataset.angle === name));
    stage?.view(name);
  }
  views.forEach((b) => { b.onclick = () => camera(b.dataset.angle); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  $('atlasClose').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    pause();
    cancelAnimationFrame(animation);
  });

  function table() {
    const head = node('thead'), body = node('tbody');
    const titles = head.insertRow();
    for (const text of ['1周期の特徴', ...players.map((p) => p.title)]) titles.append(node('th', text));
    const sides = body.insertRow();
    sides.append(node('th', '麻痺側（P）'));
    for (const p of players) sides.insertCell().textContent = legName(p.config.side);
    for (const metric of Object.values(measures)) {
      const row = body.insertRow();
      row.append(node('th', metric[0]));
      for (const p of players) row.insertCell().textContent = showValue(metric, p.profile);
    }
    $('atlasMetrics').replaceChildren(head, body);
  }
  function update() {
    const historyMode = mode === 'history';
    const saved = history.past.find((h) => h.id === past.value);
    const goal = history.goal;
    const goalWalk = goal?.type === 'walk' && walks.find((w) => w.id === goal.id);
    const chosen = recorded(selected);
    if (historyMode) {
      players = [current];
      if (saved) players.unshift(model(saved.config, '過去'));
      if (goalWalk) players.push(recorded(goalWalk, '目標'));
      if (goal?.type === 'model') players.push(model(goal.config, '目標'));
    } else players = mode === 'solo' ? [chosen] : [current, chosen];

    // A shared fraction keeps the measured asymmetry intact at all speeds.
    clock = mode === 'solo' ? chosen.profile : current.profile;
    $('atlasClock').textContent = mode === 'solo' ? '実測の周期' : '現在の周期に同期';
    const metric = historyMode ? measures.speed : measures[sort.value] ?? measures.speed;
    const firstSide = players[0].config.side;
    const sameSide = players.every((p) => p.config.side === firstSide);
    $('atlasNames').replaceChildren(...players.map((p) => {
      const label = node('b', p.title);
      label.append(node('small', sideText(p)));
      label.append(node('small', showValue(metric, p.profile)));
      return label;
    }));
    $('atlasSupport').replaceChildren(...players.map(() => node('span')));
    showSideKey($('atlasLegend'), sameSide ? firstSide : null);
    $('atlasAlignment').textContent = '麻痺側の接地を0%、次の同じ脚の接地を100%として、両脚を同じ時間軸で表示します。';
    table();
    modes.forEach((b) => pressed(b, b.dataset.mode === mode));
    $('atlasHistory').hidden = !historyMode;
    $('atlasLibrary').hidden = $('atlasBrowse').hidden = $('atlasSetGoal').hidden = historyMode;
    $('atlasRecord').hidden = mode === 'solo';
    $('atlasGoalName').textContent = goalWalk ? example(goalWalk) + '（記録のPは' + legName(goalWalk.side) + '）'
      : goal ? '保存した3D設定（麻痺側は' + legName(goal.config.side) + '）' : '目標はまだありません。';
    $('atlasClearGoal').disabled = !goal;
    $('atlasEmpty').hidden = !!saved;
    $('atlasSaved').hidden = !saved;
    $('atlasRecord').disabled = $('atlasModelGoal').disabled = !canSave;
    const isGoal = goal?.type === 'walk' && goal.id === selected.id;
    $('atlasSetGoal').disabled = !canSave || isGoal;
    $('atlasSetGoal').textContent = example(selected) + (isGoal ? ' が目標です' : ' を目標に保存');
    const index = ordered.indexOf(selected);
    $('atlasPrev').disabled = index === 0;
    $('atlasNext').disabled = index === ordered.length - 1;
    $('atlasPosition').textContent = sort.selectedOptions[0].text + '　' + (index+1) + ' / ' + ordered.length;
    for (const b of dialog.querySelectorAll('[data-walk]')) pressed(b, +b.dataset.walk === selected.id);
    invalidate();
  }
  function choose(walk, reveal = true) {
    selected = walk;
    if (canSave) status('');
    update();
    if (reveal) {
      const row = list.children[ordered.indexOf(selected)];
      list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
    }
  }
  function preview(walk, reveal) {
    choose(walk, reveal);
    // On narrow displays the list is below the player.
    if ($('atlasCanvas').getBoundingClientRect().top < $('atlasTitle').getBoundingClientRect().bottom) {
      dialog.scrollTop = 0;
    }
  }
  function walkButton(walk, row = false) {
    const el = button('', () => preview(walk, !row), row ? 'atlas-row' : '');
    el.dataset.walk = walk.id;
    const metric = measures[sort.value] ?? measures.speed;
    if (row) el.append(node('span', String(ordered.indexOf(walk) + 1)));
    el.append(node('b', example(walk)), node('span', (row ? '' : 'Pは') + legName(walk.side)),
      node('span', showValue(row ? metric : measures.speed, measuredProfile(walk))));
    return el;
  }
  function arrange() {
    const near = sort.value === 'near';
    ordered = near ? closest : sortWalks(pool, current.profile, sort.value, descending);
    $('atlasDirection').disabled = near;
    $('atlasDirection').textContent = descending ? '降順 ↓' : '昇順 ↑';
    nearestMetric.hidden = near;
    if (!near) {
      const metric = measures[sort.value], read = metric[3];
      const delta = (w) => Math.abs(read(measuredProfile(w)) - read(current.profile));
      const best = pool.reduce((a, b) => delta(a) <= delta(b) ? a : b);
      nearestMetric.textContent = '現在の ' + showValue(metric, current.profile) + ' に最も近い ' + example(best) + ' へ';
      nearestMetric.onclick = () => preview(best, true);
    }
    $('atlasListHead').replaceChildren(...['順', '実測例', 'P側', (measures[sort.value] ?? measures.speed)[0]]
      .map((label) => node('span', label)));
    list.replaceChildren(...ordered.map((walk) => walkButton(walk, true)));
    list.scrollTop = 0;
    choose(ordered[0], false);
  }
  function filterWalks(side) {
    filters.forEach((b) => pressed(b, b.dataset.pSide === side));
    pool = side === 'all' ? walks : walks.filter((w) => w.side === side);
    closest = sortWalks(pool, current.profile);
    $('atlasNear').replaceChildren(...closest.slice(0, 3).map((walk) => walkButton(walk)));
    arrange();
  }
  filters.forEach((b) => { b.onclick = () => filterWalks(b.dataset.pSide); });
  for (const [key, [name]] of Object.entries(measures)) sort.add(new Option(name, key));
  sort.onchange = () => { descending = false; arrange(); };
  $('atlasDirection').onclick = () => { descending = !descending; arrange(); };
  $('atlasPrev').onclick = () => choose(ordered[ordered.indexOf(selected) - 1]);
  $('atlasNext').onclick = () => choose(ordered[ordered.indexOf(selected) + 1]);
  modes.forEach((b) => { b.onclick = () => {
    mode = b.dataset.mode;
    pause();
    if (canSave) status('');
    update();
    dialog.scrollTop = 0;
  }; });

  function pastOptions(keep) {
    past.replaceChildren(...history.past.map((item, i) =>
      new Option((i + 1) + '. ' + stamp(item.date) + '　麻痺側は' + legName(item.config.side), item.id)));
    if (history.past.some((item) => item.id === keep)) past.value = keep;
  }
  function store(next, message, keep = past.value) {
    try {
      writeHistory(localStorage, next);
    } catch {
      status('保存できませんでした。ブラウザーの保存設定と空き容量を確認してください。');
      return;
    }
    history = next;
    pastOptions(keep);
    update();
    status(message);
  }
  function saveGoal(goal) {
    if (history.goal && !confirm('保存してある目標を置き換えますか？')) return;
    store({ ...history, goal }, '目標を保存しました。「私の歩み」で並べて再生できます。');
  }
  $('atlasSetGoal').onclick = () => saveGoal({ type: 'walk', id: selected.id });
  $('atlasModelGoal').onclick = () => saveGoal({ type: 'model', config: current.config });
  $('atlasClearGoal').onclick = () => {
    if (confirm('目標を解除しますか？')) store({ ...history, goal: null }, '目標を解除しました。');
  };
  $('atlasRecord').onclick = () => {
    if (history.past.length === 20 && !confirm('20件保存済みです。最も古い記録を削除して保存しますか？')) return;
    store(addPast(history, current.config), '現在の設定をこの端末に記録しました。「私の歩み」で確認できます。', null);
  };
  past.onchange = update;
  $('atlasDelete').onclick = () => {
    if (confirm('選択した記録を削除しますか？')) {
      store({ ...history, past: history.past.filter((h) => h.id !== past.value) }, '記録を削除しました。');
    }
  };
  $('atlasRestore').onclick = () => {
    const saved = history.past.find((h) => h.id === past.value);
    if (saved && confirm('現在の調整を、この記録の設定に置き換えますか？')) {
      dialog.close();
      load(saved.config, phase);
    }
  };

  function open(c) {
    // Always offer a complete contact-to-contact stride on the first play.
    phase = 0;
    pause();
    mode = 'pair';
    current = model(c, '現在');
    canSave = true;
    status('');
    try {
      history = readHistory(localStorage);
    } catch {
      history = { past: [], goal: null };
      canSave = false;
      status('端末の記録を読めないため、上書きせず閲覧のみで開いています。');
    }
    pastOptions();
    sort.value = 'near';
    descending = false;
    dialog.showModal();
    dialog.scrollTop = 0;
    filterWalks('all');
    if (!stage) {
      try {
        stage = walkStage($('atlasCanvas'), invalidate);
      } catch (err) {
        console.warn(err);
        $('atlasError').hidden = false;
      }
    }
    camera(angle ?? 'angle');
    animation = requestAnimationFrame(draw);
  }
  return { open };
}
