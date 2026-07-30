import { it, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const SCRIPT = new URL('../archive_run.sh', import.meta.url).pathname;

it('moves prior draft and final into archive during smart refresh', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'reporter-archive-'));
  await mkdir(join(runDir, 'archive'), { recursive: true });
  await writeFile(join(runDir, 'BCIN-5809_REPORT_DRAFT.md'), 'draft');
  await writeFile(join(runDir, 'BCIN-5809_REPORT_FINAL.md'), 'final');
  const r = spawnSync('bash', [SCRIPT, runDir, 'smart_refresh'], { timeout: BASH_TIMEOUT_MS, encoding: 'utf8' });
  expect(r.status).toBe(0);
  const archived = await readdir(join(runDir, 'archive'));
  expect(archived.length >= 2).toBeTruthy();
  await rm(runDir, { recursive: true, force: true });
}, 65000);
