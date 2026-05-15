import { describe, it, expect } from 'vitest';
import { chmod, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const { runPhase1 } = await import('../lib/phase1.mjs');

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
  await writeFile(
    join(plannerDir, 'qa_plan_final.md'),
    [
      '# QA Plan',
      '',
      '- Test case: verify happy path',
      '- Test case: verify error handling',
    ].join('\n'),
    'utf8'
  );
}

async function makeJiraStub(binDir) {
  const jiraPath = join(binDir, 'jira');
  const jiraScript = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    'if [[ "${1:-}" == "issue" && "${2:-}" == "view" && "${4:-}" == "--output" && "${5:-}" == "json" ]]; then',
    "  cat <<'JSON'",
    '{"fields":{"summary":"Feature summary from Jira","fixVersions":[{"name":"11.6.0400.0100"}],"customfield_qa_owner":{"displayName":"QA Owner Name"}}}',
    'JSON',
    '  exit 0',
    'fi',
    "cat <<'TEXT'",
    '**1. Description**',
    'This release improves first-time setup reliability.',
    '(Write clear acceptance criteria and add links.)',
    'It also adds smarter retries for flaky integrations.',
    '**2. Use Cases**',
    '- Case 1',
    'TEXT',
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

async function makePlannerArtifactsWithHeader(root, featureKey, headline) {
  const plannerDir = join(root, 'output', 'qa-plan-orchestrator', featureKey);
  await mkdir(plannerDir, { recursive: true });
  await writeFile(
    join(plannerDir, 'qa_plan_final.md'),
    [
      `# Feature QA Plan — ${featureKey}: ${headline}`,
      `**Feature:** ${headline}`,
      '',
      '---',
      '',
      '- Some scenario',
    ].join('\n'),
    'utf8'
  );
}

async function makeJiraStubReturningNullSummary(binDir) {
  const jiraPath = join(binDir, 'jira');
  const jiraScript = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    'if [[ "${1:-}" == "issue" && "${2:-}" == "view" && "${4:-}" == "--output" && "${5:-}" == "json" ]]; then',
    "  echo '{\"fields\":{\"summary\":null,\"fixVersions\":[]}}'\n  exit 0",
    'fi',
    "echo ''",
  ].join('\n');
  await writeFile(jiraPath, jiraScript, 'utf8');
  await chmod(jiraPath, 0o755);
}

describe('phase1', () => {
  it('falls back to Jira description text when planner seed has no background/solution sections', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-phase1-'));
    const featureKey = 'FEAT-5001';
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
        JSON.stringify({ planner_run_root: 'output/qa-plan-orchestrator' }, null, 2),
        'utf8'
      );
      await writeFile(join(runDir, 'run.json'), JSON.stringify({}, null, 2), 'utf8');

      const code = await runPhase1(featureKey, runDir);
      expect(code).toBe(0);

      const seedJson = JSON.parse(
        await readFile(join(runDir, 'context', 'background_solution_seed.json'), 'utf8')
      );
      expect(seedJson.backgroundText).toBe(
        'This release improves first-time setup reliability. It also adds smarter retries for flaky integrations.'
      );
      expect(seedJson.problemText).toBe(seedJson.backgroundText);
      expect(seedJson.solutionText).toBe('');
      expect(seedJson.backgroundText).not.toContain('acceptance criteria');

      const seedMarkdown = await readFile(
        join(runDir, 'context', 'background_solution_seed.md'),
        'utf8'
      );
      expect(seedMarkdown).toContain('## Background');
      expect(seedMarkdown).toContain('This release improves first-time setup reliability.');

      // After main phase-1 run, SPAWN_MANIFEST should be emitted for feature context subagent
      const spawnLine = cap.logs.find((l) => l.includes('SPAWN_MANIFEST'));
      expect(spawnLine).toBeTruthy();
      expect(spawnLine).toContain('phase1_feature_context_manifest.json');

      const { existsSync } = await import('node:fs');
      expect(existsSync(join(runDir, 'phase1_feature_context_manifest.json'))).toBe(true);

      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.phase1_step).toBe('feature_context_spawned');
    } finally {
      process.env.PATH = originalPath;
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('falls back to QA plan H1 when Jira returns null summary, caches into jira_feature_meta.json', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-phase1-h1-'));
    const featureKey = 'BCIN-7624';
    const headline = 'Browse Attributes and Elements inside a User Hierarchy';
    const runDir = await makeRunDir(root, featureKey);
    const binDir = join(root, 'bin');
    await mkdir(binDir, { recursive: true });
    await makePlannerArtifactsWithHeader(root, featureKey, headline);
    await makeJiraStubReturningNullSummary(binDir);

    const originalPath = process.env.PATH || '';
    process.env.PATH = `${binDir}:${originalPath}`;
    const cap = captureConsole();
    try {
      await writeFile(
        join(runDir, 'task.json'),
        JSON.stringify({ planner_run_root: 'output/qa-plan-orchestrator' }, null, 2),
        'utf8'
      );
      await writeFile(join(runDir, 'run.json'), JSON.stringify({}, null, 2), 'utf8');

      const code = await runPhase1(featureKey, runDir);
      expect(code).toBe(0);

      const meta = JSON.parse(
        await readFile(join(runDir, 'context', 'jira_feature_meta.json'), 'utf8')
      );
      expect(meta.summary).toBe(headline);
    } finally {
      process.env.PATH = originalPath;
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('falls back to Feature Summary table row when H1 lacks a colon summary and Jira returns null', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-phase1-table-'));
    const featureKey = 'FEAT-77';
    const headline = 'Smarter Retries for Flaky Integrations';
    const runDir = await makeRunDir(root, featureKey);
    const binDir = join(root, 'bin');
    await mkdir(binDir, { recursive: true });

    // qa-plan-orchestrator header format: # Feature QA Plan — KEY (no colon/summary on H1)
    const plannerDir = join(root, 'output', 'qa-plan-orchestrator', featureKey);
    await mkdir(plannerDir, { recursive: true });
    await writeFile(
      join(plannerDir, 'qa_plan_final.md'),
      [
        `# Feature QA Plan — ${featureKey}`,
        '',
        '| Field | Value |',
        '| --- | --- |',
        `| Feature ID | ${featureKey} |`,
        `| Feature Summary | ${headline} |`,
        '| Target Release | 26.06 |',
        '',
        '## Scenarios',
        '- scenario',
      ].join('\n'),
      'utf8'
    );
    await makeJiraStubReturningNullSummary(binDir);

    const originalPath = process.env.PATH || '';
    process.env.PATH = `${binDir}:${originalPath}`;
    const cap = captureConsole();
    try {
      await writeFile(
        join(runDir, 'task.json'),
        JSON.stringify({ planner_run_root: 'output/qa-plan-orchestrator' }, null, 2),
        'utf8'
      );
      await writeFile(join(runDir, 'run.json'), JSON.stringify({}, null, 2), 'utf8');

      const code = await runPhase1(featureKey, runDir);
      expect(code).toBe(0);

      const meta = JSON.parse(
        await readFile(join(runDir, 'context', 'jira_feature_meta.json'), 'utf8')
      );
      expect(meta.summary).toBe(headline);
    } finally {
      process.env.PATH = originalPath;
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});
