// One scripted example on the second affected-side swing only.
// No answers about sensation, terrain or fatigue enter this calculation.
export const EXAMPLES = {
  usual: 'いつも通り',
  low: '足が低い',
  brush: '床を擦る',
  catch: '引っかかる',
  trip: 'つんのめる',
};
export const clipEnd = 2.24;
export function moments(stance) {
  const at = (u) => 1 + stance + (1 - stance) * u;
  return { start: 1 + stance - 0.1, before: at(0.27), touch: at(0.46), lean: at(0.84), recover: clipEnd };
}
function fade(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * t * (10 + t * (6 * t - 15));
}
export function episode(kind, cycles, stance) {
  const u = (cycles - 1 - stance) / (1 - stance);
  const catches = kind === 'catch' || kind === 'trip';
  const brush = catches || kind === 'brush';
  const drop = fade(0.04, 0.39, u) * (1 - fade(0.56, 0.88, u));
  // Ease to a stationary toe during the catch, then resume progression.
  const hold = catches ? fade(0.26, 0.43, u) * (1 - fade(0.55, 0.87, u)) : 0;
  const lean = kind === 'trip' ? fade(0.43, 0.84, u) * (1 - fade(2, clipEnd, cycles)) : 0;
  const contact = brush && u >= 0.39 && u <= 0.56;
  return {
    drop: brush ? drop : kind === 'low' ? 0.84 * drop : 0,
    hold,
    lean,
    contact,
    label:
      lean > 0.02
        ? cycles >= 2
          ? '立て直す例'
          : '上体が前へ'
        : contact
          ? catches
            ? '引っかかり'
            : '擦れ'
          : '',
  };
}
