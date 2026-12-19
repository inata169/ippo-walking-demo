import { createScene } from '../v0.6/scene.js';
import { DEFAULT, normalize, DETAIL_FIELDS, strideFor, periodFor } from '../v0.6/patterns.js';
import { encodeSettings, decodeSettings } from '../v0.6/settings.js';
import { PHASES, SIDES } from './analysis.js';
import { phases, clamp, validRange, phaseAt, timeAt, detailConfig, previewMotion } from './motion.js';
import { $, button, node, pressed, ask, notify, download } from './ui.js';

export function setupViewer() {
  const film = $('movie');
  const folder = $('pick').querySelector('svg');
  let url = null,
    loaded = false,
    scene = null,
    running = false,
    linked = false;
  let from = null,
    to = null,
    cycles = 0,
    last = 0,
    camera = 'angle';
  let config = normalize({ ...DEFAULT, level: 0, cane: false }),
    timeline = phases(config),
    undo = null;
  const speed = () => parseFloat($('speed').value);
  const fraction = () => (cycles === 1 && !running ? 1 : cycles % 1);
  const ok = () => loaded && validRange(from, to, film.duration);
  const clock = (t) => t.toFixed(3) + ' 秒';
  const phaseButtons = PHASES.map((name, i) =>
    button(name, () => {
      setModel(timeline.middle(i));
      if (linked) $('stages').scrollIntoView({ block: 'start' });
      else $('modelPane').scrollIntoView({ block: 'nearest' });
    }),
  );
  $('phases').append(...phaseButtons);

  function draw() {
    scene?.render(config, cycles);
    const f = fraction(),
      index = timeline.index(f);
    $('modelPhase').textContent = PHASES[index];
    $('percent').textContent = (f * 100).toFixed(1) + '%';
    $('cycle').value = f * 100;
    phaseButtons.forEach((b, i) => pressed(b, i === index));
  }
  function moviePosition() {
    if (!loaded) return;
    $('time').value = film.currentTime;
    $('counter').textContent = clock(film.currentTime) + ' / ' + clock(film.duration);
    if (linked) {
      cycles = phaseAt(film.currentTime, from, to);
      draw();
    }
  }
  function controls() {
    $('moviePlay').textContent = (linked ? '同期' : '') + (film.paused ? '再生' : '停止');
    $('modelPlay').textContent = linked ? $('moviePlay').textContent : running ? '3D停止' : '3D再生';
    $('stages').classList.toggle('synced', linked);
    $('syncState').textContent = linked ? '手動同期・1周期' : '個別に操作';
    $('sync').disabled = !ok();
    $('sync').textContent = linked ? '個別に戻す' : '同期する';
    $('clearRange').disabled = from == null && to == null;
    $('from').disabled = $('to').disabled = linked;
    $('syncHelp').textContent =
      SIDES[config.side] +
      '足が着いた瞬間で①、次に同じ足が着いた瞬間で②を押します。同期すると選んだ区間を繰り返します。';
    $('interval').textContent =
      (from == null ? '① 未指定' : '① ' + clock(from)) +
      '　' +
      (to == null ? '② 未指定' : '② ' + clock(to)) +
      (from != null && to != null && !ok() ? '　②は①より0.1秒以上後にしてください。' : '');
  }
  function pause() {
    if (!film.paused) film.pause();
    running = false;
    controls();
  }
  function resetRange() {
    pause();
    linked = false;
    from = to = null;
    controls();
    draw();
  }
  function seek(t) {
    if (!loaded) return;
    film.pause();
    film.currentTime = clamp(t, linked ? from : 0, linked ? to : film.duration);
    moviePosition();
    controls();
  }
  function setModel(f) {
    running = false;
    if (linked) seek(timeAt(f, from, to));
    else {
      cycles = clamp(f, 0, 1);
      draw();
      controls();
    }
  }
  async function playMovie() {
    if (!loaded) return;
    if (!film.paused) {
      film.pause();
      controls();
      return;
    }
    if (linked && (film.currentTime >= to || film.currentTime < from)) film.currentTime = from;
    if (!linked && film.ended) film.currentTime = 0;
    try {
      film.playbackRate = speed();
      await film.play();
    } catch (err) {
      if (err.name !== 'AbortError') notify('再生できません。1倍速か、対応する形式の動画をお試しください。');
    }
    controls();
  }
  function full(which) {
    const panes = $('stages');
    if (which && panes.dataset.full !== which) panes.dataset.full = which;
    else delete panes.dataset.full;
    $('expandMovie').textContent = panes.dataset.full === 'video' ? '両方を表示' : '拡大';
    $('expandModel').textContent = panes.dataset.full === 'model' ? '両方を表示' : '拡大';
  }
  function release() {
    loaded = false;
    resetRange();
    film.removeAttribute('src');
    film.load();
    if (url) URL.revokeObjectURL(url);
    url = null;
    full();
    $('empty').hidden = $('noMovie').hidden = false;
    for (const id of ['movie', 'closeMovie', 'videoControls', 'syncPanel']) $(id).hidden = true;
    $('pick').replaceChildren(folder.cloneNode(true), '動画を選ぶ');
  }
  function failed() {
    release();
    notify('この動画は開けません。端末で再生できるMP4などをお試しください。3Dだけでも使えます。');
  }
  $('videoFile').onchange = (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    notify();
    release();
    if (!file.size || (file.type && !file.type.startsWith('video/'))) return failed();
    url = URL.createObjectURL(file);
    film.src = url;
    $('pick').textContent = '読み込み中…';
    $('closeMovie').hidden = false;
    film.load();
  };
  film.onloadedmetadata = () => {
    if (!url || film.currentSrc !== url) return;
    if (!Number.isFinite(film.duration) || film.duration <= 0 || !film.videoWidth) return failed();
    loaded = true;
    $('time').max = film.duration;
    $('empty').hidden = $('noMovie').hidden = true;
    for (const id of ['movie', 'videoControls', 'syncPanel']) $(id).hidden = false;
    moviePosition();
    controls();
  };
  film.onerror = () => {
    if (url && film.error) failed();
  };
  film.onpause = film.onplay = controls;
  film.onseeked = moviePosition;
  film.onended = () => {
    if (linked && !$('viewer').hidden && !document.hidden) {
      film.currentTime = from;
      playMovie();
    } else {
      moviePosition();
      controls();
    }
  };
  $('pick').onclick = $('swap').onclick = () => $('videoFile').click();
  $('closeMovie').onclick = release;
  $('expandMovie').onclick = () => full('video');
  $('expandModel').onclick = () => full('model');
  $('time').oninput = (event) => seek(Number(event.target.value));
  $('prev').onclick = () => seek(film.currentTime - 1 / parseFloat($('fps').value));
  $('next').onclick = () => seek(film.currentTime + 1 / parseFloat($('fps').value));
  $('moviePlay').onclick = playMovie;
  $('from').onclick = () => {
    pause();
    from = film.currentTime;
    controls();
  };
  $('to').onclick = () => {
    pause();
    to = film.currentTime;
    controls();
  };
  $('sync').onclick = () => {
    pause();
    linked = !linked && ok();
    if (linked) {
      full();
      seek(from);
      $('stages').scrollIntoView({ block: 'start' });
    }
    controls();
  };
  $('clearRange').onclick = resetRange;
  $('modelPlay').onclick = () => {
    if (linked) return playMovie();
    running = !running;
    controls();
  };
  $('slow').replaceChildren(...Array.from($('speed').options, (option) => option.cloneNode(true)));
  $('slow').value = $('speed').value;
  $('slow').onchange = $('speed').onchange = (event) => {
    $('speed').value = event.target.value;
    try {
      film.playbackRate = speed();
    } catch {
      $('speed').value = '1倍';
      film.playbackRate = 1;
      notify('この端末では選んだ速度を使えないため、1倍に戻しました。');
    }
    $('slow').value = $('speed').value;
  };
  $('cycle').oninput = (event) => setModel(Number(event.target.value) / 100);
  $('modelPrev').onclick = () => setModel(fraction() - 0.01);
  $('modelNext').onclick = () => setModel(fraction() + 0.01);
  $('reset3d').onclick = () => setModel(0);
  function view(name) {
    camera = name;
    scene?.view(name, config, cycles * strideFor(config));
    document.querySelectorAll('[data-view]').forEach((b) => pressed(b, b.dataset.view === name));
  }
  for (const b of document.querySelectorAll('[data-view]')) b.onclick = () => view(b.dataset.view);
  $('plus').onclick = () => scene?.zoom(0.82);
  $('minus').onclick = () => scene?.zoom(1.22);

  const sliders = DETAIL_FIELDS.slice(0, 7).concat(
    DETAIL_FIELDS.filter((d) => ['elbowBend', 'chest'].includes(d.id)),
  );
  function update(next, source = '') {
    pause();
    const differentSide = next.side !== config.side;
    if (differentSide) resetRange();
    config = next;
    timeline = phases(next);
    $('sideVideo').value = $('side').value = next.side;
    $('cane').checked = next.cane;
    $('sideLabel').textContent = SIDES[next.side] + '脚';
    $('modelInfo').textContent = source || 'オレンジ側の脚を基準にした説明用の動きです。';
    $('undoModel').disabled = !undo;
    const detail = detailConfig(config).detail;
    for (const field of sliders) {
      $(field.id).value = detail[field.id];
      $(field.id + 'Value').textContent = detail[field.id] + field.unit;
    }
    draw();
    if (differentSide) view(camera);
    controls();
  }
  for (const field of sliders) {
    const label = node('label', field.label),
      range = node('input'),
      out = node('output');
    out.id = field.id + 'Value';
    Object.assign(range, { type: 'range', id: field.id, min: field.min, max: field.max, step: field.step });
    range.oninput = () => {
      const next = detailConfig(config);
      next.detail[field.id] = Number(range.value);
      update(next);
    };
    label.append(out, range);
    $('sliders').append(label);
  }
  $('sideVideo').onchange = $('side').onchange = (event) => update({ ...config, side: event.target.value });
  $('cane').onchange = (event) => update({ ...config, cane: event.target.checked });
  $('settingsOpen').onclick = () => $('settingsFile').click();
  $('settingsFile').onchange = async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 80000) throw Error('設定ファイルが大きすぎます。');
      const record = decodeSettings(await file.text());
      undo = null;
      resetRange();
      cycles = record.cycles;
      update(record.config);
      notify('3D設定を読み込みました。動画との同期は解除されました。');
    } catch (err) {
      notify('3Dの設定JSONを開けません。所見は「ChatGPT連携」で開きます。');
    }
  };
  $('settingsSave').onclick = () => download('ippo-motion.json', encodeSettings(config, cycles, null, true));
  $('undoModel').onclick = () => {
    if (!undo) return;
    const previous = undo;
    undo = null;
    update(previous);
    notify('反映前の3D設定に戻しました。');
  };
  async function apply(record, slot) {
    const { next, changes } = previewMotion(config, record.data);
    const side = SIDES[config.side];
    if (!changes.length) {
      notify(side + '脚に反映できる変更がありません。基準の脚と所見の左右・歩行相を確認してください。');
      return false;
    }
    const origin = (record.sample ? '模擬結果' : '取り込み結果') + slot;
    if (
      !(await ask(
        origin + 'を' + side + '脚に反映しますか？',
        '3Dの強調度（0〜100）を変更します。実測値ではありません。\n\n' +
          changes.join('\n') +
          '\n\n観察不可・左右不明や対応しない動きはそのままです。保存枠は変更しません。',
        '3Dに反映',
      ))
    )
      return false;
    undo = config;
    update(next, origin + 'から作った説明用の動きです。');
    full();
    return true;
  }
  async function jump(t) {
    if (!loaded) {
      notify('「動画と3D」で元の動画を開いてから時刻を選んでください。');
      return false;
    }
    if (t > film.duration) {
      notify('この時刻は動画の範囲外です。元の動画を確認してください。');
      return false;
    }
    if (
      !(await ask(
        '開いている動画に移動しますか？',
        'この所見の元になった動画か確認してください。ファイル名での自動照合は行いません。',
        clock(t) + 'へ',
      ))
    )
      return false;
    if (linked && (t < from || t > to)) resetRange();
    seek(t);
    full();
    return true;
  }
  function frame(t) {
    const elapsed = Math.min(0.12, (t - last) / 1000);
    last = t;
    if (!$('viewer').hidden) {
      if (loaded && !film.paused) {
        if (linked && film.currentTime >= to) film.currentTime = from;
        moviePosition();
      }
      if (running) {
        cycles += (elapsed * speed()) / periodFor(config);
        if (cycles * strideFor(config) >= 18) cycles %= 1;
        draw();
      } else if (!linked || film.paused) scene?.render(config, cycles);
    }
    requestAnimationFrame(frame);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
  window.addEventListener('pagehide', release);
  try {
    scene = createScene($('world'), config);
    draw();
    view(camera);
    $('loading').hidden = true;
  } catch {
    scene = null;
    $('loading').textContent =
      '3Dを表示できません。WebGLに対応した端末でお試しください。動画と所見は使えます。';
  }
  update(config);
  requestAnimationFrame(frame);
  return { pause, apply, jump, side: () => SIDES[config.side] };
}
