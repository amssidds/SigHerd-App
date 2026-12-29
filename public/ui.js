// Small helpers for building the page. All text goes in as text, never as HTML.

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key in el && key !== 'list' && key !== 'form') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return el;
}

export async function api(method, path, body) {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  // The session has ended: go back to the sign-in page.
  if (response.status === 401 && path !== 'login') location.reload();
  throw new Error(data.error || 'The server did not answer.');
}

let toastTimer;
export function toast(message, bad = false) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = `toast show${bad ? ' bad' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 5000);
}

// Runs an action and shows its error, if any. Returns true when it worked.
export async function attempt(action, done) {
  try {
    await action();
    if (done) toast(done);
    return true;
  } catch (error) {
    toast(error.message, true);
    return false;
  }
}

export function field(label, name, { hint, ...props } = {}) {
  return h('label', {}, label, h('input', { name, id: `f-${name}`, autocomplete: 'off', ...props }), hint ? h('small', {}, hint) : null);
}

export function choice(label, name, options, value) {
  const select = h('select', { name }, options.map(([id, text]) => h('option', { value: id }, text)));
  select.value = value ?? '';
  return h('label', {}, label, select);
}

export function form(fields, button, onSubmit, ...extra) {
  const submit = h('button', { type: 'submit', className: 'btn' }, button);
  return h('form', {
    className: 'form',
    onsubmit: async (event) => {
      event.preventDefault();
      submit.disabled = true;
      await onSubmit(Object.fromEntries(new FormData(event.target)));
      submit.disabled = false;
    },
  }, fields, h('div', { className: 'actions' }, submit, extra));
}

export const button = (label, onclick, className = 'btn ghost small') => h('button', { type: 'button', className, onclick }, label);

export function table(headings, rows, empty) {
  if (!rows.length) return h('p', { className: 'empty' }, empty);
  return h('div', { className: 'scroll' }, h('table', {},
    h('thead', {}, h('tr', {}, headings.map((heading) => h('th', { scope: 'col' }, heading)))),
    h('tbody', {}, rows.map((cells) => h('tr', {}, cells.map((cell) => h('td', {}, cell)))))));
}

export function dialog(title, content) {
  const box = h('dialog', { onclose: () => box.remove() },
    h('header', {}, h('h2', {}, title), button('Close', () => box.close())), content);
  document.body.append(box);
  box.showModal();
  return box;
}

export function card(title, text, ...content) {
  return h('section', { className: 'card' }, h('h2', {}, title), text ? h('p', { className: 'muted' }, text) : null, content);
}

export function confirmDelete(name, remove, refresh) {
  return button('Delete', async () => {
    if (!confirm(`Delete ${name}?`)) return;
    if (await attempt(remove, 'Deleted.')) refresh();
  });
}
