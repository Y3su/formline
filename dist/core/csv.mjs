// Handles RFC 4180 quoting, UTF-8 BOM, and CRLF without losing embedded JSON.
export function parseCSV(input) {
  const text = input.replace(/^\uFEFF/, '');
  const records = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (quoted || !field) {
        quoted = !quoted;
      } else {
        throw new Error('Unexpected quote in CSV near row ' + (records.length + 1) + '. Quote the entire field.');
      }
    } else if (!quoted && (ch === ',' || ch === '\n' || ch === '\r')) {
      row.push(field);
      field = '';
      if (ch !== ',') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        if (row.some(Boolean)) records.push(row);
        row = [];
      }
    } else {
      field += ch;
    }
  }
  if (quoted) throw new Error('A CSV field has an unclosed quote.');
  row.push(field);
  if (row.some(Boolean)) records.push(row);
  const headers = records.shift()?.map(value => value.trim()) ?? [];
  if (new Set(headers).size !== headers.length) throw new Error('CSV column names must be unique.');
  return records.map(values => Object.fromEntries(headers.map((name, index) => [name, values[index]?.trim() ?? ''])));
}

export function encodeCSV(headers, rows) {
  const escape = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
  return [headers.join(','), ...rows.map(row => headers.map(header => escape(row[header])).join(','))].join('\r\n') + '\r\n';
}
