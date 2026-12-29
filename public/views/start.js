import { api, h } from '../ui.js';

export default async function start() {
  const [settings, staff, pcs] = await Promise.all([api('GET', 'settings'), api('GET', 'staff'), api('GET', 'pcs')]);
  const steps = [
    ['Company details', 'Name, website, phone and logo.', '#settings', Boolean(settings.company)],
    ['Staff', 'Add people one by one, or import a CSV file.', '#staff', staff.length > 0],
    ['Design', 'Check how the signature looks, and change it if you like.', '#design', staff.length > 0],
    ['Windows agent', 'Create a key and run the install command on each PC.', '#settings', pcs.length > 0],
  ];
  const upToDate = pcs.filter(({ state }) => state === 'ok').length;
  const number = (label, value) => h('div', { className: 'number' }, h('span', {}, label), h('b', {}, value));
  return [
    h('h1', {}, 'Start'),
    h('div', { className: 'numbers' }, number('People', staff.length), number('Outlook accounts', pcs.length), number('Up to date', upToDate)),
    h('ol', { className: 'steps' }, steps.map(([title, text, href, done]) =>
      h('li', { className: done ? 'done' : '' }, h('div', {}, h('a', { href }, title), h('p', { className: 'muted' }, text)), h('span', { className: `tag ${done ? 'ok' : ''}` }, done ? 'Done' : 'To do')))),
  ];
}
