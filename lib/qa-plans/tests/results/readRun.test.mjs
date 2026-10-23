import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { readRun } from '../../readRun.mjs';

const directories = [];
afterEach(async () => { await Promise.all(directories.splice(0).map(dir => rm(dir, { recursive: true, force: true }))); });
async function folder() {
  const dir = await mkdtemp(join(tmpdir(), 'qa-run-reader-'));
  directories.push(dir);
  return dir;
}

it('reads a real run folder without following its plan/finding links', async () => {
  const dir = await folder();
  await writeFile(join(dir, 'test-results.md'), await readFile(new URL('../fixtures/run-golden/test-results.md', import.meta.url)));
  expect(await readRun(dir)).toMatchObject({ filePath: join(dir, 'test-results.md'), runState: { status: 'finished' } });
});

it('names a missing results file', async () => {
  const dir = await folder();
  await expect(readRun(dir)).rejects.toMatchObject({ filePath: join(dir, 'test-results.md'), problem: expect.stringContaining('cannot read file') });
});

it('rejects results symlinks outside the run folder', async () => {
  const [dir, outside] = await Promise.all([folder(), folder()]);
  await writeFile(join(outside, 'source.md'), 'not a run');
  await symlink(join(outside, 'source.md'), join(dir, 'test-results.md'));
  await expect(readRun(dir)).rejects.toMatchObject({ filePath: join(dir, 'test-results.md'), problem: 'file resolves outside run folder' });
});
