// Subprocess tests of the loop commands (explore.mjs triage | improve | improve-resume | canary-check). They point
// QA_TEST_EXPLORE_PROFILE_DIR at a temp copy, so no test touches the repo's known/ or tuning.json.
import { describe, it, expect, beforeEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const CLI = fileURLToPath(new URL('../explore.mjs', import.meta.url));
const violation = (name, value) => ({ name, violation: { Always: { violation: { False: { time: 1, condition: '() => x', snapshots: [{ index: 1, name: 'w', value, time: 1 }] } } } } });
const target = x => ({ kind: 'x', name: 'Region', ready: true, point: { x, y: 9 }, fingerprint: {}, top: {} });
const line = (index, extra = {}) => JSON.stringify({ index, metadata: { timestamp: index * 1e6, action: 'Wait', snapshots: [{ name: 'featureTargets', value: [target(10)] }], violations: [], ...extra } });

// The explore folder sits where the CLI accepts one: <main root>/output/qa-test-explore/<KEY>/<runId>.
let root; let dir; let profile;
const run = (args, env = {}) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  env: { ...process.env, QA_TEST_EXPLORE_PROFILE_DIR: profile, QA_SKILLS_MAIN_ROOT: root, ...env } });
const json = p => JSON.parse(readFileSync(p, 'utf8'));

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'xpl-loops-'));
  dir = join(root, 'output/qa-test-explore/BCIN-1/20261127-030405');
  mkdirSync(dir, { recursive: true });
  profile = join(root, 'profile');
  mkdirSync(join(profile, 'known'), { recursive: true });
  writeFileSync(join(profile, 'known/any.json'), '[]\n');
  mkdirSync(join(dir, 'run-1'));
  writeFileSync(join(dir, 'run-1/trace.json'), Array.from({ length: 60 }, (_, i) => line(i)).join('\n'));
  writeFileSync(join(dir, 'summary.json'), JSON.stringify({ runId: 'R1', inputs: { envId: 'tec-l-1' }, runs: [{ n: 1, outDir: 'run-1' }],
    classes: [{ id: 'noConsoleErrors:bb', property: 'noConsoleErrors', item: 'boom', run: 1, first: 1, known: null }], replays: [], deferred: [] }));
});

describe('triage (loop A)', () => {
  it('writes triage.json and adds a noise signature to the environment list', () => {
    const r = run(['triage', dir, '--class', 'noConsoleErrors:bb=noise', '--found', 'noConsoleErrors:bb']);
    expect(r.status).toBe(0);
    expect(json(join(dir, 'triage.json')).entries).toEqual([expect.objectContaining({ classId: 'noConsoleErrors:bb', verdict: 'noise', scripted: 'found' })]);
    expect(json(join(profile, 'known/tec-l-1.json')).map(s => s.kind)).toEqual(['noise']);
  });
  it('accepts the explore folder as a path relative to the main root', () => {
    expect(run(['triage', 'output/qa-test-explore/BCIN-1/20261127-030405', '--class', 'noConsoleErrors:bb=noise']).status).toBe(0);
  });
  it('exits 2 on --new and --found for the same class, and writes nothing (review F11)', () => {
    const r = run(['triage', dir, '--class', 'noConsoleErrors:bb=real', '--new', 'noConsoleErrors:bb', '--found', 'noConsoleErrors:bb']);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/both --new and --found: noConsoleErrors:bb/);
    expect(existsSync(join(dir, 'triage.json'))).toBe(false);
  });
  it('exits 2 for a folder that is not <main root>/output/qa-test-explore/<KEY>/<runId> (review F7)', () => {
    const outside = mkdtempSync(join(tmpdir(), 'xpl-outside-'));
    writeFileSync(join(outside, 'summary.json'), readFileSync(join(dir, 'summary.json')));
    for (const command of [['triage', outside, '--class', 'noConsoleErrors:bb=noise'], ['improve', outside], ['improve-resume', outside],
      ['triage', 'output/qa-test-explore/../../x', '--class', 'noConsoleErrors:bb=noise']]) {
      const r = run(command);
      expect(r.status).toBe(2);
      expect(r.stderr).toMatch(/explore folder/);
    }
    expect(existsSync(join(outside, 'triage.json'))).toBe(false);
    expect(existsSync(join(profile, 'tuning.json'))).toBe(false);
  }, 90000);
  it('exits 2 on an unknown verdict and writes nothing', () => {
    expect(run(['triage', dir, '--class', 'noConsoleErrors:bb=maybe']).status).toBe(2);
    expect(existsSync(join(dir, 'triage.json'))).toBe(false);
  }, 90000);
});

describe('improve (loops B and C)', () => {
  it('tunes a rarely clicked control, writes the improver input and prints the spawn manifest', () => {
    const r = run(['improve', dir]);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/SPAWN_MANIFEST: .*improve\/manifest\.json/);
    expect(json(join(profile, 'tuning.json')).weights.xReady).toBe(313);
    expect(json(join(dir, 'improve/input.json')).reach.x).toEqual({ offered: 60, clicked: 0 });
  });
  it('rolls the tuning back', () => {
    run(['improve', dir]);
    expect(run(['improve', dir, '--rollback']).status).toBe(0);
    expect(json(join(profile, 'tuning.json')).weights).toEqual({});
  }, 90000);
  it('improve-resume: exit 1 until the proposals exist, then 0', () => {
    run(['improve', dir]);
    expect(run(['improve-resume', dir]).status).toBe(1);
    writeFileSync(join(dir, 'improve/proposals.md'), '# proposals\n');
    expect(run(['improve-resume', dir]).status).toBe(0);
  }, 90000);
});

describe('canary-check', () => {
  it('passes a trace that broke both planted rules, fails one that did not', () => {
    const both = join(dir, 'both.json');
    writeFileSync(both, line(1, { violations: [violation('INV_GONE_STAYS_GONE', ['Region stayed (x)']), violation('INV_RFR_RESETS_UNDO', ['Undo enabled after removing Region'])] }));
    expect(run(['canary-check', both]).status).toBe(0);
    expect(run(['canary-check', join(dir, 'run-1/trace.json')]).status).toBe(1);
  }, 90000);
});
