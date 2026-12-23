import { samplePose } from './gait.js';
import { samplePose as sampleLegacy } from '../v0.6/gait.js';
import { RESEARCH } from './research.js';

const degrees = (angle) => (angle * 180) / Math.PI;
const label = (value) => value.toFixed(1) + '°';
const sample = (pose, config) =>
  Array.from({ length: 201 }, (_, i) => degrees(pose(config, i / 200)[config.side].kneeAngle));

// These lines use each leg's own initial contact as the origin.
function valueAt(values, f) {
  const x = f * (values.length - 1);
  const i = Math.floor(x);
  return values[i] + (values[Math.ceil(x)] - values[i]) * (x - i);
}

export function setupResearch(container, onSeek) {
  const seekable = typeof onSeek === 'function';
  container.innerHTML = `
    <div class="ipr">
      <div class="ipr-head">
        <strong><span data-r="side"></span>膝の曲がり方</strong>
        <label>公開データ
          <select data-r="group">
            <option value="paretic">Pside</option>
            <option value="nonparetic">Nside</option>
          </select>
        </label>
      </div>
      <p>脳卒中後50人の膝屈曲角です。紺の線は各時点の中央値、帯は中央の50%が入る範囲です。PsideとNsideは公開表の列名です。どちらが麻痺側かは確認できていません。</p>
      <div class="ipr-chart">
        <div data-r="grid" aria-hidden="true"></div>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path class="ipr-band" data-r="band"/>
          <path class="ipr-old" data-r="old"/>
          <path class="ipr-reported" data-r="reported"/>
          <path class="ipr-now" data-r="now"/>
        </svg>
        <div class="ipr-mark" data-r="mark"><i></i></div>
        <input type="range" data-r="seek" min="0" max="100" step="0.1"
          aria-label="グラフ上の歩行周期" ${seekable ? '' : 'hidden'}>
        <div class="ipr-ticks" aria-hidden="true">
          <span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span>
        </div>
      </div>
      <p class="ipr-caption">同じ脚の接地から次の接地まで${seekable ? '。グラフを押すと、その時点に移動します。' : ''}</p>
      <table aria-label="膝屈曲角の比較">
        <thead><tr><th scope="col">比べる曲線</th><th scope="col" data-r="position">現在</th><th scope="col">曲線の最大</th></tr></thead>
        <tbody>
          ${[
            ['now', '現在の設定'],
            ['old', '旧版の基準'],
            ['reported', '公開中央値'],
          ]
            .map(
              ([key, text]) =>
                `<tr><th scope="row"><i class="ipr-${key}"></i>${text}</th><td data-r="${key}Value"></td><td data-r="${key}Peak"></td></tr>`,
            )
            .join('')}
        </tbody>
      </table>
      <p data-r="range"></p>
      <p>旧版は v0.6 の特徴なしの設定です。3Dの角度と研究の計測方法には違いがあり、帯の内外で動きの良し悪しは判断できません。両側は別々に集計されており、同じ周期位置でも同時刻とは限りません。</p>
      <p>Van Criekinge ら（2023）　
        <a href="https://doi.org/${RESEARCH.study}" target="_blank" rel="noopener noreferrer">原著</a>・<a href="https://doi.org/${RESEARCH.doi}" target="_blank" rel="noopener noreferrer">公開表</a>
      </p>
    </div>`;
  const el = Object.fromEntries(
    [...container.querySelectorAll('[data-r]')].map((node) => [node.dataset.r, node]),
  );
  const details = container.closest('details');
  const legacy = {};
  let last,
    config,
    position = 0,
    top,
    bottom;
  const curves = {};
  const y = (value) => (100 * (top - value)) / (top - bottom);
  const points = (values) =>
    values.map((angle, i) => `${(100 * i) / (values.length - 1)},${y(angle).toFixed(3)}`);
  const reference = () => RESEARCH[el.group.value].knee;

  function draw() {
    const { side } = config;
    if (last !== config) {
      legacy[side] ??= sample(sampleLegacy, { side, level: 0 });
      curves.old = legacy[side];
      curves.now = sample(samplePose, config);
      last = config;
    }
    el.side.textContent = side === 'left' ? '左' : '右';
    const data = reference();
    curves.reported = data.median;
    top = Math.ceil(Math.max(80, ...curves.now, ...curves.old, ...data.q3) / 20) * 20;
    bottom = Math.floor(Math.min(-20, ...curves.now, ...curves.old, ...data.q1) / 20) * 20;
    el.grid.replaceChildren();
    for (let angle = bottom; angle <= top; angle += 20) {
      const gridLine = document.createElement('div');
      gridLine.className = 'ipr-grid' + (angle === 0 ? ' ipr-zero' : '');
      gridLine.style.top = y(angle) + '%';
      gridLine.innerHTML = `<span>${angle}°</span>`;
      el.grid.append(gridLine);
    }
    el.band.setAttribute('d', 'M' + [...points(data.q1), ...points(data.q3).reverse()].join(' L') + ' Z');
    for (const [key, values] of Object.entries(curves)) {
      el[key].setAttribute('d', 'M' + points(values).join(' L'));
      el[key + 'Peak'].textContent = label(Math.max(...values));
    }
    el.range.textContent = `公開表の各人の最大角度を集計した中央値は${label(data.max.median)}です。最大になる時期が人によって違うため、上の中央値の曲線の最大とは異なります。`;
  }

  function render(force = false) {
    if (!config || (details && !details.open)) return;
    if (force || last !== config) draw();
    const percent = (position * 100).toFixed(1);
    el.seek.value = percent;
    el.seek.setAttribute('aria-valuetext', percent + '%');
    el.mark.style.left = percent + '%';
    el.mark.firstElementChild.style.top = y(valueAt(curves.now, position)) + '%';
    el.position.textContent = percent + '%';
    for (const key in curves) el[key + 'Value'].textContent = label(valueAt(curves[key], position));
  }

  if (seekable) el.seek.addEventListener('input', () => onSeek(el.seek.valueAsNumber / 100));
  el.group.addEventListener('change', () => render(true));
  details?.addEventListener('toggle', () => render(true));
  return {
    update(next, fraction) {
      const f = Math.max(0, Math.min(1, fraction));
      if (config === next && f === position) return;
      config = next;
      position = f;
      render();
    },
  };
}
