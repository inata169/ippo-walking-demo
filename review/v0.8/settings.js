import { normalize, fromPreset, DETAIL_FIELDS } from '../v0.6/patterns.js';
import { decodeSettings } from '../v0.6/settings.js';
export const fields = [
  ...DETAIL_FIELDS.filter((f) => f.id !== 'reducedSupport'),
  ...[
    ['vaulting', '非麻痺側の伸び上がり', 0, 100, 0, ''],
    ['footYaw', '足先の向き（＋は外）', -25, 30, 0, '°'],
    ['hipTurn', '膝の向き（＋は外）', -20, 25, 0, '°'],
    ['contactPitch', '接地時の足先（＋は下向き）', -16, 20, -9, '°'],
    ['otherOff', '非麻痺側の離地', 4, 24, 12, '%'],
    ['otherContact', '非麻痺側の接地', 34, 62, 50, '%'],
    ['toeOff', '麻痺側の離地', 44, 82, 62, '%'],
  ].map(([id, label, min, max, def, unit]) => ({ id, label, min, max, default: def, unit, step: 1 })),
];
export const defaults = Object.fromEntries(fields.map((f) => [f.id, f.default]));
export function config(detail = {}, side = 'right', cane = false) {
  const d = { ...defaults, ...detail };
  if (
    !['left', 'right'].includes(side) ||
    typeof cane !== 'boolean' ||
    fields.some((f) => !Number.isFinite(d[f.id]) || d[f.id] < f.min || d[f.id] > f.max) ||
    d.toeOff < d.otherContact + 3
  )
    throw Error('設定範囲や接地順を確認してください。');
  return {
    ...normalize({ side, cane, mode: 'detail' }),
    detail: Object.fromEntries(fields.map((f) => [f.id, d[f.id]])),
  };
}
export const presets = [
  ['基準歩行', {}, 'side'],
  ['足先の下がり', { toeClearance: 65, contactPitch: 3 }, 'side'],
  ['膝の曲げにくさ', { stiffKnee: 75, kneeStart: 15 }, 'side'],
  ['骨盤挙上', { hipHiking: 70 }, 'back'],
  ['分回し', { circumduction: 75 }, 'front'],
  ['反張膝', { kneeHyperextension: 85 }, 'side'],
  ['外側から接地', { contactPitch: 10, footRoll: 70, toeClearance: 40 }, 'feet'],
  ['短い立脚', { otherContact: 39, toeOff: 53 }, 'front'],
  ['非麻痺側の伸び上がり', { vaulting: 75 }, 'side'],
];
export function encode(c, fraction) {
  return JSON.stringify(
    {
      format: 'ippo-walking-settings',
      version: 4,
      phase: fraction,
      config: { side: c.side, cane: c.cane, detail: c.detail },
    },
    null,
    2,
  );
}
export function decode(text) {
  if (text.length > 20000) throw Error('動きの設定ファイルが大きすぎます。');
  const data = JSON.parse(text);
  if (data?.format !== 'ippo-walking-settings') throw Error('動きの設定JSONを選んでください。');
  if (data.version === 3 || data.version === 4) {
    const { phase, config: c } = data;
    if (
      !Number.isFinite(phase) ||
      phase < 0 ||
      phase > 1 ||
      !c?.detail ||
      !fields.every((f) => (data.version === 3 && f.id === 'vaulting') || Object.hasOwn(c.detail, f.id)) ||
      !c.side ||
      typeof c.cane !== 'boolean'
    )
      throw Error('設定項目または周期が不正です。');
    const detail = data.version === 3 ? { ...c.detail, vaulting: 0 } : c.detail;
    return { config: config(detail, c.side, c.cane), fraction: phase };
  }
  const old = decodeSettings(text),
    c = old.config;
  const d = c.mode === 'detail' ? c.detail : fromPreset(c);
  const shift = Math.min(16, Math.round(d.reducedSupport * 0.2));
  return {
    legacy: old,
    config: config({ ...d, otherContact: 50 - shift, toeOff: 62 - shift }, c.side, c.cane),
    fraction: old.cycles,
  };
}
