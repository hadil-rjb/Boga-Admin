/* ============================================================
   Layouts, the table (pure): cells pasted from Excel or Google Sheets (tab-separated text), put under a layout's fields.
   A row: { values: { field: text }, version: the version's id }.
   ============================================================ */
const MARK = /^\s*(?:[•*]\s*|[-–]\s+|[\d٠-٩]{1,2}(?:[.)]\s*(?![\d٠-٩])|\s*[-–]\s+))/, INVISIBLE = /[‎‏‪-‮⁦-⁩]/g;
/** A line of a pasted list without its bullet or number */
export const unlist = (s) => String(s).replace(INVISIBLE, '').replace(MARK, '').trim();

/** Every line has a bullet, or they are numbered 1, 2, 3… : only then are the marks not part of the words */
function isList(lines) {
  if (lines.length < 2) return false; const L = lines.map((l) => l.replace(INVISIBLE, '')), digit = (c) => (c > '9' ? c.charCodeAt(0) - 0x660 : +c);
  return L.every((l) => /^\s*(?:[•*]|[-–]\s)/.test(l)) || L.every((l, i) => { const m = /^\s*([\d٠-٩]{1,2})/.exec(l); return m && MARK.test(l) && [...m[1]].reduce((n, c) => n * 10 + digit(c), 0) === i + 1; });
}

/** Excel quotes a cell only when it holds a tab, a line break or a quote: "a ""b""" ; any other quote is text */
export function parseCells(text) {
  const s = String(text || '').replace(/\r\n?/g, '\n'), rows = [[]]; let i = 0;
  const end = (j) => j >= s.length || s[j] === '\t' || s[j] === '\n';
  while (i < s.length) {
    let cell = null;
    if (s[i] === '"') { let j = i + 1, v = ''; while (j < s.length) { if (s[j] === '"') { if (s[j + 1] === '"') { v += '"'; j += 2; continue; } break; } v += s[j++]; } if (s[j] === '"' && end(j + 1)) { cell = v; i = j + 1; } }
    if (cell == null) { let j = i; while (!end(j)) j++; cell = s.slice(i, j); i = j; }
    rows[rows.length - 1].push(cell.trim());
    if (s[i] === '\n') rows.push([]); else if (s[i] === '\t' && i === s.length - 1) rows[rows.length - 1].push('');
    i++;
  }
  while (rows.length && !rows[rows.length - 1].some(Boolean)) rows.pop(); // an empty row inside stays: the columns beside it keep their level
  const full = rows.filter((r) => r.some(Boolean)); return rows.every((r) => r.length === 1) && isList(full.map((r) => r[0])) ? full.map(([c]) => [unlist(c)]) : rows;
}

const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
/** version: null when the cells name none */
export function fillRows(cells, fields, versions, axis = 'Version') {
  if (!cells.length) return [];
  const key = (c) => fields.find((f) => same(f, c)) || (same(c, 'version') || same(c, axis) ? 'Version' : null), head = cells.length > 1 && cells[0].every((c) => !c || key(c)) && cells[0].some(key);
  const cols = head ? cells[0].map((c) => (c ? key(c) : null)) : [...fields, 'Version'];
  return cells.slice(head ? 1 : 0).map((r) => {
    const row = { values: {}, version: null };
    r.forEach((c, i) => { if (cols[i] === 'Version' && !(fields.includes('Version') && head)) { const v = versions.find((x) => same(x.name, c)); if (v) row.version = v.id; } else if (cols[i]) row.values[cols[i]] = c; });
    return row;
  });
}
/** The rows with some text, `max` at most. rest: those left for the next time */
export function cleanRows(rows, max) {
  const all = rows.map((r) => ({ ...r, values: Object.fromEntries(Object.entries(r.values).map(([k, v]) => [k, String(v || '').trim()])) })).filter((r) => Object.values(r.values).some(Boolean));
  const rest = all.slice(max); return { rows: all.slice(0, max), over: rest.length, ...(rest.length ? { rest } : {}) };
}
