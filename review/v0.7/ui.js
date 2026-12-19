export const $ = (id) => document.getElementById(id);
export function node(tag, text = '', className = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}
export function button(label, action, style) {
  const el = node('button', label, style);
  el.onclick = action;
  return el;
}
export function pressed(el, value) {
  el.setAttribute('aria-pressed', String(Boolean(value)));
}
export function notify(message = '') {
  $('status').textContent = message;
  $('status').hidden = !message;
  if (message) $('status').scrollIntoView({ block: 'nearest' });
}
export function ask(title, message, action) {
  $('question').textContent = title;
  $('message').textContent = message;
  $('accept').textContent = action;
  const dialog = $('confirm');
  dialog.returnValue = 'no';
  return new Promise((resolve) => {
    dialog.onclose = () => resolve(dialog.returnValue === 'yes');
    dialog.showModal();
  });
}
export function download(name, text, type = 'application/json') {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
