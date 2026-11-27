import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const SKILL = fileURLToPath(new URL('../..', import.meta.url));
const run = args => spawnSync(process.execPath, ['scripts/list-classes.mjs', ...args], { cwd: SKILL, encoding: 'utf8', timeout: NODE_TIMEOUT_MS });
const violation = (name, value) => ({ name, violation: { Always: { violation: { False: { time: 1, condition: '() => x', snapshots: [{ index: 1, name: 'w', value, time: 1 }] } } } } });
const state = (index, violations) => JSON.stringify({ index, metadata: { timestamp: index * 1000, action: 'Wait', snapshots: [], violations } });

describe('list-classes.mjs', () => {
  it('prints the usage and exits 2 with no trace', () => {
    const r = run([]);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/usage/i);
  });

  it('lists a known and an unknown class from a trace', () => {
    const dir = mkdtempSync(join(tmpdir(), 'list-classes-'));
    const trace = join(dir, 'trace.json');
    writeFileSync(trace, [state(0, []), state(1, [violation('INV_PANELS_STAY', true), violation('noConsoleErrors', ['boom'])])].join('\n'));
    const r = run([trace]);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/INV_PANELS_STAY[\s\S]*bcin-10869/);
    expect(r.stdout).toMatch(/noConsoleErrors[\s\S]*unknown/);
  });
});
