// replay-window.mjs --reduce (docs/plans/2026-11-25-formal-integration/pbt): the dry run plans the reduction (window
// 16 by default, pre-pass, units, budget) with no browser and no credentials, and refuses a hand-built trace.
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../../../../..');
const CLI = join(ROOT, 'docs/plans/2026-11-25-formal-integration/pbt/replay-window.mjs');
const RESOURCES = { dom_nodes: 1000 };
const st = (index, action, snapshots = [], violations = [], resources = RESOURCES) => ({
  index, metadata: { timestamp: (1000 + index * 100) * 1000, action, state: { url: 'https://h/edit', ...(resources ? { resources } : {}) }, snapshots, violations },
});
const tracker = (gone, watch) => ({ name: 'tracker', value: { gone, undoArmed: [], stats: {}, watch } });
const ready = { name: 'featureTargets', value: [{ kind: 'x', name: 'Year', point: { x: 10, y: 20 }, ready: true }] };
const ok = { Click: { fingerprint: { tag: 'button', text_content: 'OK' }, point: { x: 500, y: 400 } } };
const traceOf = resources => [
  st(0, null, [tracker([], [])], [], resources),
  st(1, ok, [tracker([], [])], [], resources),
  st(2, 'Wait', [ready, tracker([], [])], [], resources),
  st(3, { Click: { fingerprint: { tag: 'span' }, point: { x: 10, y: 20 } } }, [tracker([], ['Year 0s ro'])], [], resources),
  st(4, 'Wait', [tracker(['Year stayed (x)'], ['Year 10s ro'])], [{ name: 'INV_GONE_STAYS_GONE' }], resources),
];
const run = args => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', timeout: 20000 });
function write(trace) {
  const dir = mkdtempSync(join(tmpdir(), 'replay-reduce-cli-'));
  const file = join(dir, 'trace.json');
  writeFileSync(file, trace.map(s => JSON.stringify(s)).join('\n'));
  return { dir, file };
}

describe('replay-window.mjs --reduce --dry-run', () => {
  it('plans the reduction: window 16 by default, the pre-pass, the units and the budget', () => {
    const { dir, file } = write(traceOf(RESOURCES));
    const out = join(dir, 'out');
    const r = run([file, 'INV_GONE_STAYS_GONE', '--start', 'https://h/app/P/R/K53--K46/edit', '--out', out, '--reduce', '--reduce-budget', '5', '--dry-run']);
    expect(r.status).toBe(0);
    const plan = JSON.parse(readFileSync(join(out, 'plan.json'), 'utf8'));
    expect(plan.window).toBe(16);
    expect(plan.steps.map(s => s.type)).toEqual(['click', 'pause', 'chipX']);
    expect(plan.reduce).toMatchObject({ budget: 5, prePass: { kept: [0, 2], dropped: [{ position: 1, reason: 'wait' }] }, units: [[0], [2]] });
    expect(r.stdout).toMatch(/pre-pass drops 1 of 3 steps/);
  });

  it('refuses a hand-built trace (no browser resources in the window): reductions start from a recorded run', () => {
    const { dir, file } = write(traceOf(null));
    const r = run([file, 'INV_GONE_STAYS_GONE', '--start', 'https://h/x/edit', '--out', join(dir, 'o'), '--reduce', '--dry-run']);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/not a recorded run/);
  }, 50000);
});
