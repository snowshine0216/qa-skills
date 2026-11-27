// Subprocess smoke tests of explore.mjs: the main guard fires and the real entry exits with the documented codes.
// No login, no network: `plan` only reads the run folder.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const SCRIPTS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(SCRIPTS_DIR, 'explore.mjs');
const ID1 = '5C158B2449D326B59FDC3EA8953E8888';
const ID2 = 'FBC224EEE743582483CA76902ADC5BFA';

const RESULTS = [
  '# Test Results: BCVE-1',
  '',
  'Run: 2026-11-18T11:32:04+08:00 · Env: https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary (proxy) · Build: web 1 · Project: Tutorial (B7CA92F04B9FAE8D941C3E9B7E0CD754)',
  '',
  '## Test objects',
  '| Object | Plan status | What happened | Verified | In inventory |',
  '| --- | --- | --- | --- | --- |',
  `| \`RPT_A\` (O1) | existing | Opened | yes (${ID1}) | no |`,
  '',
].join('\n');

function run(args) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd: SCRIPTS_DIR, encoding: 'utf8', timeout: NODE_TIMEOUT_MS });
}

function runFolder(text) {
  const runDir = join(mkdtempSync(join(tmpdir(), 'explore-cli-')), 'output', 'qa-test-run', 'BCVE-1', 'runs', '20261118-1132');
  mkdirSync(runDir, { recursive: true });
  if (text) writeFileSync(join(runDir, 'test-results.md'), text);
  return runDir;
}

describe('explore.mjs plan (subprocess smoke)', () => {
  it('plans from a run folder and prints JSON', () => {
    const result = run(['plan', '--from-run', runFolder(RESULTS)]);
    expect(result.status).toBe(0);
    const plan = JSON.parse(result.stdout);
    expect(plan.envId).toBe('tec-l-1183620');
    expect(plan.runs.map(entry => [entry.n, entry.objectId, entry.objectName, entry.minutes]))
      .toEqual([[1, ID1, 'RPT_A', 10], [2, ID1, 'RPT_A', 10]]);
    expect(plan.save).toBe(true);
  });

  it('plans from flags with lowered limits and save off', () => {
    const result = run(['plan', '--env', 'tec-l-1183620', '--report', ID1, '--report', ID2, '--key', 'BCVE-1',
      '--no-save', '--minutes', '5', '--runs', '1']);
    expect(result.status).toBe(0);
    const plan = JSON.parse(result.stdout);
    expect(plan.save).toBe(false);
    expect(plan.runs).toEqual([{ n: 1, objectId: ID1, objectName: null, minutes: 5 }]);
    expect(plan.vars.user).toBe('QA_EXPLORE_TEC_L_1183620_LIBRARY_USER');
  });

  it('exits 2 with the problems when the budget is raised', () => {
    const result = run(['plan', '--env', 'tec-l-1183620', '--report', ID1, '--minutes', '30']);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/minutes 30 is above 10/);
    expect(result.stdout).toBe('');
  });

  it('exits 2 when the run folder has no test-results.md', () => {
    const result = run(['plan', '--from-run', runFolder(null)]);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/test-results\.md/);
  });

  // One spawn per case, so each case fits its own test budget (lib/tests/spawn-timeout-budget.test.mjs).
  it.each([[[]], [['sweep']], [['plan']], [['plan', '--bogus']]])('exits 2 with usage for %j (no subcommand, unknown one, no inputs)', (args) => {
    const result = run(args);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/Usage: node skills\/qa-test-explore\/scripts\/explore\.mjs plan/);
  });

  it('does nothing when imported', async () => {
    await expect(import('../explore.mjs')).resolves.toBeDefined();
  });
});
