// Van Criekinge et al. (2023), Supplementary Table 5 and the Excel ReadMe.
// Left/right is a model setting. Never infer it from LesionLeft.
export const sideLabels = { P: '麻痺側', N: '非麻痺側' };
export const otherLeg = (side) => side === 'right' ? 'left' : 'right';
export const legName = (side) => side === 'right' ? '右脚' : '左脚';

export function showSideKey(container, selected) {
  // In a history comparison the selected legs can differ across models.
  const labels = Object.entries(sideLabels).map(([code, name]) => {
    const label = document.createElement('span');
    label.dataset.limb = code;
    const leg = code === 'P' ? selected : otherLeg(selected);
    label.textContent = name + '（' + code + '）' + (selected ? legName(leg) : '');
    return label;
  });
  container.replaceChildren(...labels);
}
