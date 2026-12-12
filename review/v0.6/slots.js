import { encodeSettings, decodeSettings } from './settings.js?v=0.6.3';
export const slots = { usual: 'いつも', today: '今日', tired: '疲れた時', good: '調子のよい時' };
const prefix = 'ippo.v06.';
export function loadSlot(id, store = window.localStorage) {
  const text = store.getItem(prefix + id);
  if (text === null) return null;
  return decodeSettings(text);
}
export function saveSlot(id, state, include, store = window.localStorage) {
  if (!Object.hasOwn(slots, id)) throw Error();
  const json = encodeSettings(state.config, state.cycles, state.observationPhase, !include);
  store.setItem(prefix + id, json);
}
export function removeSlot(id, store = window.localStorage) {
  store.removeItem(prefix + id);
}
