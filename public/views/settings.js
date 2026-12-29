import { api, attempt, button, card, field, form, h } from '../ui.js';

function agentCard(hasKey) {
  const result = h('div', {});
  const create = async () => {
    if (hasKey && !confirm('PCs using the current key stop updating until you install the new one. Create a new key?')) return;
    await attempt(async () => {
      const { key } = await api('POST', 'agent-key');
      hasKey = true;
      const command = `powershell -ExecutionPolicy Bypass -File .\\Install-SigHerd.ps1 -Server ${location.origin} -Key ${key}`;
      result.replaceChildren(...[
        h('p', {}, h('b', {}, 'Copy this now. The key is not shown again.')),
        h('pre', {}, command),
        // Browsers only allow copying on https pages.
        navigator.clipboard ? button('Copy command', () => attempt(() => navigator.clipboard.writeText(command), 'Copied.')) : null,
        location.protocol === 'https:' ? null : h('p', { className: 'muted' }, 'This server is not using https. For a test on your own network, add -AllowHttp to the command.'),
      ].filter(Boolean));
    });
  };
  return card('Windows agent', 'Download the installer, then run the command in PowerShell as administrator. The same command works from an RMM tool, Intune or Group Policy.',
    h('div', { className: 'actions' },
      h('a', { className: 'btn ghost', href: '/agent/Install-SigHerd.ps1', download: 'Install-SigHerd.ps1' }, 'Download installer'),
      button(hasKey ? 'Create a new key' : 'Create key', create, 'btn')), result);
}

export default async function settings() {
  const values = await api('GET', 'settings');
  return [
    h('h1', {}, 'Settings'),
    card('Company', 'Used in every signature.', form([
      field('Company name', 'company', { value: values.company || '' }),
      field('Website', 'website', { type: 'url', value: values.website || '', placeholder: 'https://www.example.com' }),
      field('Phone', 'phone', { value: values.phone || '', hint: 'Used for people without their own number.' }),
      field('Logo address', 'logo', { type: 'url', value: values.logo || '', hint: 'A public https:// address of a PNG or JPG, because people outside your company need to load it.' }),
      field('Logo width', 'logo_width', { type: 'number', min: 20, max: 600, value: values.logo_width || 200, hint: 'In pixels. Save the image at twice this width so it looks sharp.' }),
    ], 'Save', (input) => attempt(() => api('PUT', 'settings', input), 'Saved.'))),
    agentCard(values.has_agent_key),
    card('Your password', 'Changing it signs you out everywhere else.', form([
      field('Current password', 'current', { type: 'password', required: true, autocomplete: 'current-password' }),
      field('New password', 'password', { type: 'password', required: true, minLength: 12, autocomplete: 'new-password', hint: 'At least 12 characters.' }),
    ], 'Change password', (input) => attempt(() => api('POST', 'password', input), 'Password changed.'))),
  ];
}
