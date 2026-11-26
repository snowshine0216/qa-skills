// replay-window.mjs (docs/plans/2026-11-25-formal-integration/pbt): the CLI's dry run, which plans with no browser
// and no credentials.
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../../../../..');
const CLI = join(ROOT, 'docs/plans/2026-11-25-formal-integration/pbt/replay-window.mjs');
const st = (index, action, snapshots = [], violations = []) => ({
  index, metadata: { timestamp: (1000 + index * 100) * 1000, action, state: { url: 'https://h/edit' }, snapshots, violations },
});
const tracker = (gone, watch) => ({ name: 'tracker', value: { gone, undoArmed: [], stats: {}, watch } });
const trace = [
  st(0, null, [{ name: 'featureTargets', value: [{ kind: 'x', name: 'Year', point: { x: 10, y: 20 }, ready: true }] }, tracker([], [])]),
  st(1, { Click: { fingerprint: { tag: 'span' }, point: { x: 10, y: 20 } } }, [tracker([], ['Year 0s ro'])]),
  st(2, 'Wait', [tracker(['Year stayed (x)'], ['Year 10s ro'])], [{ name: 'INV_GONE_STAYS_GONE' }]),
];
const run = args => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', timeout: 20000 });

describe('replay-window.mjs --dry-run', () => {
  it('writes plan.json with the window, steps and oracle, and starts no browser', () => {
    const dir = mkdtempSync(join(tmpdir(), 'replay-cli-'));
    const file = join(dir, 'trace.json');
    writeFileSync(file, trace.map(s => JSON.stringify(s)).join('\n'));
    const out = join(dir, 'out');
    const r = run([file, 'INV_GONE_STAYS_GONE', '--start', 'https://h/app/P/R/K53--K46/edit', '--out', out, '--dry-run']);
    expect(r.status).toBe(0);
    const plan = JSON.parse(readFileSync(join(out, 'plan.json'), 'utf8'));
    expect(plan).toMatchObject({ property: 'INV_GONE_STAYS_GONE', onset: 2, anchor: 1, oracle: { kind: 'goneStaysGone' } });
    expect(plan.steps.map(s => s.type)).toEqual(['chipX']);
    expect(plan.allowUrl).toBe('https://h/app/P/R');
  });

  it('--from-load plans the window from the first state after the last page load and records the window mode', () => {
    const dir = mkdtempSync(join(tmpdir(), 'replay-cli-'));
    const file = join(dir, 'trace.json');
    const loaded = [trace[0], st(1, 'Reload', [trace[0].metadata.snapshots[0], tracker([], [])]), { ...trace[1], index: 2 }, { ...trace[2], index: 3 }];
    writeFileSync(file, loaded.map(s => JSON.stringify(s)).join('\n'));
    const out = join(dir, 'out');
    const r = run([file, 'INV_GONE_STAYS_GONE', '--start', 'https://h/app/P/R/K53--K46/edit', '--out', out, '--from-load', '--dry-run']);
    expect(r.status).toBe(0);
    const plan = JSON.parse(readFileSync(join(out, 'plan.json'), 'utf8'));
    expect(plan).toMatchObject({ windowMode: 'from-load', load: 1, from: 2, anchor: 2 });
    expect(r.stdout).toMatch(/from-load/);
  });

  it('exits 2 and names the property when its anchor rule finds nothing ("no anchor")', () => {
    const dir = mkdtempSync(join(tmpdir(), 'replay-cli-'));
    const file = join(dir, 'trace.json');
    writeFileSync(file, [st(0, null), st(1, 'Wait', [tracker(['Year stayed (x)'], ['Year 10s ro'])], [{ name: 'INV_GONE_STAYS_GONE' }])].map(s => JSON.stringify(s)).join('\n'));
    const r = run([file, 'INV_GONE_STAYS_GONE', '--start', 'https://h/x/edit', '--out', join(dir, 'o'), '--dry-run']);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/no anchor: INV_GONE_STAYS_GONE/);
  });

  it('exits 2 with usage when an argument is missing, and on a property the run never broke', () => {
    expect(run([]).status).toBe(2);
    const dir = mkdtempSync(join(tmpdir(), 'replay-cli-'));
    const file = join(dir, 'trace.json');
    writeFileSync(file, trace.map(s => JSON.stringify(s)).join('\n'));
    const r = run([file, 'INV_RFR_RESETS_UNDO', '--start', 'https://h/x/edit', '--out', join(dir, 'o'), '--dry-run']);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/never violated/);
  }, 50000);
});
