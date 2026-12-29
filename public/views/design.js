import { api, attempt, button, field, h } from '../ui.js';

const PLACEHOLDERS = ['name', 'title', 'email', 'phone', 'mobile', 'company', 'website', 'website_label', 'logo', 'logo_width', 'banner'];
let openId = null;

export default async function design(refresh) {
  const [designs, people] = await Promise.all([api('GET', 'designs'), api('GET', 'staff')]);
  const current = designs.find(({ id }) => id === openId) || designs[0];
  openId = current.id;

  const picker = h('select', { 'aria-label': 'Design', onchange: () => { openId = Number(picker.value); refresh(); } },
    designs.map(({ id, name, is_default }) => h('option', { value: id }, is_default ? `${name} (default)` : name)));
  picker.value = current.id;

  // The preview is a normal form post into the frame, so the server can show it in a sandbox.
  const html = h('textarea', { name: 'html', rows: 22, spellcheck: false, 'aria-label': 'HTML', value: current.html });
  const person = h('select', { name: 'person', 'aria-label': 'Preview as' },
    h('option', { value: '' }, 'Example person'), people.map(({ id, name }) => h('option', { value: id }, name)));
  const frame = h('iframe', { name: 'preview', title: 'Signature preview' });
  const editor = h('form', { method: 'post', action: '/api/preview', target: 'preview', className: 'editor' },
    h('div', {}, field('Name', 'name', { value: current.name, required: true }), h('label', {}, 'HTML', html)),
    h('div', {}, h('label', {}, 'Preview as', person), frame));

  let timer;
  const show = () => { clearTimeout(timer); timer = setTimeout(() => editor.submit(), 300); };
  html.addEventListener('input', show);
  person.addEventListener('change', show);
  setTimeout(show);

  const values = () => ({ name: editor.elements.name.value, html: html.value });
  const act = (action, message) => async () => { if (await attempt(action, message)) refresh(); };
  const copy = async () => { openId = (await api('POST', 'designs', { ...values(), name: `${values().name} copy` })).id; };
  const remove = async () => { if (confirm(`Delete ${current.name}?`)) await api('DELETE', `designs/${current.id}`); };

  return [
    h('div', { className: 'title' }, h('h1', {}, 'Design'), h('div', { className: 'actions' }, picker,
      button('Copy', act(copy, 'Copied.'), 'btn ghost'),
      current.is_default ? null : button('Make default', act(() => api('POST', `default-design/${current.id}`), 'This is now the default.'), 'btn ghost'),
      current.is_default ? null : button('Delete', act(remove), 'btn ghost'),
      button('Save', act(() => api('PUT', `designs/${current.id}`, values()), 'Saved. PCs pick it up within the hour.'), 'btn'))),
    h('section', { className: 'card' }, editor),
    h('section', { className: 'card' }, h('h2', {}, 'Placeholders'),
      h('p', { className: 'muted' }, 'SigHerd fills these in for each person. To hide a line when a field is empty, wrap it like this: {{#mobile}}Mobile: {{mobile}}{{/mobile}}'),
      h('p', { className: 'chips' }, PLACEHOLDERS.map((name) => h('code', {}, `{{${name}}}`)))),
  ];
}
