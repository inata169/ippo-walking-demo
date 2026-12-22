import { $, node, download } from '../v0.7/ui.js';
import { parseInput, grade, MAX_REPORT_BYTES } from '../v0.7/analysis.js';
import { previewMotion } from '../v0.7/motion.js';
import { config, decode, encode } from './settings.js';
import { exportCycle } from './metrics.js';

export function setupFiles({ current, pause, load, toast, trace }) {
  let report = false,
    undo;
  const prefs = $('prefs'),
    preview = $('preview'),
    body = $('changes');
  $('settings').onclick = () => {
    pause();
    $('error').textContent = '';
    prefs.showModal();
  };
  document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => b.closest('dialog').close()));
  $('csv').onclick = () => download('ippo-cycle.csv', exportCycle(current().c), 'text/csv');
  $('download').onclick = () => download('ippo-v08.json', encode(current().c, current().f));
  $('upload').onclick = () => {
    report = false;
    $('file').click();
  };
  $('report').onclick = () => {
    report = true;
    $('file').click();
  };
  $('point').onchange = trace;
  const hand = $('hand');
  try {
    hand.checked = localStorage.getItem('ippo.v08.hand') === 'right';
  } catch {}
  function place() {
    document.body.classList.toggle('right-hand', hand.checked);
  }
  place();
  hand.onchange = () => {
    place();
    try {
      localStorage.setItem('ippo.v08.hand', hand.checked ? 'right' : 'left');
    } catch {}
  };
  function confirm(title, action) {
    $('previewTitle').textContent = title;
    prefs.close();
    preview.showModal();
    $('apply').onclick = () => {
      preview.close();
      action();
    };
  }
  function showReport(record) {
    const { c, f } = current();
    const { changes, next } = previewMotion(c, record.data);
    // A low toe observation alone doesn't identify ankle or knee motion.
    const low = record.data.gait_deviations.find((r) => r.pattern === 'foot_drop');
    const choose = low.side === c.side && ['swing', 'both'].includes(low.phase) && grade(low.severity) > 0;
    const options = changes.filter((s) => !s.startsWith('足先'));
    if (!choose && !options.length) throw Error('選択した脚と相に合う変更候補がありません。');
    body.append(
      node(
        'p',
        (record.sample ? '架空の見本です。' : '') +
          '選択脚の強調量を変えます。数値は測定角度や重症度を表しません。',
      ),
    );
    for (const line of options) body.append(node('p', line));
    const select = node('select');
    if (choose) {
      body.append(node('p', '足先が低い所見だけでは原因を特定できません。試す動きを選べます。'));
      select.setAttribute('aria-label', '足先が低い場合の候補');
      select.add(new Option('足先・膝は変更しない', ''));
      select.add(new Option('足先を下げた見本', 'toeClearance'));
      select.add(new Option('膝を曲げにくい見本', 'stiffKnee'));
      body.append(select);
    }
    confirm('所見から試す動き', () => {
      const d = { ...c.detail };
      for (const key of ['kneeHyperextension', 'circumduction', 'hipHiking', 'elbowBend'])
        d[key] = next.detail[key];
      if (select.value) d[select.value] = [0, 35, 65, 100][grade(low.severity)];
      if (!options.length && !select.value) return;
      undo = c;
      $('undoReport').disabled = false;
      load(config(d, c.side, c.cane), f);
      toast('所見を反映しました。設定から取り消せます。');
    });
  }
  $('undoReport').onclick = () => {
    prefs.close();
    load(undo, current().f);
    undo = null;
    $('undoReport').disabled = true;
    toast('反映前の設定に戻しました');
  };
  $('file').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    $('error').textContent = '';
    body.replaceChildren();
    try {
      if (file.size > (report ? MAX_REPORT_BYTES : 20000)) throw Error('ファイルが大きすぎます。');
      const text = await file.text();
      if (report) return showReport(parseInput(text));
      const result = decode(text);
      function open() {
        undo = null;
        $('undoReport').disabled = true;
        load(result.config, result.fraction);
        toast('設定を開きました');
      }
      if (!result.legacy) {
        prefs.close();
        open();
        return;
      }
      const { createScene } = await import('../v0.6/scene.js');
      const canvas = node('canvas'),
        range = node('input');
      range.type = 'range';
      range.min = 0;
      range.max = 1000;
      range.value = result.fraction * 1000;
      range.setAttribute('aria-label', '旧モデルの歩行周期');
      body.append(
        node(
          'p',
          '旧版の動きを確認できます。新版は接地・関節の計算と調整範囲が異なります。脚、歩幅、強調度を引き継ぎ、支持時間は近似します。元ファイルは変更しません。',
        ),
        canvas,
        range,
      );
      confirm('旧版を確認して変換', open);
      try {
        const old = result.legacy.config,
          scene = createScene(canvas, old);
        range.oninput = () => scene.render(old, range.value / 1000);
        range.oninput();
        scene.view('side', old, scene.render(old, result.fraction).distance);
        range.oninput();
        preview.addEventListener('close', () => scene.dispose(), { once: true });
      } catch {
        canvas.replaceWith(node('p', '旧版の3D表示を利用できません。'));
        range.hidden = true;
      }
    } catch (err) {
      $('error').textContent = err instanceof SyntaxError ? 'JSONを読み取れません。' : err.message;
    }
  };
}
