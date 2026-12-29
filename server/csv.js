// Just enough CSV for staff lists saved from Excel, Google Sheets or LibreOffice.

export function parseCsv(input) {
  const text = input.replace(/^\uFEFF/, '');
  const header = text.split(/\r?\n/, 1)[0];
  const separator = [',', ';', '\t'].sort((a, b) => header.split(b).length - header.split(a).length)[0];

  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const endCell = () => { row.push(cell.trim()); cell = ''; };
  const endRow = () => { endCell(); if (row.some(Boolean)) rows.push(row); row = []; };

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === separator) endCell();
    else if (char === '\n') endRow();
    else if (char !== '\r') cell += char;
  }
  endRow();

  const [names = [], ...body] = rows;
  const keys = names.map((name) => name.toLowerCase());
  return body.map((cells) => Object.fromEntries(keys.map((key, i) => [key, cells[i] ?? ''])));
}

export function toCsv(keys, rows) {
  const quote = (value) => (/[",;\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  return [keys, ...rows.map((row) => keys.map((key) => String(row[key] ?? '')))]
    .map((cells) => cells.map(quote).join(',')).join('\r\n') + '\r\n';
}
