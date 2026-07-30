import { it, expect } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

import { buildRuntimeSetup } from '../check_runtime_env.mjs';
import { NODE_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

it('writes runtime setup json and markdown artifacts', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'defects-analysis-runtime-'));
  const result = await buildRuntimeSetup('BCIN-5809', ['jira', 'github'], outDir, {
    env: { TEST_RUNTIME_ENV_OK: '1' },
  });

  expect(result.blocked).toBe(false);
  const json = JSON.parse(await readFile(join(outDir, 'runtime_setup_BCIN-5809.json'), 'utf8'));
  const markdown = await readFile(join(outDir, 'runtime_setup_BCIN-5809.md'), 'utf8');
  expect(json.setup_entries.length).toBe(2);
  expect(markdown).toMatch(/Runtime Setup/);

  await rm(outDir, { recursive: true, force: true });
});

it('resolves jira wrapper independently of caller cwd', async () => {
  const workDir = await mkdtemp(join(tmpdir(), 'defects-analysis-runtime-cwd-'));
  const binDir = join(workDir, 'bin');
  const outDir = join(workDir, 'out');
  const envFile = join(workDir, '.jira.env');
  const logFile = join(workDir, 'jira.log');
  const jiraStub = join(binDir, 'jira');
  const script = new URL('../check_runtime_env.mjs', import.meta.url).pathname;

  await mkdir(binDir, { recursive: true });
  await writeFile(envFile, 'JIRA_API_TOKEN=test-token\nJIRA_BASE_URL=https://jira.real.example\n');
  await writeFile(
    jiraStub,
    '#!/usr/bin/env bash\nset -euo pipefail\nprintf \'CMD=%s\\n\' \"$*\" >> "$JIRA_STUB_LOG"\necho "jira ok"\n',
  );
  await writeFile(logFile, '');
  spawnSync('chmod', ['+x', jiraStub], { timeout: SMALL_BINARY_TIMEOUT_MS, encoding: 'utf8' });

  const result = spawnSync('node', [script, 'BCIN-5809', 'jira', outDir], {
    timeout: NODE_TIMEOUT_MS,
    cwd: workDir,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${binDir}:${process.env.PATH}`,
      JIRA_CLI_SCRIPT: jiraStub,
      JIRA_ENV_FILE: envFile,
      JIRA_STUB_LOG: logFile,
    },
  });

  expect(result.status).toBe(0);
  const json = JSON.parse(await readFile(join(outDir, 'runtime_setup_BCIN-5809.json'), 'utf8'));
  const log = await readFile(logFile, 'utf8');
  expect(json.setup_entries[0].status).toBe('ok');
  expect(log).toMatch(/CMD=me/);

  await rm(workDir, { recursive: true, force: true });
});

it('marks setup as blocked when a required source fails', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'defects-analysis-runtime-'));
  const result = await buildRuntimeSetup('BCIN-5809', ['jira'], outDir, {
    env: { TEST_RUNTIME_ENV_OK: '0' },
  });

  expect(result.blocked).toBe(true);
  expect(result.setup_entries[0].status).toBe('blocked');

  await rm(outDir, { recursive: true, force: true });
});

it('marks setup as not blocked when only github fails', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'defects-analysis-runtime-'));
  const result = await buildRuntimeSetup('BCIN-5809', ['jira', 'github'], outDir, {
    env: { TEST_RUNTIME_ENV_OK: '1', TEST_GITHUB_BLOCKED: '1' },
  });

  expect(result.blocked).toBe(false);
  const githubEntry = result.setup_entries.find((e) => e.source === 'github');
  expect(githubEntry.status).toBe('blocked');

  await rm(outDir, { recursive: true, force: true });
});
