import { api, attempt, button, choice, confirmDelete, dialog, field, form, h, table } from '../ui.js';

const EXAMPLE = 'email,name,title,phone,mobile\nsarah@example.com,Sarah Mitchell,Operations Manager,+1 555 0142,';

export default async function staff(refresh) {
  const [people, designs] = await Promise.all([api('GET', 'staff'), api('GET', 'designs')]);
  const designName = (id) => designs.find((design) => design.id === id)?.name || 'Default';

  function edit(person) {
    const fields = [
      field('Email', 'email', { type: 'email', required: true, value: person?.email || '', hint: 'The address set up in their Outlook. Shared mailboxes such as info@ work too.' }),
      field('Name', 'name', { required: true, value: person?.name || '' }),
      field('Job title', 'title', { value: person?.title || '' }),
      field('Phone', 'phone', { value: person?.phone || '', hint: 'Leave empty to use the company phone.' }),
      field('Mobile', 'mobile', { value: person?.mobile || '' }),
      choice('Design', 'design_id', [['', 'Default'], ...designs.map(({ id, name }) => [id, name])], person?.design_id),
    ];
    const box = dialog(person ? 'Edit person' : 'Add person', form(fields, 'Save', async (values) => {
      const save = () => (person ? api('PUT', `staff/${person.id}`, values) : api('POST', 'staff', values));
      if (await attempt(save, 'Saved.')) { box.close(); refresh(); }
    }));
  }

  function importFile() {
    const file = h('input', { type: 'file', accept: '.csv,text/csv', required: true });
    const box = dialog('Import staff', h('div', {},
      h('p', { className: 'muted' }, 'Save your spreadsheet as CSV. The first line names the columns. People already on the list are updated by email address.'),
      h('pre', {}, EXAMPLE),
      form([h('label', {}, 'CSV file', file)], 'Import', async () => {
        let count;
        const csv = await file.files[0].text();
        if (await attempt(async () => { ({ count } = await api('POST', 'staff-import', { csv })); }, 'Imported.')) {
          box.close();
          await refresh();
          document.getElementById('toast').textContent = `${count} people imported.`;
        }
      })));
  }

  return [
    h('div', { className: 'title' }, h('h1', {}, 'Staff'), h('div', { className: 'actions' },
      h('a', { className: 'btn ghost', href: '/api/staff-export', download: 'staff.csv' }, 'Export'),
      button('Import', importFile, 'btn ghost'), button('Add person', () => edit(), 'btn'))),
    h('section', { className: 'card' }, table(['Name', 'Email', 'Job title', 'Design', ''], people.map((person) => [
      person.name, person.email, person.title || '-', designName(person.design_id),
      h('div', { className: 'actions' }, button('Edit', () => edit(person)), confirmDelete(person.name, () => api('DELETE', `staff/${person.id}`), refresh)),
    ]), 'Nobody yet. Add a person or import a CSV file.')),
  ];
}
