import { api, attempt, button, confirmDelete, dialog, field, form, h, table } from '../ui.js';

export default async function banners(refresh) {
  const list = await api('GET', 'banners');

  function edit(banner) {
    const fields = [
      field('Name', 'name', { required: true, value: banner?.name || '', hint: 'Also shown when the image is blocked.' }),
      field('Image address', 'image_url', { type: 'url', required: true, value: banner?.image_url || '', hint: 'A public https:// address of a PNG or JPG. It is shown 460 pixels wide.' }),
      field('Link', 'link_url', { type: 'url', value: banner?.link_url || '', hint: 'Where a click goes. Optional.' }),
      field('First day', 'start_date', { type: 'date', required: true, value: banner?.start_date || '' }),
      field('Last day', 'end_date', { type: 'date', required: true, value: banner?.end_date || '' }),
    ];
    const box = dialog(banner ? 'Edit banner' : 'Add banner', form(fields, 'Save', async (values) => {
      const save = () => (banner ? api('PUT', `banners/${banner.id}`, values) : api('POST', 'banners', values));
      if (await attempt(save, 'Saved.')) { box.close(); refresh(); }
    }));
  }

  return [
    h('div', { className: 'title' }, h('h1', {}, 'Banners'), button('Add banner', () => edit(), 'btn')),
    h('section', { className: 'card' },
      h('p', { className: 'muted' }, 'A banner appears under every signature between its dates, then goes away by itself. If two overlap, the newest one shows.'),
      table(['Name', 'First day', 'Last day', '', ''], list.map((banner) => [
        banner.name, banner.start_date, banner.end_date, banner.showing ? h('span', { className: 'tag ok' }, 'Showing now') : '',
        h('div', { className: 'actions' }, button('Edit', () => edit(banner)), confirmDelete(banner.name, () => api('DELETE', `banners/${banner.id}`), refresh)),
      ]), 'No banners yet.')),
  ];
}
