import { it, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile, chmod, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

it('stops successfully when phase0 returns a delegated run marker', async () => {
  const root = await mkdtemp(join(tmpdir(), 'reporter-orchestrate-'));
  const scriptsDir = join(root, 'scripts');
  await mkdir(scriptsDir, { recursive: true });
  await writeFile(
    join(scriptsDir, 'phase0.sh'),
    '#!/usr/bin/env bash\necho "DELEGATED_RUN: delegated.json"\nexit 0\n'
  );
  await chmod(join(scriptsDir, 'phase0.sh'), 0o755);
  await writeFile(
    join(scriptsDir, 'orchestrate.sh'),
    '#!/usr/bin/env bash\nbash "$(dirname "$0")/phase0.sh" "$@"\n'
  );
  await chmod(join(scriptsDir, 'orchestrate.sh'), 0o755);
  const r = spawnSync('bash', [join(scriptsDir, 'orchestrate.sh'), 'BCIN-9000'], { timeout: BASH_TIMEOUT_MS, encoding: 'utf8' });
  expect(r.status).toBe(0);
  expect(r.stdout).toMatch('DELEGATED_RUN:');
  await rm(root, { recursive: true, force: true });
}, 65000);
