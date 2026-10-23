import { planError } from './errors.mjs';
import { maskMarkdown } from './markdown.mjs';
import { tableCells } from './tableCells.mjs';

function objectRow(row, filePath) {
  if (row.length !== 5) throw planError(filePath, 'malformed Test objects row: expected five cells');
  const [object, kind, status, where, usedBy] = row;
  return { object: object.replace(/^`(.*)`$/, '$1'), kind, status, where, usedBy };
}

export function parseTestObjects(text = '', filePath, required = false) {
  const rows = maskMarkdown(text).split('\n').map(tableCells);
  const headings = ['Object', 'Kind', 'Status', 'Where / how to create', 'Used by'];
  const header = rows.findIndex(row => row.length === 5 && row.every((cell, index) => cell === headings[index]));
  const separator = rows[header + 1];
  const valid = header >= 0 && separator?.length === 5 && separator.every(cell => /^:?-{3,}:?$/.test(cell));
  if (!valid) {
    if (required || text.trim()) throw planError(filePath, 'missing Test objects table');
    return [];
  }
  const tail = rows.slice(header + 2);
  const end = tail.findIndex(row => row.length === 1 && !row[0]);
  return (end < 0 ? tail : tail.slice(0, end)).map(row => objectRow(row, filePath));
}
