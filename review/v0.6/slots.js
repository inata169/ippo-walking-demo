import { encodeSettings, decodeSettings } from './settings.js?v=0.6.4';
export const slots = { usual: 'いつも', today: '今日', tired: '疲れた時', good: '調子のよい時' };
const prefix = 'ippo.v06.';
const format = 'ippo-walking-slots';
function key(id) {
  if (!Object.hasOwn(slots, id)) throw Error('保存先が不正です。');
  return prefix + id;
}
export function loadSlot(id, store = window.localStorage) {
  const text = store.getItem(key(id));
  return text === null ? null : decodeSettings(text);
}
// Validate first and retain the previous strings until the entire write has been checked.
function writeChecked(entries, store) {
  const before = new Map(entries.map(([id]) => [id, store.getItem(key(id))]));
  const written = [];
  try {
    for (const [id, text] of entries) {
      store.setItem(key(id), text);
      written.push(id);
      if (store.getItem(key(id)) !== text) throw Error('読み戻しに失敗しました。');
    }
  } catch (error) {
    for (const id of written.reverse()) {
      const old = before.get(id);
      if (old === null) store.removeItem(key(id));
      else store.setItem(key(id), old);
    }
    throw error;
  }
}
export function saveSlot(id, state, include, store = window.localStorage) {
  const json = encodeSettings(state.config, state.cycles, state.observationPhase, !include);
  decodeSettings(json);
  writeChecked([[id, json]], store);
}
export function removeSlot(id, store = window.localStorage) {
  store.removeItem(key(id));
  if (store.getItem(key(id)) !== null) throw Error('削除できませんでした。');
}
// Re-encode through the settings whitelist rather than copying arbitrary site data.
function cleanRecord(data) {
  const { config, cycles, sceneId } = decodeSettings(JSON.stringify(data));
  return encodeSettings(config, cycles, sceneId, !data.config.feelings && !data.config.observations);
}
export function exportSlots(store = window.localStorage) {
  const records = {};
  for (const id of Object.keys(slots)) {
    const text = store.getItem(key(id));
    if (text !== null) records[id] = JSON.parse(cleanRecord(JSON.parse(text)));
  }
  if (!Object.keys(records).length) throw Error('保存済みの記録がありません。');
  return JSON.stringify({ format, version: 1, records }, null, 2);
}
export function readBackup(text) {
  if (typeof text !== 'string' || text.length > 100000) throw Error('ファイルが大きすぎます。');
  const data = JSON.parse(text);
  if (data?.format !== format || data.version !== 1 || !data.records || Array.isArray(data.records))
    throw Error('「保存枠を書き出す」で作ったファイルを選んでください。');
  const entries = Object.entries(data.records).map(([id, record]) => {
    key(id);
    return [id, cleanRecord(record)];
  });
  if (!entries.length) throw Error('記録がありません。');
  return entries;
}
export function restoreSlots(text, store = window.localStorage) {
  writeChecked(readBackup(text), store);
}
