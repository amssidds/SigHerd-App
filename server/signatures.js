// Turns a design, a person and the company settings into the signature Outlook shows.
import { createHash } from 'node:crypto';

// Outlook Classic draws email with Word, so designs use tables and inline styles.
export const STARTER_DESIGN = `<table cellpadding="0" cellspacing="0" border="0" style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#1f2328;">
  <tr><td style="padding-bottom:10px;">Regards,</td></tr>
  <tr><td><b style="font-size:13pt;">{{name}}</b></td></tr>
  {{#title}}<tr><td>{{title}}</td></tr>{{/title}}
  {{#company}}<tr><td style="padding-top:6px;"><b>{{company}}</b></td></tr>{{/company}}
  {{#phone}}<tr><td>Phone: {{phone}}</td></tr>{{/phone}}
  {{#mobile}}<tr><td>Mobile: {{mobile}}</td></tr>{{/mobile}}
  <tr><td>Email: <a href="mailto:{{email}}" style="color:#006039;">{{email}}</a></td></tr>
  {{#website}}<tr><td><a href="{{website}}" style="color:#006039;">{{website_label}}</a></td></tr>{{/website}}
  {{#logo}}<tr><td style="padding-top:10px;"><img src="{{logo}}" width="{{logo_width}}" alt="{{company}}"></td></tr>{{/logo}}
  {{#banner}}<tr><td style="padding-top:10px;">{{banner}}</td></tr>{{/banner}}
</table>`;

export const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function bannerHtml(banner) {
  if (!banner) return '';
  const image = `<img src="${escapeHtml(banner.image_url)}" width="460" border="0" alt="${escapeHtml(banner.name)}">`;
  return banner.link_url ? `<a href="${escapeHtml(banner.link_url)}">${image}</a>` : image;
}

function valuesFor(person, settings) {
  const website = settings.website || '';
  return {
    name: person.name,
    title: person.title,
    email: person.email,
    phone: person.phone || settings.phone || '',
    mobile: person.mobile,
    company: settings.company || '',
    website,
    website_label: website.replace(/^https?:\/\//, '').replace(/\/$/, ''),
    logo: settings.logo || '',
    logo_width: settings.logo_width || '200',
  };
}

// {{field}} is replaced by its value. {{#field}}...{{/field}} is kept only when the field has a value.
export function render(design, person, settings, banner) {
  const values = valuesFor(person, settings);
  const bannerMarkup = bannerHtml(banner);
  const has = (field) => Boolean(field === 'banner' ? bannerMarkup : values[field]);
  const html = design
    .replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, field, inner) => (has(field) ? inner : ''))
    .replace(/\{\{(\w+)\}\}/g, (_, field) => (field === 'banner' ? bannerMarkup : escapeHtml(values[field] ?? '')))
    .replace(/^\s*\n/gm, '');

  const text = [
    'Regards,', '', values.name, values.title, values.company,
    values.phone && `Phone: ${values.phone}`,
    values.mobile && `Mobile: ${values.mobile}`,
    `Email: ${values.email}`,
    values.website,
  ].filter((line, i) => i < 2 || line).join('\r\n');

  const hash = createHash('sha256').update(`${html}\n${text}`).digest('hex').slice(0, 16);
  return { html, text, hash };
}

// Dates are in the server's own time zone (set TZ to change it).
const today = () => new Date().toLocaleDateString('sv-SE');

export function currentBanner(db) {
  const day = today();
  return db.prepare('SELECT * FROM banners WHERE start_date <= ? AND end_date >= ? ORDER BY id DESC LIMIT 1').get(day, day);
}

export function signatureFor(db, settings, email) {
  const person = db.prepare('SELECT * FROM staff WHERE email = ?').get(email);
  if (!person) return null;
  const design = (person.design_id && db.prepare('SELECT html FROM designs WHERE id = ?').get(person.design_id))
    || db.prepare('SELECT html FROM designs ORDER BY is_default DESC, id LIMIT 1').get();
  return render(design.html, person, settings, currentBanner(db));
}
