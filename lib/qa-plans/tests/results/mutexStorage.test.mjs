import { afterEach, beforeEach, expect, it } from 'vitest';
import { existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { seedQaRun } from '../../../../skills/qa-wdio-author/scripts/test/inputs/fixtures/qaRun.mjs';
import { writeRunCells } from '../../results/writeCells.mjs';

let root;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'qa-mutex-storage-')); });
afterEach(() => rmSync(root, { recursive: true, force: true }));
const lockPath = seed => join(seed.qaRun, '.test-results.md.writeback.mutex.sqlite');
const selectEdits = run => [{ row: run.automationCandidates[0], column: 'Spec', value: 'tests/wdio/a.spec.js' }];

it.each(['no-op', 'edit'])('refuses an outside mutex database symlink before %s writeback', async operation => {
  const seed = seedQaRun(root);
  const outside = join(root, 'outside.sqlite');
  writeFileSync(outside, '');
  const sentinel = readFileSync(outside);
  symlinkSync(outside, lockPath(seed));
  const outcome = await writeRunCells({ runDir: seed.qaRun,
    selectEdits: operation === 'edit' ? selectEdits : () => [] }).catch(error => error);
  expect(readFileSync(outside)).toEqual(sentinel);
  expect(outcome).toBeInstanceOf(Error);
  expect(outcome.message).toMatch(/unsafe writeback mutex storage/);
  expect(readFileSync(seed.resultsPath, 'utf8')).toBe(seed.results);
});

it.each(['no-op', 'edit'])('refuses a hardlinked mutex database before %s writeback', async operation => {
  const seed = seedQaRun(root);
  const outside = join(root, 'outside.sqlite');
  writeFileSync(outside, '');
  const sentinel = readFileSync(outside);
  linkSync(outside, lockPath(seed));
  const outcome = await writeRunCells({ runDir: seed.qaRun,
    selectEdits: operation === 'edit' ? selectEdits : () => [] }).catch(error => error);
  expect(readFileSync(outside)).toEqual(sentinel);
  expect(outcome).toBeInstanceOf(Error);
  expect(outcome.message).toMatch(/unsafe writeback mutex storage/);
  expect(readFileSync(seed.resultsPath, 'utf8')).toBe(seed.results);
});

it('visibly refuses a nonregular mutex path before opening SQLite', async () => {
  const seed = seedQaRun(root);
  mkdirSync(lockPath(seed));
  await expect(writeRunCells({ runDir: seed.qaRun, selectEdits })).rejects.toThrow(/unsafe writeback mutex storage/);
  expect(readFileSync(seed.resultsPath, 'utf8')).toBe(seed.results);
});

const companionCases = ['-journal', '-wal', '-shm'].flatMap(suffix =>
  ['symlink', 'hardlink', 'directory'].flatMap(kind =>
    ['no-op', 'edit'].map(operation => ({ suffix, kind, operation }))));

it.each(companionCases)('refuses a $kind $suffix companion before $operation writeback', async ({ suffix, kind, operation }) => {
  const seed = seedQaRun(root);
  const outside = join(root, 'outside-companion');
  const sentinel = Buffer.from('PRESERVE THIS OUTSIDE FILE\n');
  writeFileSync(outside, sentinel);
  const companion = lockPath(seed) + suffix;
  if (kind === 'symlink') symlinkSync(outside, companion);
  if (kind === 'hardlink') linkSync(outside, companion);
  if (kind === 'directory') mkdirSync(companion);
  const outcome = await writeRunCells({ runDir: seed.qaRun,
    selectEdits: operation === 'edit' ? selectEdits : () => [] }).catch(error => error);
  expect(readFileSync(outside)).toEqual(sentinel);
  expect(outcome).toBeInstanceOf(Error);
  expect(outcome.message).toMatch(/unsafe writeback mutex storage/);
  expect(existsSync(lockPath(seed))).toBe(false);
  expect(readFileSync(seed.resultsPath, 'utf8')).toBe(seed.results);
});

it.each(['inside', 'dangling'])('refuses an %s mutex symlink without creating or mutating its target', async kind => {
  const seed = seedQaRun(root);
  const target = join(seed.qaRun, 'aliased.sqlite');
  if (kind === 'inside') writeFileSync(target, '');
  symlinkSync(target, lockPath(seed));
  await expect(writeRunCells({ runDir: seed.qaRun, selectEdits: () => [] }))
    .rejects.toThrow(/unsafe writeback mutex storage/);
  expect(existsSync(target)).toBe(kind === 'inside');
  if (kind === 'inside') expect(readFileSync(target)).toEqual(Buffer.alloc(0));
  expect(readFileSync(seed.resultsPath, 'utf8')).toBe(seed.results);
});

it('reuses a safe regular existing database for no-op and actual edits through a canonical run alias', async () => {
  const seed = seedQaRun(root);
  writeFileSync(lockPath(seed), '');
  const inode = lstatSync(lockPath(seed)).ino;
  const alias = join(root, 'run-alias');
  symlinkSync(seed.qaRun, alias, 'dir');
  await expect(writeRunCells({ runDir: alias, selectEdits: () => [] })).resolves.toEqual({ written: false });
  expect(readFileSync(seed.resultsPath, 'utf8')).toBe(seed.results);
  await expect(writeRunCells({ runDir: alias, selectEdits })).resolves.toEqual({ written: true });
  expect(lstatSync(lockPath(seed)).ino).toBe(inode);
  expect(readFileSync(seed.resultsPath, 'utf8')).toBe(seed.results.replace('| yes | |', '| yes | tests/wdio/a.spec.js |'));
  expect(readFileSync(seed.planPath, 'utf8')).toBe(seed.plan);
});
