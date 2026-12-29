import { api, button, h, table } from '../ui.js';

const STATES = {
  ok: ['Up to date', 'ok'],
  waiting: ['Update on its way', 'wait'],
  restart: ['Restart Outlook', 'wait'],
  not_listed: ['Not on the staff list', 'wait'],
  quiet: ['Not seen for a week', 'bad'],
  error: ['Error', 'bad'],
};

export default async function pcs(refresh) {
  const list = await api('GET', 'pcs');
  return [
    h('div', { className: 'title' }, h('h1', {}, 'PCs'), button('Refresh', refresh, 'btn ghost')),
    h('section', { className: 'card' },
      h('p', { className: 'muted' }, 'Each PC reports at sign-in and once an hour. For errors, see %LOCALAPPDATA%\\SigHerd\\agent.log on that PC.'),
      table(['PC', 'Outlook account', 'Windows user', 'Last seen', 'Status'], list.map((pc) => {
        const [label, look] = STATES[pc.state];
        return [pc.computer, pc.email, pc.windows_user, new Date(pc.last_seen).toLocaleString(), h('span', { className: `tag ${look}` }, label)];
      }), 'No PCs yet. Create an agent key on the Settings page, then run the install command on a PC.')),
  ];
}
