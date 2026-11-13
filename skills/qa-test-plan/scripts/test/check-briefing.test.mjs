import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const skillRoot = resolve(import.meta.dirname, '../..');
const fixtures = join(skillRoot, 'scripts/test/contract/fixtures');

function runCheck(args) {
  return spawnSync(process.execPath, ['scripts/check-briefing.mjs', ...args], {
    cwd: skillRoot, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  });
}

async function featureDir(briefingText) {
  const dir = await mkdtemp(join(tmpdir(), 'qa-test-plan-briefing-'));
  await writeFile(join(dir, 'test-plan.md'), await readFile(join(fixtures, 'skeleton.md'), 'utf8'));
  if (briefingText !== null) await writeFile(join(dir, 'briefing.md'), briefingText);
  return dir;
}

describe('check-briefing CLI', () => {
  it('accepts the paired skeleton and briefing fixtures', async () => {
    const dir = await featureDir(await readFile(join(fixtures, 'briefing.md'), 'utf8'));
    try {
      const result = runCheck([dir]);
      expect(JSON.parse(result.stdout)).toEqual({ ok: true, problems: [] });
      expect(result.status).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('fails when the feature folder has no briefing', async () => {
    const dir = await featureDir(null);
    try {
      const result = runCheck([dir]);
      expect(JSON.parse(result.stdout)).toEqual({ ok: false, problems: ['briefing.md is missing'] });
      expect(result.status).toBe(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('exits 2 with usage when no feature folder is given', () => {
    const result = runCheck([]);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/Usage: node skills\/qa-test-plan\/scripts\/check-briefing\.mjs <feature-dir>/);
  });
});
