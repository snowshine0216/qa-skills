import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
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
    restore() {
      console.log = origLog;
      console.error = origError;
    },
    logs,
    errors,
  };
}

// A repo-root-shaped temp tree so resolveQaSummaryRepoRoot climbs to `root`
// and skills/defects-analysis/scripts/orchestrate.sh resolves as present.
async function makeRepo(root, featureKey) {
  const runDir = join(root, 'output', 'qa-summary', featureKey);
  await mkdir(join(runDir, 'context'), { recursive: true });
  await mkdir(join(runDir, 'drafts'), { recursive: true });
  await mkdir(join(runDir, 'archive'), { recursive: true });
  // resolveQaSummaryRepoRoot derives repo root from the output/qa-summary path marker,
  // so `root` is already treated as repo root — no .git marker needed.
  // stub defects-analysis orchestrator so the existence check passes
  const orchDir = join(root, 'skills', 'defects-analysis', 'scripts');
  await mkdir(orchDir, { recursive: true });
  await writeFile(join(orchDir, 'orchestrate.sh'), '#!/usr/bin/env bash\nexit 0\n', 'utf8');
  await writeFile(join(runDir, 'run.json'), JSON.stringify({}), 'utf8');
  return runDir;
}

async function writeTask(runDir, data) {
  await writeFile(join(runDir, 'task.json'), JSON.stringify(data, null, 2), 'utf8');
}

describe('phase2 — artifact existence gate after auto-invoking defects-analysis', () => {
  it('BLOCKS (exit 2) and does NOT emit defect-summary spawn when defects-analysis produced no artifacts', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase2-gate-empty-'));
    const featureKey = 'FEAT-500';
    const runDir = await makeRepo(root, featureKey);
    // point defects_run_root at the repo default so no pre-existing artifacts exist
    await writeTask(runDir, { defects_run_root: join(root, 'output', 'defects-analysis') });

    const cap = captureConsole();
    try {
      // runDefectsAnalysis is injected and returns success WITHOUT writing any artifact,
      // exactly mirroring the SPAWN_BRIDGE=orchestrator early-exit-at-first-manifest behavior.
      const deps = { runDefectsAnalysis: () => ({ status: 0 }) };
      const code = await runPhase2(featureKey, runDir, 'main', deps);
      expect(code).toBe(2);
      expect(cap.errors.join('\n')).toMatch(/BLOCKED/);
      expect(cap.errors.join('\n')).toMatch(/cannot be auto-run to completion/);
      // must NOT have advanced into the defect-summary spawn step
      expect(existsSync(join(runDir, 'phase2_defect_summary_manifest.json'))).toBe(false);
      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.phase2_step).not.toBe('defect_summary_spawned');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('PROCEEDS to emit defect-summary spawn when defects-analysis produced consumable artifacts', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase2-gate-ok-'));
    const featureKey = 'FEAT-501';
    const runDir = await makeRepo(root, featureKey);
    const defectsRunRoot = join(root, 'output', 'defects-analysis');
    await writeTask(runDir, { defects_run_root: defectsRunRoot });

    const cap = captureConsole();
    try {
      // injected runner materializes the primary artifact the downstream subagent reads
      const deps = {
        runDefectsAnalysis: () => {
          const ctx = join(defectsRunRoot, featureKey, 'context');
          mkdir(ctx, { recursive: true });
          return { status: 0, __afterWrite: ctx };
        },
      };
      // materialize synchronously before running (deps runner writes context/jira_raw.json)
      const ctx = join(defectsRunRoot, featureKey, 'context');
      await mkdir(ctx, { recursive: true });
      await writeFile(
        join(ctx, 'jira_raw.json'),
        JSON.stringify({ issues: [{ key: 'FEAT-999' }] }),
        'utf8'
      );

      const code = await runPhase2(featureKey, runDir, 'main', deps);
      expect(code).toBe(0);
      expect(cap.logs.join('\n')).toMatch(/SPAWN_MANIFEST:/);
      expect(existsSync(join(runDir, 'phase2_defect_summary_manifest.json'))).toBe(true);
      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.phase2_step).toBe('defect_summary_spawned');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});
