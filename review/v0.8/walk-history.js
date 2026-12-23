import { config, fields } from './settings.js';

export const historyKey = 'ippo.v08.walkHistory.v1';
const limit = 20;

function snapshot(c, compact) {
  if (!c?.side || typeof c.cane !== 'boolean' || !c.detail ||
      !fields.every(({ id }) => Object.hasOwn(c.detail, id))) {
    throw Error('歩き方の設定が不足しています。');
  }
  const checked = config(c.detail, c.side, c.cane);
  // Only keep the model inputs. Never persist observations, video or clinical data.
  return compact ? { side: checked.side, cane: checked.cane, detail: checked.detail } : checked;
}

function checkedHistory(history, compact = false) {
  if (!Array.isArray(history?.past) || history.past.length > limit) throw Error('履歴の形式が不正です。');
  const ids = new Set();
  const past = history.past.map(({ id, date, config: c }) => {
    if (typeof id !== 'string' || !id || ids.has(id) ||
        typeof date !== 'string' || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString() !== date) {
      throw Error('履歴の番号または日時が不正です。');
    }
    ids.add(id);
    return { id, date, config: snapshot(c, compact) };
  });
  past.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const goal = history.goal;
  if (goal === null) return { past, goal: null };
  if (goal?.type === 'walk' && Number.isInteger(goal.id) && goal.id >= 1 && goal.id <= 48) {
    return { past, goal: { type: 'walk', id: goal.id } };
  }
  if (goal?.type === 'model') return { past, goal: { type: 'model', config: snapshot(goal.config, compact) } };
  throw Error('目標の歩き方が不正です。');
}

export function readHistory(storage) {
  const saved = storage.getItem(historyKey);
  return saved === null ? { past: [], goal: null } : checkedHistory(JSON.parse(saved));
}

export function writeHistory(storage, history) {
  storage.setItem(historyKey, JSON.stringify(checkedHistory(history, true)));
}

export function addPast(history, current) {
  const date = new Date().toISOString();
  let serial = 0;
  while (history.past.some((entry) => entry.id === date + '-' + serial)) serial++;
  const entry = { id: date + '-' + serial, date, config: current };
  return checkedHistory({ past: [entry, ...history.past.slice(0, limit - 1)], goal: history.goal });
}
