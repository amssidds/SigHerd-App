// Starts the portal: setup or sign-in first, then the page named in the address (#staff, #design ...).
import { api, attempt, button, field, form, h, toast } from './ui.js';
import banners from './views/banners.js';
import design from './views/design.js';
import pcs from './views/pcs.js';
import settings from './views/settings.js';
import staff from './views/staff.js';
import start from './views/start.js';

const PAGES = { start: ['Start', start], staff: ['Staff', staff], design: ['Design', design], banners: ['Banners', banners], pcs: ['PCs', pcs], settings: ['Settings', settings] };
const app = document.getElementById('app');
const logo = () => h('a', { className: 'brand', href: '#start' }, h('img', { src: '/favicon.svg', alt: '', width: 28, height: 28 }), 'SigHerd');

function signInPage(needsSetup) {
  const email = field('Email', 'email', { type: 'email', required: true, autocomplete: 'username' });
  const password = field('Password', 'password', {
    type: 'password', required: true, minLength: needsSetup ? 12 : 1,
    autocomplete: needsSetup ? 'new-password' : 'current-password', hint: needsSetup ? 'At least 12 characters.' : undefined,
  });
  const code = field('Setup code', 'code', { required: true, hint: 'Printed in the server log when it starts.' });
  const send = async (values) => {
    if (await attempt(() => api('POST', needsSetup ? 'setup' : 'login', values))) location.reload();
  };
  app.replaceChildren(h('main', { className: 'sign-in' }, logo(),
    h('h1', {}, needsSetup ? 'Set up SigHerd' : 'Sign in'),
    form(needsSetup ? [code, email, password] : [email, password], needsSetup ? 'Create my account' : 'Sign in', send)));
}

async function showPage(main, links) {
  const name = PAGES[location.hash.slice(1)] ? location.hash.slice(1) : 'start';
  const [title, view] = PAGES[name];
  for (const link of links) {
    if (link.hash === `#${name}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.title = `${title} | SigHerd`;
  const refresh = async () => {
    try {
      const content = await view(refresh);
      if (links.find((link) => link.hash === `#${name}`).hasAttribute('aria-current')) main.replaceChildren(...[content].flat());
    } catch (error) {
      toast(error.message, true);
    }
  };
  await refresh();
}

function portal(email) {
  const links = Object.entries(PAGES).map(([name, [title]]) => h('a', { href: `#${name}` }, title));
  const main = h('main', { className: 'page' });
  const signOut = button('Sign out', async () => { if (await attempt(() => api('POST', 'logout'))) location.reload(); });
  app.replaceChildren(h('header', { className: 'top' }, logo(), h('nav', { 'aria-label': 'Main' }, links),
    h('div', { className: 'who' }, h('span', {}, email), signOut)), main);
  addEventListener('hashchange', () => showPage(main, links));
  showPage(main, links);
}

try {
  const { setup, email } = await api('GET', 'status');
  if (email) portal(email);
  else signInPage(setup);
} catch (error) {
  toast(error.message, true);
}
