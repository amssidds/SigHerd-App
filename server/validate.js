// Checks input from the web portal and from CSV files.

export class BadRequest extends Error {}

const EMAIL = /^[^\s@"<>]+@[^\s@"<>]+\.[^\s@"<>]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function text(value, label, { max = 200, required = false } = {}) {
  const clean = String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  if (required && !clean) throw new BadRequest(`${label} is required.`);
  if (clean.length > max) throw new BadRequest(`${label} is too long (${max} characters at most).`);
  return clean;
}

export function email(value) {
  const clean = text(value, 'Email', { required: true }).toLowerCase();
  if (!EMAIL.test(clean)) throw new BadRequest(`"${clean}" is not a valid email address.`);
  return clean;
}

export function url(value, label, { required = false } = {}) {
  const clean = text(value, label, { max: 1000, required });
  if (!clean) return '';
  let parsed;
  try {
    parsed = new URL(clean);
  } catch {
    throw new BadRequest(`${label} must be a full web address, starting with https://`);
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new BadRequest(`${label} must start with https://`);
  return clean;
}

export function date(value, label) {
  const clean = String(value ?? '');
  if (!DATE.test(clean) || Number.isNaN(Date.parse(clean))) throw new BadRequest(`${label} must be a date.`);
  return clean;
}

export function person(db, input) {
  const designId = Number(input.design_id) || null;
  if (designId && !db.prepare('SELECT 1 FROM designs WHERE id = ?').get(designId)) throw new BadRequest('That design does not exist.');
  return {
    email: email(input.email),
    name: text(input.name, 'Name', { required: true }),
    title: text(input.title, 'Job title'),
    phone: text(input.phone, 'Phone', { max: 60 }),
    mobile: text(input.mobile, 'Mobile', { max: 60 }),
    design_id: designId,
  };
}

export function banner(input) {
  const clean = {
    name: text(input.name, 'Name', { required: true }),
    image_url: url(input.image_url, 'Image address', { required: true }),
    link_url: url(input.link_url, 'Link'),
    start_date: date(input.start_date, 'First day'),
    end_date: date(input.end_date, 'Last day'),
  };
  if (clean.end_date < clean.start_date) throw new BadRequest('The last day is before the first day.');
  return clean;
}

export function design(input) {
  const html = String(input.html ?? '').trim();
  if (!html) throw new BadRequest('The design is empty.');
  if (html.length > 50_000) throw new BadRequest('The design is too long.');
  return { name: text(input.name, 'Name', { required: true, max: 80 }), html };
}
