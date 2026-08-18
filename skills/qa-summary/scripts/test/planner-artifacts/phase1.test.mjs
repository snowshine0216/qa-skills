import { describe, it, expect } from 'vitest';
import { chmod, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const { runPhase1 } = await import('../../lib/planner-artifacts/phase1.mjs');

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
    // Mirrors the installed jira-cli: `--raw` prints the raw API response;
    // `--output` does not exist and exits non-zero.
    'if [[ "$*" == *--output* ]]; then',
    '  echo "Error: unknown flag: --output" >&2',
    '  exit 1',
    'fi',
    'if [[ "${1:-}" == "issue" && "${2:-}" == "view" && "$*" == *--raw* ]]; then',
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

/**
 * Put the stub `jira` on PATH and pre-export credentials so the jira-cli
 * wrapper short-circuits its .env lookup. Without this the tests would read the
 * developer's real .env and fail on any machine that has none.
 */
function useJiraStubEnv(binDir) {
  const original = {
    PATH: process.env.PATH,
    JIRA_API_TOKEN: process.env.JIRA_API_TOKEN,
    JIRA_BASE_URL: process.env.JIRA_BASE_URL,
  };
  process.env.PATH = `${binDir}:${original.PATH || ''}`;
  process.env.JIRA_API_TOKEN = 'test-token';
  process.env.JIRA_BASE_URL = 'https://jira.test';
  return function restore() {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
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
    'if [[ "$*" == *--output* ]]; then',
    '  echo "Error: unknown flag: --output" >&2',
    '  exit 1',
    'fi',
    'if [[ "${1:-}" == "issue" && "${2:-}" == "view" && "$*" == *--raw* ]]; then',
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

    const restoreEnv = useJiraStubEnv(binDir);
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
      restoreEnv();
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

    const restoreEnv = useJiraStubEnv(binDir);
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
      restoreEnv();
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('populates summary and release from the Jira CLI when the planner artifact carries neither', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-phase1-jira-'));
    const featureKey = 'FEAT-88';
    const runDir = await makeRunDir(root, featureKey);
    const binDir = join(root, 'bin');
    await mkdir(binDir, { recursive: true });

    // No colon summary on the H1 and no "Feature Summary" table row, so Jira is
    // the ONLY source for summary/release. If the CLI call fails, both go null.
    const plannerDir = join(root, 'output', 'qa-plan-orchestrator', featureKey);
    await mkdir(plannerDir, { recursive: true });
    await writeFile(
      join(plannerDir, 'qa_plan_final.md'),
      [`# Feature QA Plan — ${featureKey}`, '', '## Scenarios', '- scenario'].join('\n'),
      'utf8'
    );
    await makeJiraStub(binDir);

    const restoreEnv = useJiraStubEnv(binDir);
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
      expect(meta.summary).toBe('Feature summary from Jira');
      expect(meta.release).toBe('11.6.0400.0100');
    } finally {
      restoreEnv();
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('warns with CLI stderr instead of silently nulling when the Jira CLI fails', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-phase1-warn-'));
    const featureKey = 'FEAT-99';
    const runDir = await makeRunDir(root, featureKey);
    const binDir = join(root, 'bin');
    await mkdir(binDir, { recursive: true });
    await makePlannerArtifacts(root, featureKey);

    // A CLI that always fails — e.g. a renamed flag or a missing API token.
    const jiraPath = join(binDir, 'jira');
    await writeFile(
      jiraPath,
      ['#!/usr/bin/env bash', 'echo "Error: unknown flag: --nope" >&2', 'exit 1'].join('\n'),
      'utf8'
    );
    await chmod(jiraPath, 0o755);

    const restoreEnv = useJiraStubEnv(binDir);
    const cap = captureConsole();
    try {
      await writeFile(
        join(runDir, 'task.json'),
        JSON.stringify({ planner_run_root: 'output/qa-plan-orchestrator' }, null, 2),
        'utf8'
      );
      await writeFile(join(runDir, 'run.json'), JSON.stringify({}, null, 2), 'utf8');

      const code = await runPhase1(featureKey, runDir);
      expect(code).toBe(0); // advisory: a failed lookup must not abort the phase

      const warning = cap.errors.join('\n');
      expect(warning).toMatch(/jira/i);
      expect(warning).toMatch(/unknown flag/);
    } finally {
      restoreEnv();
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('warns when the Jira CLI exits 0 but returns an unparseable payload', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-phase1-badjson-'));
    const featureKey = 'FEAT-111';
    const runDir = await makeRunDir(root, featureKey);
    const binDir = join(root, 'bin');
    await mkdir(binDir, { recursive: true });
    await makePlannerArtifacts(root, featureKey);

    // An SSO/error page returned with a zero exit -- the shape `outcome.ok`
    // cannot catch, because the CLI reported success.
    const jiraPath = join(binDir, 'jira');
    await writeFile(
      jiraPath,
      ['#!/usr/bin/env bash', "echo '<html><body>Login required</body></html>'", 'exit 0'].join('\n'),
      'utf8'
    );
    await chmod(jiraPath, 0o755);

    const restoreEnv = useJiraStubEnv(binDir);
    const cap = captureConsole();
    try {
      await writeFile(
        join(runDir, 'task.json'),
        JSON.stringify({ planner_run_root: 'output/qa-plan-orchestrator' }, null, 2),
        'utf8'
      );
      await writeFile(join(runDir, 'run.json'), JSON.stringify({}, null, 2), 'utf8');

      const code = await runPhase1(featureKey, runDir);
      expect(code).toBe(0); // advisory -- must not abort the phase

      const warning = cap.errors.join('\n');
      expect(warning).toMatch(/could not parse Jira metadata/i);
      expect(warning).toContain('Login required');
    } finally {
      restoreEnv();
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

    const restoreEnv = useJiraStubEnv(binDir);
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
      restoreEnv();
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('treats a retried --post after feature_context_done as PHASE1_ALREADY_DONE without re-merging', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-phase1-post-idempotent-'));
    const featureKey = 'FEAT-8337';
    const runDir = await makeRunDir(root, featureKey);
    const cap = captureConsole();
    const distinctiveBackground =
      'DISTINCTIVE_MERGED_BACKGROUND_SEED_do_not_remerge_or_wipe';
    const alreadyMergedSeed = {
      backgroundText: distinctiveBackground,
      problemText: 'Merged problem text from first --post.',
      solutionText: 'Merged solution text from first --post.',
      outOfScopeText: '',
      outOfScopeLines: [],
    };
    try {
      await writeFile(
        join(runDir, 'task.json'),
        `${JSON.stringify({
          planner_run_root: 'output/qa-plan-orchestrator',
          phase1_step: 'feature_context_done',
        }, null, 2)}\n`,
        'utf8'
      );
      await writeFile(join(runDir, 'run.json'), JSON.stringify({}, null, 2), 'utf8');
      const seedPath = join(runDir, 'context', 'background_solution_seed.json');
      const seedBytesBefore = `${JSON.stringify(alreadyMergedSeed, null, 2)}\n`;
      await writeFile(seedPath, seedBytesBefore, 'utf8');
      // If --post re-ran the merge, this design would overwrite backgroundText.
      await writeFile(
        join(runDir, 'context', 'feature_design.json'),
        JSON.stringify({
          backgroundText: 'WOULD_OVERWRITE_IF_REMERGED',
          problemText: 'Would overwrite problem if remerged.',
          solutionText: 'Would overwrite solution if remerged.',
          source: 'confluence',
        }),
        'utf8'
      );

      const code = await runPhase1(featureKey, runDir, '--post');

      expect(code).toBe(0);
      const stdout = cap.logs.join('\n');
      const stderr = cap.errors.join('\n');
      expect(stdout).toContain('PHASE1_ALREADY_DONE');
      expect(stdout).not.toContain('PHASE1_DONE');
      expect(stderr).not.toContain('BLOCKED:');

      const seedBytesAfter = await readFile(seedPath, 'utf8');
      expect(seedBytesAfter).toBe(seedBytesBefore);
      const seed = JSON.parse(seedBytesAfter);
      expect(seed.backgroundText).toBe(distinctiveBackground);

      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.phase1_step).toBe('feature_context_done');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});
