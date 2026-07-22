import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const { runPhase2 } = await import('../../lib/defects/phase2.mjs');

function captureConsole() {
  const logs = [];
  const errors = [];
  const origLog = console.log;
  const origError = console.error;
  console.log = (...args) => logs.push(args.join(' '));
  console.error = (...args) => errors.push(args.join(' '));
  return {
    restore() { console.log = origLog; console.error = origError; },
    logs,
    errors,
  };
}

async function makeRunDir(root, featureKey) {
  const runDir = join(root, 'output', 'qa-summary', featureKey);
  await mkdir(join(runDir, 'context'), { recursive: true });
  await mkdir(join(runDir, 'drafts'), { recursive: true });
  await mkdir(join(runDir, 'archive'), { recursive: true });
  return runDir;
}

describe('phase2 --post — feature key filter', () => {
  it('strips the feature key from defect_summary.json and recomputes counts', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase2-filter-'));
    const featureKey = 'BCIN-7624';
    const runDir = await makeRunDir(root, featureKey);

    // Simulate the LLM having included the feature key (the bug we are guarding against)
    await writeFile(
      join(runDir, 'context', 'defect_summary.json'),
      JSON.stringify({
        totalDefects: 3,
        openDefects: 3,
        resolvedDefects: 0,
        noDefectsFound: false,
        defects: [
          { key: featureKey, summary: 'Feature', priority: 'P0', status: 'In Progress' },
          { key: 'BCIN-8235', summary: 'Real 1', priority: 'P1', status: 'To Do' },
          { key: 'BCIN-8241', summary: 'Real 2', priority: 'P3', status: 'To Do' },
        ],
        prs: [],
      }, null, 2),
      'utf8'
    );
    await writeFile(
      join(runDir, 'task.json'),
      JSON.stringify({
        phase2_step: 'defect_summary_spawned',
        defects_run_root: '/tmp/does-not-matter',
      }),
      'utf8'
    );
    await writeFile(join(runDir, 'run.json'), JSON.stringify({}), 'utf8');

    const cap = captureConsole();
    try {
      const code = await runPhase2(featureKey, runDir, '--post');
      expect(code).toBe(0);
      const filtered = JSON.parse(
        await readFile(join(runDir, 'context', 'defect_summary.json'), 'utf8')
      );
      expect(filtered.totalDefects).toBe(2);
      expect(filtered.openDefects).toBe(2);
      expect(filtered.defects.map((d) => d.key)).toEqual(['BCIN-8235', 'BCIN-8241']);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('promotes defect_summary.json → no_defects.json when only the feature key remains', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase2-filter-'));
    const featureKey = 'FEAT-1';
    const runDir = await makeRunDir(root, featureKey);

    await writeFile(
      join(runDir, 'context', 'defect_summary.json'),
      JSON.stringify({
        totalDefects: 1,
        openDefects: 1,
        resolvedDefects: 0,
        noDefectsFound: false,
        defects: [
          { key: featureKey, summary: 'Feature', priority: 'P0', status: 'In Progress' },
        ],
        prs: [],
      }, null, 2),
      'utf8'
    );
    await writeFile(
      join(runDir, 'task.json'),
      JSON.stringify({
        phase2_step: 'defect_summary_spawned',
        defects_run_root: '/tmp/does-not-matter',
      }),
      'utf8'
    );
    await writeFile(join(runDir, 'run.json'), JSON.stringify({}), 'utf8');

    const cap = captureConsole();
    try {
      const code = await runPhase2(featureKey, runDir, '--post');
      expect(code).toBe(0);

      const { existsSync } = await import('node:fs');
      expect(existsSync(join(runDir, 'context', 'no_defects.json'))).toBe(true);
      expect(existsSync(join(runDir, 'context', 'defect_summary.json'))).toBe(false);

      const noDefects = JSON.parse(
        await readFile(join(runDir, 'context', 'no_defects.json'), 'utf8')
      );
      expect(noDefects.noDefectsFound).toBe(true);
      expect(noDefects.openDefects).toBe(0);
      expect(noDefects.resolvedDefects).toBe(0);
      expect(noDefects.defects).toEqual([]);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('returns BLOCKED (exit 2) when defect_summary.json is invalid JSON', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase2-filter-'));
    const featureKey = 'FEAT-1';
    const runDir = await makeRunDir(root, featureKey);

    await writeFile(
      join(runDir, 'context', 'defect_summary.json'),
      'this is not valid json {{{',
      'utf8'
    );
    await writeFile(
      join(runDir, 'task.json'),
      JSON.stringify({ phase2_step: 'defect_summary_spawned', defects_run_root: '/tmp/x' }),
      'utf8'
    );
    await writeFile(join(runDir, 'run.json'), JSON.stringify({}), 'utf8');

    const cap = captureConsole();
    try {
      const code = await runPhase2(featureKey, runDir, '--post');
      expect(code).toBe(2);
      expect(cap.errors.some((e) => e.includes('valid JSON'))).toBe(true);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});
