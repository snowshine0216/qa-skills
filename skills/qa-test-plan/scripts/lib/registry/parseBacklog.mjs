// Pure: parse a base backlog (one Markdown table | ID | Opened | Kind | Item | Source | Status |) and validate
// its rows. Returns { rows, problems }. A literal pipe inside a cell is written \|.

export const BACKLOG_KINDS = Object.freeze(['base-gap', 'unreachable-escape', 'probe-drift', 'open-constant', 'open-question']);
const COLUMNS = ['ID', 'Opened', 'Kind', 'Item', 'Source', 'Status'];
const ID = /^BG-[1-9]\d*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const STATUS = /^(open|closed: #\d+ \d{4}-\d{2}-\d{2})$/;

const cellsOf = line => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '')
  .split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, '|'));

const isRow = line => line.trim().startsWith('|');
const isRule = cells => cells.every(cell => /^:?-{3,}:?$/.test(cell));

function tableLines(text) {
  const lines = text.split('\n');
  const start = lines.findIndex(line => isRow(line) && cellsOf(line).join('|') === COLUMNS.join('|'));
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(line => !isRow(line));
  return (end < 0 ? rest : rest.slice(0, end)).map(cellsOf).filter(cells => !isRule(cells));
}

function rowProblems(row) {
  const at = `backlog ${row.id}`;
  return [
    ...(ID.test(row.id) ? [] : [`backlog: id "${row.id}" is not BG-<n>`]),
    ...(DATE.test(row.opened) ? [] : [`${at}: opened "${row.opened}" is not YYYY-MM-DD`]),
    ...(BACKLOG_KINDS.includes(row.kind) ? [] : [`${at}: kind "${row.kind}" is not one of ${BACKLOG_KINDS.join(', ')}`]),
    ...(row.item && row.source ? [] : [`${at}: item or source is empty`]),
    ...(STATUS.test(row.status) ? [] : [`${at}: status "${row.status}" is not open or closed: #<PR> <YYYY-MM-DD>`]),
  ];
}

const toRow = ([id, opened, kind, item, source, status]) => ({ id, opened, kind, item, source, status });

export function parseBacklog(text) {
  const table = tableLines(text);
  if (!table) return { rows: [], problems: [`backlog: no | ${COLUMNS.join(' | ')} | table`] };
  const shape = table.flatMap((cells, k) => (cells.length === COLUMNS.length ? [] : [`backlog: row ${k + 1} has ${cells.length} cells, not ${COLUMNS.length}`]));
  const rows = table.filter(cells => cells.length === COLUMNS.length).map(toRow);
  const dupes = rows.filter((row, k) => rows.findIndex(other => other.id === row.id) !== k)
    .map(row => `backlog: duplicate id ${row.id}`);
  return { rows, problems: [...shape, ...dupes, ...rows.flatMap(rowProblems)] };
}
