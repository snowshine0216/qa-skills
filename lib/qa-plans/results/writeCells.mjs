import { readFile, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path';
import { createProcessMutex } from '../../processMutex.mjs';
import { writeFileAtomic } from '../../json-io.mjs';
import { parseRun } from '../parseRun.mjs';
import { approvedAutomationRows, realDefectRows } from '../gates.mjs';
import { planError } from '../errors.mjs';
import { assertSafeMutexStorage } from './mutexStorage.mjs';

function cellSpan(line, index) {
  const start = line.search(/\S/);
  const end = line.trimEnd().length;
  const begins = line[start] === '|';
  const boundaries = [];
  let escaped = false;
  for (let i = start; i < end; i += 1) {
    if (!escaped && line[i] === '|') boundaries.push(i);
    escaped = !escaped && line[i] === '\\';
  }
  const dividers = boundaries.filter(i => i !== start || !begins);
  const stops = [begins ? start + 1 : start, ...dividers.map(i => i + 1)];
  return [stops[index], dividers[index] ?? end];
}

function replaceCell(line, column, value) {
  const [start, end] = cellSpan(line, column);
  const cell = line.slice(start, end);
  const left = cell.match(/^\s*/)[0];
  const right = cell.trim() ? cell.match(/\s*$/)[0] : ' ';
  return line.slice(0, start) + left + value.replace(/\|/g, '\\|') + right + line.slice(end);
}

export function replaceRunCells({ text, run, edits }) {
  const lines = text.split(/(?<=\n)/);
  return edits.reduce((current, { row, column, value }) => {
    if (!['Spec', 'Jira'].includes(column) || !Object.hasOwn(row.source.columns, column)) {
      throw planError(run.filePath, 'only Spec and Jira bot cells are writable');
    }
    const authorized = column === 'Spec' ? approvedAutomationRows(run) : realDefectRows(run);
    if (!authorized.includes(row)) throw planError(run.filePath, 'human gate is closed');
    const existing = row[column === 'Spec' ? 'spec' : 'jira'];
    if (existing?.trim() && existing !== value) {
      throw planError(run.filePath, `row already has a ${column}; reconcile before retry`);
    }
    if (/[\r\n]/.test(value)) throw planError(run.filePath, 'cell value must be a single line');
    const index = row.source.line - 1;
    const original = current[index];
    const ending = original.match(/\r?\n$/)?.[0] ?? '';
    if (original.slice(0, original.length - ending.length) !== row.rawLine) {
      throw planError(run.filePath, 'source row changed');
    }
    return current.map((line, i) => i === index
      ? replaceCell(row.rawLine, row.source.columns[column], value) + ending : line);
  }, lines).join('');
}

export async function writeRunCells({ runDir, selectEdits }, io = {}) {
  const read = io.readFile ?? readFile;
  const write = io.writeFileAtomic ?? writeFileAtomic;
  const filePath = resolve(runDir, 'test-results.md');
  const root = await realpath(runDir);
  const actual = await realpath(filePath);
  const local = relative(root, actual);
  if (local === '..' || local.startsWith('../') || isAbsolute(local)) {
    throw planError(filePath, 'file resolves outside run folder');
  }
  const mutex = createProcessMutex(dirname(actual), `${basename(actual)}.writeback`, {
    busyLabel: `Run writeback ${actual}; retry after the active writer finishes`,
    beforeAcquireAttempt: () => assertSafeMutexStorage(mutex.path),
  });
  return mutex.run(async () => {
    if (await realpath(filePath) !== actual) throw planError(filePath, 'run target changed; retry');
    return publishCells({ filePath: actual, selectEdits, read, write });
  });
}

async function publishCells({ filePath, selectEdits, read, write }) {
  const text = await read(filePath, 'utf8');
  const run = parseRun({ text, filePath });
  const edits = await selectEdits(run);
  if (!edits.length) return { written: false };
  const next = replaceRunCells({ text, run, edits });
  if (await read(filePath, 'utf8') !== text) throw planError(filePath, 'run changed before writeback; retry');
  await write(filePath, next);
  return { written: true };
}
