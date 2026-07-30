import { it, expect } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const SCRIPT = new URL('../phase0.sh', import.meta.url).pathname;

it('delegates issue-class runs and writes delegated metadata', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-phase0-'));
  await mkdir(join(runDir, 'context'), { recursive: true });

  const result = spawnSync('bash', [SCRIPT, 'BCIN-5809', runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: {
      ...process.env,
      TEST_RUNTIME_ENV_OK: '1',
      TEST_JIRA_ISSUE_TYPE: 'Bug',
      TEST_SKIP_DELEGATE_SPAWN: '1',
    },
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toMatch(/DELEGATED_RUN:/);
  const delegated = JSON.parse(
    await readFile(join(runDir, 'context', 'delegated_run.json'), 'utf8'),
  );
  expect(delegated.route_kind).toBe('issue_class');

  await rm(runDir, { recursive: true, force: true });
}, 65000);

it('initializes reporter-local run metadata for feature scope', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-phase0-'));
  await mkdir(join(runDir, 'context'), { recursive: true });

  const result = spawnSync('bash', [SCRIPT, 'BCIN-5809', runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: {
      ...process.env,
      TEST_RUNTIME_ENV_OK: '1',
      TEST_JIRA_ISSUE_TYPE: 'Feature',
    },
  });

  expect(result.status).toBe(0);
  const route = JSON.parse(await readFile(join(runDir, 'context', 'route_decision.json'), 'utf8'));
  const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
  expect(route.route_kind).toBe('reporter_scope_single_key');
  expect(task.route_kind).toBe('reporter_scope_single_key');

  await rm(runDir, { recursive: true, force: true });
}, 65000);

it('writes valid task.json for quoted JQL input', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-phase0-jql-'));
  await mkdir(join(runDir, 'context'), { recursive: true });
  const rawInput = 'project = BCIN AND summary ~ "pin panel"';

  const result = spawnSync('bash', [SCRIPT, rawInput, runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: {
      ...process.env,
      TEST_RUNTIME_ENV_OK: '1',
    },
  });

  expect(result.status).toBe(0);
  const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
  expect(task.raw_input).toBe(rawInput);
  expect(task.route_kind).toBe('reporter_scope_jql');

  await rm(runDir, { recursive: true, force: true });
}, 65000);

it('persists release scope metadata for qa owner scoped release inputs', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-phase0-release-scope-'));
  await mkdir(join(runDir, 'context'), { recursive: true });

  const result = spawnSync('bash', [SCRIPT, 'run defects analysis for release 26.04', runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: {
      ...process.env,
      TEST_RUNTIME_ENV_OK: '1',
      RELEASE_VERSION_INPUT: '26.04',
      QA_OWNER_INPUT: 'current_user',
      QA_OWNER_FIELD_INPUT: 'QA Owner',
    },
  });

  expect(result.status).toBe(0);
  const route = JSON.parse(await readFile(join(runDir, 'context', 'route_decision.json'), 'utf8'));
  const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
  expect(route.route_kind).toBe('reporter_scope_release');
  expect(route.release_version).toBe('26.04');
  expect(route.run_key).toMatch(/^release_26\.04__scope_[a-f0-9]{8}$/);
  expect(route.release_scope).toEqual({
    release_version: '26.04',
    qa_owner_field: 'QA Owner',
    qa_owner_mode: 'current_user',
    qa_owner_value: null,
  });
  expect(task.release_version).toBe('26.04');
  expect(task.release_scope).toEqual(route.release_scope);

  await rm(runDir, { recursive: true, force: true });
}, 65000);

it('accepts --qa-owner current_user CLI arg and persists release_scope in route_decision.json', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-phase0-qa-owner-cli-'));
  await mkdir(join(runDir, 'context'), { recursive: true });

  const result = spawnSync(
    'bash',
    [SCRIPT, '26.04', runDir, '--qa-owner', 'current_user'],
    {
      timeout: BASH_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, TEST_RUNTIME_ENV_OK: '1' },
    },
  );

  expect(result.status).toBe(0);
  const route = JSON.parse(await readFile(join(runDir, 'context', 'route_decision.json'), 'utf8'));
  expect(route.route_kind).toBe('reporter_scope_release');
  expect(route.release_version).toBe('26.04');
  expect(route.release_scope).toBeTruthy();
  expect(route.release_scope.qa_owner_mode).toBe('current_user');
  expect(route.release_scope.qa_owner_value).toBe(null);
  expect(route.release_scope.qa_owner_field).toBe('QA Owner');
  // run_key must include a scope hash suffix (not plain release_26.04)
  expect(route.run_key).toMatch(/^release_26\.04__scope_[a-f0-9]{8}$/);

  await rm(runDir, { recursive: true, force: true });
}, 65000);

it('accepts --qa-owner with custom --qa-owner-field CLI args', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-phase0-qa-owner-field-'));
  await mkdir(join(runDir, 'context'), { recursive: true });

  const result = spawnSync(
    'bash',
    [SCRIPT, '26.04', runDir, '--qa-owner', 'current_user', '--qa-owner-field', 'QA Engineer'],
    {
      timeout: BASH_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, TEST_RUNTIME_ENV_OK: '1' },
    },
  );

  expect(result.status).toBe(0);
  const route = JSON.parse(await readFile(join(runDir, 'context', 'route_decision.json'), 'utf8'));
  expect(route.release_scope.qa_owner_mode).toBe('current_user');
  expect(route.release_scope.qa_owner_field).toBe('QA Engineer');

  await rm(runDir, { recursive: true, force: true });
}, 65000);

it('CLI --qa-owner arg takes precedence over env QA_OWNER_INPUT', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-phase0-qa-owner-precedence-'));
  await mkdir(join(runDir, 'context'), { recursive: true });

  const result = spawnSync(
    'bash',
    [SCRIPT, '26.04', runDir, '--qa-owner', 'current_user'],
    {
      timeout: BASH_TIMEOUT_MS,
      encoding: 'utf8',
      env: {
        ...process.env,
        TEST_RUNTIME_ENV_OK: '1',
        QA_OWNER_INPUT: 'explicit_other_user',
      },
    },
  );

  expect(result.status).toBe(0);
  const route = JSON.parse(await readFile(join(runDir, 'context', 'route_decision.json'), 'utf8'));
  // CLI value (current_user) should win over env
  expect(route.release_scope.qa_owner_mode).toBe('current_user');

  await rm(runDir, { recursive: true, force: true });
}, 65000);

it('blocks destructive refresh when fetched data is less than one hour old', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-phase0-refresh-'));
  await mkdir(join(runDir, 'context'), { recursive: true });
  const freshTimestamp = new Date().toISOString();
  await writeFile(join(runDir, 'BCIN-5809_REPORT_FINAL.md'), '# Final\n');
  await writeFile(
    join(runDir, 'run.json'),
    JSON.stringify({
      data_fetched_at: freshTimestamp,
      scope_discovered_at: freshTimestamp,
      output_generated_at: freshTimestamp,
      updated_at: freshTimestamp,
    }),
  );

  const result = spawnSync('bash', [SCRIPT, 'BCIN-5809', runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: {
      ...process.env,
      TEST_RUNTIME_ENV_OK: '1',
      SELECTED_MODE: 'full_regenerate',
    },
  });

  expect(result.status).toBe(2);
  expect(result.stdout + result.stderr).toMatch(/DESTRUCTIVE_REFRESH_CONFIRMATION_REQUIRED/);
  const finalReport = await readFile(join(runDir, 'BCIN-5809_REPORT_FINAL.md'), 'utf8');
  expect(finalReport).toMatch(/Final/);

  await rm(runDir, { recursive: true, force: true });
}, 65000);
