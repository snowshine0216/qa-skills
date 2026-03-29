import { it, expect } from 'vitest'
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

it('fails fast when wrapper args are missing', () => {
  const script = new URL('../check_runtime_env.sh', import.meta.url).pathname;
  const r = spawnSync('bash', [script], { encoding: 'utf8' });
  expect(r.status).not.toBe(0);
});
