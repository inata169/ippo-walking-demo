// All timestamps stay in memory. The 3D viewer owns the clock while linked.
const labels = ['① 最初の接地', '反対側の離地', '反対側の接地', '基準脚の離地', '② 次の接地'];
const clamp = (t, min, max) => Math.min(max, Math.max(min, t));
const stamp = (t) => t.toFixed(3) + ' 秒';

function ascending(values) {
  return values.every((v, i) => Number.isFinite(v) && (!i || v > values[i - 1]));
}

// Piecewise linear map. Inverting it allows scrubbing in seconds on the video.
export function syncMap(times, events = {}) {
  const fractions = [0, events.otherOff, events.otherContact, events.toeOff, 1];
  if (
    !Array.isArray(times) ||
    times.length !== 5 ||
    times[0] == null ||
    times[4] == null ||
    times[0] < 0 ||
    times[4] - times[0] < 0.1 - 1e-8
  )
    return null;
  const seconds = times.filter((t) => t != null);
  const phase = fractions.filter((_, i) => times[i] != null);
  if (!ascending(seconds) || !ascending(phase)) return null;
  function map(x, from, to) {
    const val = clamp(x, from[0], from.at(-1));
    const i = from.findIndex((v, j) => j > 0 && v >= val);
    const slope = (to[i] - to[i - 1]) / (from[i] - from[i - 1]);
    return { value: to[i - 1] + (val - from[i - 1]) * slope, slope };
  }
  return {
    duration: times[4] - times[0],
    at: (f) => map(f, phase, seconds),
    fraction: (t) => map(t, seconds, phase).value,
  };
}

export function setupVideo(container, { onSeek, onPause, onPlay }) {
  const marker = (i) => `<button type="button" data-at="${i}">${labels[i]}<span>未指定</span></button>`;
  container.innerHTML = `
    <section class="ipv" aria-label="端末内の動画">
      <input data-v="file" type="file" accept="video/*" hidden>
      <div class="ipv-row">
        <button type="button" data-v="pick">動画を選ぶ</button>
        <button type="button" data-v="close" hidden>動画を閉じる</button>
        <small data-v="privacy">動画は端末内で再生し、外部に送りません。</small>
      </div>
      <p role="status" data-v="status"></p>
      <div class="ipv-body" hidden>
        <video aria-label="比較用動画" muted playsinline preload="auto" disablepictureinpicture></video>
        <div class="ipv-row">
          <button type="button" data-v="play">動画再生</button>
          <button type="button" data-v="prev" aria-label="動画を0.03秒戻す">−0.03秒</button>
          <button type="button" data-v="next" aria-label="動画を0.03秒進める">＋0.03秒</button>
        </div>
        <input data-v="time" aria-label="動画の時刻" type="range" step="any" min="0" value="0">
        <div class="ipv-row ipv-between"><span data-v="state"></span><span data-v="clock"></span></div>
        <p data-v="instructions">動画の基準脚が床に着いた瞬間に①、同じ脚が次に着いた瞬間に②を押します。</p>
        <div class="ipv-row">${marker(0)}${marker(4)}</div>
        <details>
          <summary>途中の時刻も合わせる（任意）</summary>
          <p>動画を止めて、分かる場面だけ指定します。同期中は区間ごとに動画の速さが変わります。</p>
          <div class="ipv-events">${marker(1)}${marker(2)}${marker(3)}</div>
          <button type="button" data-v="linear">途中の指定を消す</button>
        </details>
        <div class="ipv-row">
          <button type="button" data-v="sync">同期する</button>
          <button type="button" data-v="clear">時刻をリセット</button>
        </div>
      </div>
    </section>`;
  const get = (key) => container.querySelector('[data-v="' + key + '"]');
  const film = container.querySelector('video');
  const body = container.querySelector('.ipv-body');
  const marks = Array.from(container.querySelectorAll('[data-at]'));
  const time = get('time');
  const clock = get('clock');
  const status = get('status');
  let url = null;
  let ready = false;
  let linked = false;
  let playing = false;
  let seekOnly = false;
  let events = {};
  let map = null;
  const times = Array(5).fill(null);

  function showClock() {
    if (!ready) return;
    const now = film.currentTime;
    const label = stamp(now) + ' / ' + stamp(film.duration);
    if (clock.textContent === label && Number(time.value) === now) return;
    time.value = now;
    time.setAttribute('aria-valuetext', stamp(now));
    clock.textContent = label;
  }

  function playLabel() {
    get('play').hidden = linked && !onPlay;
    get('play').textContent = linked
      ? playing
        ? '同期停止'
        : '同期再生'
      : film.paused
        ? '動画再生'
        : '動画停止';
  }

  function refresh() {
    if (!ready) return;
    map = syncMap(times, events);
    const extra = times.slice(1, 4).some((t) => t != null);
    time.min = linked ? times[0] : 0;
    time.max = linked ? times[4] : film.duration;
    for (const button of marks) {
      const value = times[button.dataset.at];
      button.disabled = linked;
      button.querySelector('span').textContent = value == null ? '未指定' : stamp(value);
    }
    get('sync').disabled = !map;
    get('sync').textContent = linked ? '同期を解除' : '同期する';
    get('linear').disabled = linked || !extra;
    get('clear').disabled = times.every((t) => t == null);
    get('state').textContent = linked ? (extra ? '区間ごとに同期' : '1周期で同期') : '個別に操作';
    get('instructions').hidden = linked;
    playLabel();
    showClock();
    status.textContent = '';
    if (linked) {
      status.textContent = '3Dの再生・停止と連動します。';
    } else if (!ascending(times.filter((v) => v != null))) {
      status.textContent = '① → 反対側の離地 → 反対側の接地 → 基準脚の離地 → ② の順に指定してください。';
    } else if (!map && times[0] != null && times[4] != null) {
      status.textContent =
        times[4] - times[0] < 0.1
          ? '①と②は0.1秒以上離してください。'
          : '途中の指定を消して、接地2点で合わせてください。';
    }
  }

  function pause() {
    film.pause();
    if (linked) {
      playing = false;
      onPause();
      playLabel();
    }
  }

  function unlink() {
    pause();
    linked = false;
    seekOnly = false;
    film.playbackRate = 1;
  }

  function reset() {
    unlink();
    times.fill(null);
    map = null;
    refresh();
  }

  function close() {
    ready = false;
    reset();
    if (url) {
      film.removeAttribute('src');
      film.load();
      URL.revokeObjectURL(url);
      url = null;
    }
    body.hidden = get('close').hidden = true;
    get('privacy').hidden = false;
    container.classList.remove('has-video');
    get('pick').textContent = '動画を選ぶ';
    status.textContent = '';
  }

  function fail() {
    close();
    status.textContent = '動画を開けません。端末で再生できるMP4などを選んでください。';
  }

  function open() {
    get('file').click();
  }
  get('pick').onclick = open;
  get('close').onclick = close;
  get('file').onchange = (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    close();
    if (!file.size || (file.type && !file.type.startsWith('video/'))) return fail();
    onPause();
    url = URL.createObjectURL(file);
    get('close').hidden = false;
    status.textContent = '読み込み中…';
    film.src = url;
    film.load();
  };
  film.onloadedmetadata = () => {
    if (!url || url !== film.currentSrc) return;
    if (!film.videoWidth || !Number.isFinite(film.duration) || film.duration <= 0) return fail();
    ready = true;
    body.hidden = false;
    get('privacy').hidden = true;
    container.classList.add('has-video');
    get('pick').textContent = '動画を変更';
    refresh();
  };
  film.onerror = () => {
    if (url && film.error) fail();
  };
  film.ontimeupdate = film.onseeked = showClock;
  film.onpause = film.onplay = playLabel;

  function seek(t) {
    if (!ready) return;
    pause();
    const value = clamp(t, Number(time.min), Number(time.max));
    film.currentTime = value;
    if (linked) onSeek(map.fraction(value));
    showClock();
  }
  time.oninput = () => seek(Number(time.value));
  get('prev').onclick = () => seek(film.currentTime - 0.03);
  get('next').onclick = () => seek(film.currentTime + 0.03);
  get('play').onclick = async () => {
    if (linked) return playing ? onPause() : onPlay?.();
    if (!film.paused) return film.pause();
    try {
      if (film.ended) film.currentTime = 0;
      await film.play();
    } catch (err) {
      if (err.name !== 'AbortError') status.textContent = 'この動画を再生できません。';
    }
  };
  for (const button of marks) {
    button.onclick = () => {
      film.pause();
      times[button.dataset.at] = film.currentTime;
      refresh();
    };
  }
  get('sync').onclick = () => {
    if (linked) unlink();
    else if (map) {
      linked = true;
      seek(times[0]);
    }
    refresh();
  };
  get('clear').onclick = reset;
  get('linear').onclick = () => {
    times.fill(null, 1, 4);
    refresh();
  };

  // Follow the model clock, correcting drift after wraparound or long frames.
  // Unsupported rates are handled by seeking, without changing the 3D rate.
  function update(f, running, rate, nextEvents) {
    if (
      events.otherOff !== nextEvents.otherOff ||
      events.otherContact !== nextEvents.otherContact ||
      events.toeOff !== nextEvents.toeOff
    ) {
      events = { ...nextEvents };
      if (linked && !syncMap(times, events)) unlink();
      refresh();
    }
    if (!linked) return;
    if (playing !== running) {
      playing = running;
      playLabel();
    }
    const { value, slope } = map.at(f);
    const speed = (rate * slope) / map.duration;
    const scrub = !running || seekOnly || speed < 0.25 || speed > 4;
    if (scrub && !film.paused) film.pause();
    const tolerance = !running ? 0.001 : scrub ? 0.015 : 0.06;
    if ((!running || !film.seeking) && Math.abs(film.currentTime - value) > tolerance) {
      film.currentTime = value;
    }
    if (!scrub) {
      if (Math.abs(film.playbackRate - speed) > 0.001) {
        try {
          film.playbackRate = speed;
        } catch {
          seekOnly = true;
          film.pause();
          return;
        }
      }
      if (film.paused) {
        const current = url;
        film.play().catch((err) => {
          if (current === url && linked && err.name !== 'AbortError') seekOnly = true;
        });
      }
    }
    showClock();
  }

  function onVisibility() {
    if (document.hidden) pause();
  }
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', close);
  return {
    get duration() {
      return linked ? map.duration : null;
    },
    update,
    open,
    close,
    reset,
    dispose() {
      close();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', close);
      container.replaceChildren();
    },
  };
}
