import { it, expect } from 'vitest'
import { access, chmod, mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const SCRIPT = new URL('../phase5.sh', import.meta.url).pathname;

// Ensure the node binary directory is in PATH so bash scripts can call `node`
const NODE_BIN_DIR = dirname(process.execPath);
const TEST_ENV_BASE = {
  ...process.env,
  PATH: `${NODE_BIN_DIR}:${process.env.PATH ?? ''}`,
};

const JIRA_RAW = JSON.stringify({
  issues: [
    {
      key: 'BUG-1',
      fields: {
        summary: 'Crash when a < b',
        description: 'Fix in https://github.com/org/repo/pull/12',
        status: { name: 'Resolved' },
        priority: { name: 'High' },
        assignee: { displayName: 'Ada' },
        resolutiondate: '2026-03-10T12:00:00.000+0000',
        comment: { comments: [] },
      },
    },
  ],
});

async function setupBaseRun(opts = {}) {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-phase5-'));
  await mkdir(join(runDir, 'context', 'prs'), { recursive: true });
  await writeFile(join(runDir, 'context', 'route_decision.json'), '{}');
  await writeFile(join(runDir, 'context', 'runtime_setup_BCIN-5809.json'), '{}');
  await writeFile(join(runDir, 'context', 'jira_raw.json'), opts.jiraRaw ?? JIRA_RAW);
  await writeFile(
    join(runDir, 'context', 'pr_impact_summary.json'),
    '{"pr_count":1,"domains":["api","ui"]}\n',
  );
  // Pre-populate feature_metadata.json so phase5.sh skips the extract_feature_metadata node call
  await writeFile(
    join(runDir, 'context', 'feature_metadata.json'),
    JSON.stringify({ feature_key: 'BCIN-5809', feature_title: 'Test Feature', release_version: '26.04' }),
  );
  await writeFile(
    join(runDir, 'task.json'),
    JSON.stringify({
      run_key: 'BCIN-5809',
      route_kind: 'reporter_scope_single_key',
      overall_status: 'review_in_progress',
      current_phase: 'phase5',
      phase5_round: 0,
      ...opts.taskExtra,
    }),
  );
  await writeFile(join(runDir, 'run.json'), '{"spawn_history":{},"notification_pending":null}\n');
  return runDir;
}

// ── Pre-spawn tests ──────────────────────────────────────────────────────────

it('pre-spawn: emits SPAWN_MANIFEST and exits 0', async () => {
  const runDir = await setupBaseRun();

  const result = spawnSync('bash', [SCRIPT, 'BCIN-5809', runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...TEST_ENV_BASE, JIRA_SERVER: 'https://jira.real.example' },
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toMatch(/SPAWN_MANIFEST:/);
  const manifestPath = join(runDir, 'phase5_spawn_manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  expect(manifest.count).toBe(1);
  expect(manifest.requests[0].dispatch.args.task).toBeTruthy();

  await rm(runDir, { recursive: true, force: true });
}, 65000);

it('pre-spawn: manifest prompt contains defect key from jira_raw', async () => {
  const runDir = await setupBaseRun();

  spawnSync('bash', [SCRIPT, 'BCIN-5809', runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...TEST_ENV_BASE, JIRA_SERVER: 'https://jira.real.example' },
  });

  const manifest = JSON.parse(await readFile(join(runDir, 'phase5_spawn_manifest.json'), 'utf8'));
  expect(manifest.requests[0].dispatch.args.task).toMatch(/BUG-1/);

  await rm(runDir, { recursive: true, force: true });
}, 65000);

it('pre-spawn: uses stub MANIFEST_SCRIPT when env override provided', async () => {
  const runDir = await setupBaseRun();
  const stubScript = join(runDir, 'stub-manifest.mjs');
  await writeFile(
    stubScript,
    `#!/usr/bin/env node\nimport { writeFileSync } from 'node:fs';\nimport { join } from 'node:path';\nconst runDir = process.argv[2];\nconst manifest = { version:1, source_kind:'test', count:1, requests:[{openclaw:{args:{task:'stub'}}}] };\nwriteFileSync(join(runDir,'phase5_spawn_manifest.json'), JSON.stringify(manifest));\nprocess.stdout.write('SPAWN_MANIFEST: ' + join(runDir,'phase5_spawn_manifest.json') + '\\n');\n`,
  );
  await chmod(stubScript, 0o755);

  const result = spawnSync('bash', [SCRIPT, 'BCIN-5809', runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...TEST_ENV_BASE, MANIFEST_SCRIPT: stubScript, JIRA_SERVER: 'https://jira.real.example' },
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toMatch(/SPAWN_MANIFEST:/);

  await rm(runDir, { recursive: true, force: true });
}, 65000);

// ── Post tests ───────────────────────────────────────────────────────────────

it('post: finalizes report and sends Teams notification when delta is accept', async () => {
  const runDir = await setupBaseRun();
  await writeFile(
    join(runDir, 'BCIN-5809_REPORT_DRAFT.md'),
    '# QA Risk & Defect Analysis Report\n\n[BUG-1](https://jira.real.example/browse/BUG-1) Crash when a < b\n',
  );
  await writeFile(join(runDir, 'context', 'report_review_delta.md'), '## Verdict\n\n- accept\n');
  await writeFile(join(runDir, 'context', 'report_review_notes.md'), '## Report Review Notes\n\n### C1\n**Verdict**: pass\n');

  const result = spawnSync('bash', [SCRIPT, 'BCIN-5809', runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...TEST_ENV_BASE, TEAMS_WEBHOOK_URL: 'https://teams.example', TEAMS_NOTIFY_SHOULD_FAIL: '0', JIRA_SERVER: 'https://jira.real.example' },
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toMatch(/PHASE5_DONE/);

  const finalReport = await readFile(join(runDir, 'BCIN-5809_REPORT_FINAL.md'), 'utf8');
  expect(finalReport).toMatch(/QA Risk & Defect Analysis Report/);

  const freshness = JSON.parse(
    await readFile(join(runDir, 'context', 'analysis_freshness_BCIN-5809.json'), 'utf8'),
  );
  expect(freshness.source_issue_timestamp).toBe('2026-03-10T12:00:00.000+0000');

  const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
  expect(task.overall_status).toBe('completed');
  expect(task.notification_status).toBe('sent');

  const reviewSummary = await readFile(join(runDir, 'BCIN-5809_REVIEW_SUMMARY.md'), 'utf8');
  expect(reviewSummary).toMatch(/Review Summary/);
  expect(reviewSummary).toMatch(/BCIN-5809/);
  expect(reviewSummary).toMatch(/Report Review Notes/);

  await rm(runDir, { recursive: true, force: true });
}, 65000);


it('post: exits 0 without finalizing when delta is return phase5', async () => {
  const runDir = await setupBaseRun({ taskExtra: { phase5_round: 0 } });
  await writeFile(
    join(runDir, 'context', 'report_review_delta.md'),
    '## Blocking Findings\n\n| C3 | no keys | fail |\n\n## Verdict\n\n- return phase5\n',
  );

  const result = spawnSync('bash', [SCRIPT, 'BCIN-5809', runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...TEST_ENV_BASE, JIRA_SERVER: 'https://jira.real.example' },
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toMatch(/REPORT_REVIEW_RETURN:1/);

  // Final report must NOT exist
  await expect(async () => { await access(join(runDir, 'BCIN-5809_REPORT_FINAL.md'), constants.R_OK) }).rejects.toThrow();

  // task.json updated with return_to_phase
  const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
  expect(task.return_to_phase).toBe('phase5');
  expect(task.phase5_round).toBe(1);

  await rm(runDir, { recursive: true, force: true });
}, 65000);

it('post: exits 1 when review delta is missing', async () => {
  const runDir = await setupBaseRun();

  const result = spawnSync('bash', [SCRIPT, 'BCIN-5809', runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...TEST_ENV_BASE, JIRA_SERVER: 'https://jira.real.example' },
  });

  expect(result.status).not.toBe(0);
  expect(result.stderr).toMatch(/report_review_delta/i);

  await rm(runDir, { recursive: true, force: true });
}, 65000);

it('post: persists notification pending when Teams delivery fails', async () => {
  const runDir = await setupBaseRun();
  await writeFile(
    join(runDir, 'BCIN-5809_REPORT_DRAFT.md'),
    '# QA Risk & Defect Analysis Report\n',
  );
  await writeFile(join(runDir, 'context', 'report_review_delta.md'), '## Verdict\n\n- accept\n');
  await writeFile(join(runDir, 'context', 'report_review_notes.md'), '## Report Review Notes\n\n### C1\n**Verdict**: pass\n');

  const result = spawnSync('bash', [SCRIPT, 'BCIN-5809', runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: {
      ...TEST_ENV_BASE,
      TEAMS_WEBHOOK_URL: 'https://teams.example',
      TEAMS_NOTIFY_SHOULD_FAIL: '1',
      JIRA_SERVER: 'https://jira.real.example',
    },
  });

  expect(result.status).toBe(0);
  const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
  const run = JSON.parse(await readFile(join(runDir, 'run.json'), 'utf8'));
  expect(task.notification_status).toBe('pending');
  expect(run.notification_pending).toBeTruthy();

  await rm(runDir, { recursive: true, force: true });
}, 65000);
