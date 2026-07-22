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

async function makeJiraStub(binDir, { returnSubtasks = false } = {}) {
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
