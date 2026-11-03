import { maskMarkdown } from '../markdown.mjs';
import { tableCells, plainCell } from '../tableCells.mjs';
import { planError } from '../errors.mjs';

export function runTableLayout(section, name, columns, filePath, optional = []) {
  const lines = maskMarkdown(section.lines.join('\n')).split('\n');
  const rows = lines.map(tableCells).map(row => columns[0] === '' && row.length === columns.length - 1
    && row[0] === columns[1] ? ['', ...row] : row);
  const index = rows.findIndex(row => {
    const labels = row.map(plainCell);
    const required = labels.filter(label => !optional.includes(label));
    return required.length === columns.length && columns.every((column, i) => required[i] === column)
      && optional.every(label => labels.filter(value => value === label).length <= 1);
  });
  if (index < 0) throw planError(filePath, `missing ${name} table`);
  const header = rows[index].map(plainCell);
  if (rows[index + 1]?.length !== header.length || !rows[index + 1].every(cell => /^:?-{3,}:?$/.test(cell))) {
    throw planError(filePath, `malformed ${name} table separator`);
  }
  const separator = lines[index + 1].trim();
  const borders = { leadingBorder: separator.startsWith('|'), trailingBorder: separator.endsWith('|') };
  return { header, borders, index, lines, headerLine: section.lines[index], separatorLine: section.lines[index + 1] };
}

export function parseRunTable(section, name, columns, filePath, optional = []) {
  const { header, borders, index, lines } = runTableLayout(section, name, columns, filePath, optional);
  const tail = lines.slice(index + 2).map(line => tableCells(line, borders));
  const stop = tail.findIndex(row => row.length === 1 && !row[0]);
  return tail.slice(0, stop < 0 ? undefined : stop).map((rawCells, rowIndex) => {
    const line = section.firstLine + index + 2 + rowIndex;
    if (rawCells.length !== header.length) throw planError(filePath, `malformed ${name} row at line ${line}: expected ${header.length} cells`);
    return { cells: rawCells.map(plainCell), rawCells, rawLine: section.lines[index + 2 + rowIndex], source: { filePath, line, rowIndex, columns: Object.fromEntries(header.map((label, i) => [label, i])) } };
  });
}

export function namedRows(section, name, columns, keys, filePath, optional = []) {
  return parseRunTable(section, name, columns, filePath, optional).map(({ cells, ...context }) => ({
    ...Object.fromEntries(keys.map((key, index) => [key, cells[context.source.columns[[...columns, ...optional][index]]] ?? ''])), ...context,
  }));
}
