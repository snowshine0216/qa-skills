import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { chmod, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const { runPhase1 } = await import('../../lib/planner-artifacts/phase1.mjs');

// Pre-export credentials so the jira-cli wrapper short-circuits its .env lookup
// and the stub on PATH is reached on a machine with no .env of its own.
const originalJiraEnv = {};
beforeAll(() => {
  for (const key of ['JIRA_API_TOKEN', 'JIRA_BASE_URL']) {
    originalJiraEnv[key] = process.env[key];
  }
  process.env.JIRA_API_TOKEN = 'test-token';
  process.env.JIRA_BASE_URL = 'https://jira.test';
});
afterAll(() => {
  for (const [key, value] of Object.entries(originalJiraEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function makeRunDir(root, featureKey) {
  const runDir = join(root, 'output', 'qa-summary', featureKey);
  await mkdir(join(runDir, 'context'), { recursive: true });
  await mkdir(join(runDir, 'drafts'), { recursive: true });
  await mkdir(join(runDir, 'archive'), { recursive: true });
  return runDir;
}

async function makePlannerArtifacts(root, featureKey) {
  const plannerDir = join(root, 'output', 'qa-plan-orchestrator', featureKey);
  await mkdir(plannerDir, { recursive: true });
  await writeFile(join(plannerDir, 'qa_plan_final.md'), '# QA Plan\n- Test case 1\n', 'utf8');
}

async function makeJiraStub(binDir, { returnSubtasks = false, hierarchyChildren = [] } = {}) {
  const jiraPath = join(binDir, 'jira');
  const jsonOutput = JSON.stringify({
    fields: {
      summary: 'Feature summary from Jira',
      fixVersions: [{ name: '11.6.0' }],
      customfield_qa_owner: { displayName: 'QA Owner' },
      subtasks: returnSubtasks ? [{ key: 'FEAT-5265' }, { key: 'FEAT-5266' }] : [],
    },
  });
  const jiraScript = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    'if [[ "${1:-}" == "issue" && "${2:-}" == "list" ]]; then',
    ...hierarchyChildren.map(({ key, type }) => `  printf '%s\\t%s\\n' '${key}' '${type}'`),
    '  exit 0',
    'fi',
    'if [[ "${1:-}" == "issue" && "${2:-}" == "view" && "$*" == *--raw* ]]; then',
    `  echo '${jsonOutput}'`,
    '  exit 0',
    'fi',
    "echo '**1. Description**'",
    'echo "Feature description text."',
    "echo '**2. Use Cases**'",
  ].join('\n');
  await writeFile(jiraPath, jiraScript, 'utf8');
  await chmod(jiraPath, 0o755);
}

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

describe('phase1 — feature context spawn (pre-spawn)', () => {
  it('emits SPAWN_MANIFEST line and sets phase1_step to feature_context_spawned', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase1-fc-spawn-'));
    const featureKey = 'FEAT-6001';
    const runDir = await makeRunDir(root, featureKey);
    const binDir = join(root, 'bin');
    await mkdir(binDir, { recursive: true });
    await makePlannerArtifacts(root, featureKey);
    await makeJiraStub(binDir, { returnSubtasks: true });
    const originalPath = process.env.PATH || '';
    process.env.PATH = `${binDir}:${originalPath}`;
    const cap = captureConsole();
    try {
      await writeFile(
        join(runDir, 'task.json'),
        JSON.stringify({ planner_run_root: 'output/qa-plan-orchestrator', phase1_step: 'planner_resolved' }, null, 2),
        'utf8'
      );
      await writeFile(join(runDir, 'run.json'), JSON.stringify({}), 'utf8');

      const code = await runPhase1(featureKey, runDir);
      expect(code).toBe(0);

      const spawnLine = cap.logs.find((l) => l.includes('SPAWN_MANIFEST'));
      expect(spawnLine).toBeTruthy();
      expect(spawnLine).toContain('phase1_feature_context_manifest.json');

      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.phase1_step).toBe('feature_context_spawned');
    } finally {
      process.env.PATH = originalPath;
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('writes jira_feature_meta.json with summary when jira returns minimal fields', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase1-meta-'));
    const featureKey = 'FEAT-6002';
    const runDir = await makeRunDir(root, featureKey);
    const binDir = join(root, 'bin');
    await mkdir(binDir, { recursive: true });
    await makePlannerArtifacts(root, featureKey);
    // Stub jira returning minimal valid JSON with only summary
    const jiraPath = join(binDir, 'jira');
    await writeFile(jiraPath, [
      '#!/usr/bin/env bash',
      'if [[ "$*" == *--raw* ]]; then',
      "  echo '{\"fields\":{\"summary\":\"Minimal summary\",\"fixVersions\":[],\"subtasks\":[]}}'",
      '  exit 0',
      'fi',
      "echo '**1. Description**'",
      'echo "Some text."',
    ].join('\n'), 'utf8');
    await chmod(jiraPath, 0o755);
    const originalPath = process.env.PATH || '';
    process.env.PATH = `${binDir}:${originalPath}`;
    const cap = captureConsole();
    try {
      await writeFile(
        join(runDir, 'task.json'),
        JSON.stringify({ planner_run_root: 'output/qa-plan-orchestrator' }),
        'utf8'
      );
      await writeFile(join(runDir, 'run.json'), JSON.stringify({}), 'utf8');

      const code = await runPhase1(featureKey, runDir);
      expect(code).toBe(0);

      const meta = JSON.parse(await readFile(join(runDir, 'context', 'jira_feature_meta.json'), 'utf8'));
      expect(meta.summary).toBe('Minimal summary');
      expect(meta.release).toBeNull();
      expect(Array.isArray(meta.subtasks)).toBe(true);
    } finally {
      process.env.PATH = originalPath;
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('adds hierarchy children to the feature-context manifest when native subtasks are empty', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase1-hierarchy-'));
    const featureKey = 'BCVE-9001';
    const runDir = await makeRunDir(root, featureKey);
    const binDir = join(root, 'bin');
    await mkdir(binDir, { recursive: true });
    await makePlannerArtifacts(root, featureKey);
    await makeJiraStub(binDir, {
      hierarchyChildren: [
        { key: 'BCVE-9637', type: 'Story' },
        { key: 'BCVE-9145', type: 'Task' },
      ],
    });
    const originalPath = process.env.PATH || '';
    process.env.PATH = `${binDir}:${originalPath}`;
    const cap = captureConsole();
    try {
      await writeFile(
        join(runDir, 'task.json'),
        JSON.stringify({ planner_run_root: 'output/qa-plan-orchestrator' }),
        'utf8'
      );
      await writeFile(join(runDir, 'run.json'), JSON.stringify({}), 'utf8');

      expect(await runPhase1(featureKey, runDir)).toBe(0);

      const manifest = JSON.parse(await readFile(join(runDir, 'phase1_feature_context_manifest.json'), 'utf8'));
      expect(manifest.requests[0].dispatch.args.task).toContain('BCVE-9637');
      const meta = JSON.parse(await readFile(join(runDir, 'context', 'jira_feature_meta.json'), 'utf8'));
      expect(meta.subtasks).toEqual(['BCVE-9637', 'BCVE-9145']);
    } finally {
      process.env.PATH = originalPath;
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('phase1 --post — feature context validation', () => {
  it('merges feature_design.json into background_solution_seed.json and updates run.json', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase1-post-'));
    const featureKey = 'FEAT-6010';
    const runDir = await makeRunDir(root, featureKey);
    const binDir = join(root, 'bin');
    await mkdir(binDir, { recursive: true });
    await makePlannerArtifacts(root, featureKey);
    await makeJiraStub(binDir);
    const originalPath = process.env.PATH || '';
    process.env.PATH = `${binDir}:${originalPath}`;
    const cap = captureConsole();
    try {
      await writeFile(
        join(runDir, 'task.json'),
        JSON.stringify({
          planner_run_root: 'output/qa-plan-orchestrator',
          phase1_step: 'feature_context_spawned',
        }),
        'utf8'
      );
      await writeFile(join(runDir, 'run.json'), JSON.stringify({ subtask_timestamps: {} }), 'utf8');
      // Pre-populate background seed (would be written by main phase1 step)
      await writeFile(
        join(runDir, 'context', 'background_solution_seed.json'),
        JSON.stringify({ backgroundText: '', problemText: '', solutionText: '', outOfScopeText: '', outOfScopeLines: [] }),
        'utf8'
      );
      // Simulate feature context subagent outputs
      await writeFile(
        join(runDir, 'context', 'feature_design.json'),
        JSON.stringify({
          backgroundText: 'BG from Confluence.',
          problemText: 'Problem from design doc.',
          solutionText: 'Solution from design doc.',
          outOfScopeText: 'Out of scope item.',
          source: 'confluence',
        }),
        'utf8'
      );
      await writeFile(
        join(runDir, 'context', 'feature_prs.json'),
        JSON.stringify([
          { url: 'https://github.com/org/repo/pull/42', linkedIssueKey: 'FEAT-5265', sourceKind: 'feature_change' },
        ]),
        'utf8'
      );

      const code = await runPhase1(featureKey, runDir, '--post');
      expect(code).toBe(0);

      const seed = JSON.parse(await readFile(join(runDir, 'context', 'background_solution_seed.json'), 'utf8'));
      expect(seed.backgroundText).toBe('BG from Confluence.');

      const run = JSON.parse(await readFile(join(runDir, 'run.json'), 'utf8'));
      expect(run.feature_context_collected_at).toBeTruthy();
      expect(run.subtask_timestamps?.feature_context).toBeTruthy();

      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.phase1_step).toBe('feature_context_done');
      expect(task.feature_prs_count).toBe(1);
    } finally {
      process.env.PATH = originalPath;
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('returns 2 with BLOCKED when feature_design.json and feature_prs.json are both missing', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase1-post-missing-'));
    const featureKey = 'FEAT-6011';
    const runDir = await makeRunDir(root, featureKey);
    const cap = captureConsole();
    try {
      await writeFile(
        join(runDir, 'task.json'),
        JSON.stringify({ phase1_step: 'feature_context_spawned' }),
        'utf8'
      );
      await writeFile(join(runDir, 'run.json'), JSON.stringify({}), 'utf8');

      const code = await runPhase1(featureKey, runDir, '--post');
      expect(code).toBe(2);
      expect(cap.errors.join('\n')).toMatch(/BLOCKED/);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('phase1 main-mode re-entry after completion — data-loss regression (BCIN-8337)', () => {
  it('does not reset background_solution_seed.json when main mode re-runs after feature_context_done', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase1-reentry-'));
    const featureKey = 'FEAT-7001';
    const runDir = await makeRunDir(root, featureKey);
    const binDir = join(root, 'bin');
    await mkdir(binDir, { recursive: true });
    await makePlannerArtifacts(root, featureKey);
    await makeJiraStub(binDir);
    const originalPath = process.env.PATH || '';
    process.env.PATH = `${binDir}:${originalPath}`;
    const cap = captureConsole();
    try {
      await writeFile(
        join(runDir, 'task.json'),
        JSON.stringify({ planner_run_root: 'output/qa-plan-orchestrator' }),
        'utf8'
      );
      await writeFile(join(runDir, 'run.json'), JSON.stringify({}), 'utf8');

      // Run phase 1 to completion: main mode spawns the feature-context manifest...
      let code = await runPhase1(featureKey, runDir);
      expect(code).toBe(0);

      // ...the subagent produces a populated design doc...
      await writeFile(
        join(runDir, 'context', 'feature_design.json'),
        JSON.stringify({
          backgroundText: 'BG from Confluence design doc.',
          problemText: 'Problem from design doc.',
          solutionText: 'Solution from design doc.',
          outOfScopeText: '',
          source: 'confluence',
          pageId: '6441893983',
        }),
        'utf8'
      );

      // ...and --post merges it into the seed.
      code = await runPhase1(featureKey, runDir, '--post');
      expect(code).toBe(0);

      const mergedSeed = JSON.parse(
        await readFile(join(runDir, 'context', 'background_solution_seed.json'), 'utf8')
      );
      expect(mergedSeed.backgroundText).toBe('BG from Confluence design doc.');

      const doneTask = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(doneTask.phase1_step).toBe('feature_context_done');

      // Accidental re-entry into phase 1 main mode (e.g. orchestrate.sh re-invoked
      // instead of driving phase1.sh --post directly) must not destroy the merged seed.
      code = await runPhase1(featureKey, runDir);
      expect(code).toBe(0);

      const seedAfterReentry = JSON.parse(
        await readFile(join(runDir, 'context', 'background_solution_seed.json'), 'utf8')
      );
      expect(seedAfterReentry.backgroundText).toBe('BG from Confluence design doc.');

      const taskAfterReentry = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(taskAfterReentry.phase1_step).toBe('feature_context_done');

      // Idempotent no-op: the re-entry call must not emit a second spawn manifest.
      // Only the original (pre-completion) main-mode run should have logged one.
      const spawnCount = cap.logs.filter((l) => l.includes('SPAWN_MANIFEST') && l.includes('feature_context')).length;
      expect(spawnCount).toBe(1);
    } finally {
      process.env.PATH = originalPath;
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('preserves an already-merged seed on re-entry even mid-flight, before phase1_step reaches feature_context_done', async () => {
    // Covers the narrower window the phase1_step guard alone doesn't close: --post
    // writes background_solution_seed.json (line ~195) before it writes task.json's
    // phase1_step: 'feature_context_done' (line ~228). A crash/retry in between —
    // or any other re-entry while phase1_step is still 'feature_context_spawned' —
    // must not blow away seed content that's already non-empty on disk.
    const root = await mkdtemp(join(tmpdir(), 'phase1-midflight-'));
    const featureKey = 'FEAT-7002';
    const runDir = await makeRunDir(root, featureKey);
    const binDir = join(root, 'bin');
    await mkdir(binDir, { recursive: true });
    await makePlannerArtifacts(root, featureKey);
    await makeJiraStub(binDir);
    const originalPath = process.env.PATH || '';
    process.env.PATH = `${binDir}:${originalPath}`;
    const cap = captureConsole();
    try {
      await writeFile(
        join(runDir, 'task.json'),
        // Still 'feature_context_spawned' — simulates --post having written the
        // seed but crashing before it could advance phase1_step.
        JSON.stringify({ planner_run_root: 'output/qa-plan-orchestrator', phase1_step: 'feature_context_spawned' }),
        'utf8'
      );
      await writeFile(join(runDir, 'run.json'), JSON.stringify({}), 'utf8');
      await writeFile(
        join(runDir, 'context', 'background_solution_seed.json'),
        JSON.stringify({
          backgroundText: 'BG from Confluence design doc.',
          problemText: 'Problem from design doc.',
          solutionText: 'Solution from design doc.',
          outOfScopeText: '',
          outOfScopeLines: [],
        }),
        'utf8'
      );

      const code = await runPhase1(featureKey, runDir);
      expect(code).toBe(0);

      const seedAfterReentry = JSON.parse(
        await readFile(join(runDir, 'context', 'background_solution_seed.json'), 'utf8')
      );
      expect(seedAfterReentry.backgroundText).toBe('BG from Confluence design doc.');
    } finally {
      process.env.PATH = originalPath;
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});
