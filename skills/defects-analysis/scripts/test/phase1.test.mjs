import { it, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { BASH_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const SCRIPT = new URL('../phase1.sh', import.meta.url).pathname;

it('expands release scope into feature keys and default actions', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-phase1-'));
  await mkdir(join(runDir, 'context'), { recursive: true });
  await writeFile(
    join(runDir, 'context', 'route_decision.json'),
    JSON.stringify({ run_key: 'release_26.03', route_kind: 'reporter_scope_release' }),
  );

  const result = spawnSync('bash', [SCRIPT, '26.03', runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: {
      ...process.env,
      TEST_FEATURE_KEYS_JSON: '["TST-5809","TST-5810"]',
    },
  });

  expect(result.status).toBe(0);
  const keys = JSON.parse(await readFile(join(runDir, 'context', 'feature_keys.json'), 'utf8'));
  const matrix = JSON.parse(
    await readFile(join(runDir, 'context', 'feature_state_matrix.json'), 'utf8'),
  );
  expect(keys.feature_keys).toEqual(['TST-5809', 'TST-5810']);
  expect(matrix.features.length).toBe(2);
  expect(
    matrix.features.map((entry) => entry.default_action)
  ).toEqual(['proceed', 'proceed']);

  await rm(runDir, { recursive: true, force: true });
}, 65000);

it('maps release feature states from canonical child runs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'defects-analysis-phase1-plan-root-'));
  const runDir = join(root, 'output', 'defects-analysis', 'release_26.03');
  const skillRunsDir = join(root, 'output', 'defects-analysis');
  await mkdir(join(runDir, 'context'), { recursive: true });
  await mkdir(join(skillRunsDir, 'BCIN-5809', 'context'), { recursive: true });
  await mkdir(join(skillRunsDir, 'BCIN-5810', 'context'), { recursive: true });
  await mkdir(join(skillRunsDir, 'BCIN-5811', 'context'), { recursive: true });
  await mkdir(join(skillRunsDir, 'BCIN-5812', 'context'), { recursive: true });
  await writeFile(
    join(runDir, 'context', 'route_decision.json'),
    JSON.stringify({ run_key: 'release_26.03', route_kind: 'reporter_scope_release' }),
  );
  await writeFile(join(skillRunsDir, 'BCIN-5809', 'BCIN-5809_REPORT_FINAL.md'), 'final\n');
  await writeFile(join(skillRunsDir, 'BCIN-5810', 'BCIN-5810_REPORT_DRAFT.md'), 'draft\n');
  await writeFile(join(skillRunsDir, 'BCIN-5811', 'context', 'jira_raw.json'), '{"issues":[]}\n');
  await writeFile(
    join(skillRunsDir, 'BCIN-5812', 'context', 'feature_summary.json'),
    '{"feature_key":"BCIN-5812"}\n',
  );

  const result = spawnSync('bash', [SCRIPT, '26.03', runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: {
      ...process.env,
      REPO_ROOT: root,
      TEST_FEATURE_KEYS_JSON: '["BCIN-5809","BCIN-5810","BCIN-5811","BCIN-5812","BCIN-5813"]',
    },
  });

  expect(result.status).toBe(0);
  const matrix = JSON.parse(
    await readFile(join(runDir, 'context', 'feature_state_matrix.json'), 'utf8'),
  );
  expect(
    matrix.features.map((entry) => [entry.feature_key, entry.report_state, entry.default_action])
  ).toEqual([
    ['BCIN-5809', 'FINAL_EXISTS', 'use_existing'],
    ['BCIN-5810', 'DRAFT_EXISTS', 'resume'],
    ['BCIN-5811', 'CONTEXT_ONLY', 'generate_from_cache'],
    ['BCIN-5812', 'FRESH', 'proceed'],
    ['BCIN-5813', 'FRESH', 'proceed'],
  ]);

  await rm(root, { recursive: true, force: true });
}, 65000);

it('applies explicit release refresh mode to every child selected action', async () => {
  const root = await mkdtemp(join(tmpdir(), 'defects-analysis-phase1-refresh-root-'));
  const runDir = join(root, 'output', 'defects-analysis', 'release_26.03');
  const skillRunsDir = join(root, 'output', 'defects-analysis');
  await mkdir(join(runDir, 'context'), { recursive: true });
  await mkdir(join(skillRunsDir, 'BCIN-5809', 'context'), { recursive: true });
  await mkdir(join(skillRunsDir, 'BCIN-5810', 'context'), { recursive: true });
  await writeFile(
    join(runDir, 'context', 'route_decision.json'),
    JSON.stringify({ run_key: 'release_26.03', route_kind: 'reporter_scope_release' }),
  );
  await writeFile(join(runDir, 'task.json'), '{"selected_mode":"smart_refresh"}\n');
  await writeFile(join(skillRunsDir, 'BCIN-5809', 'BCIN-5809_REPORT_FINAL.md'), 'final\n');
  await writeFile(join(skillRunsDir, 'BCIN-5810', 'BCIN-5810_REPORT_DRAFT.md'), 'draft\n');

  const result = spawnSync('bash', [SCRIPT, '26.03', runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: {
      ...process.env,
      REPO_ROOT: root,
      TEST_FEATURE_KEYS_JSON: '["BCIN-5809","BCIN-5810","BCIN-5811"]',
    },
  });

  expect(result.status).toBe(0);
  const matrix = JSON.parse(
    await readFile(join(runDir, 'context', 'feature_state_matrix.json'), 'utf8'),
  );
  expect(
    matrix.features.map((entry) => [entry.feature_key, entry.default_action, entry.selected_action])
  ).toEqual([
    ['BCIN-5809', 'use_existing', 'smart_refresh'],
    ['BCIN-5810', 'resume', 'smart_refresh'],
    ['BCIN-5811', 'proceed', 'smart_refresh'],
  ]);

  await rm(root, { recursive: true, force: true });
}, 65000);

it('uses plain jira project list output for release discovery', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-phase1-live-'));
  const jiraStub = join(runDir, 'jira-run.sh');
  const logFile = join(runDir, 'jira.log');
  await mkdir(join(runDir, 'context'), { recursive: true });
  await writeFile(
    join(runDir, 'context', 'route_decision.json'),
    JSON.stringify({ run_key: 'release_26.03', route_kind: 'reporter_scope_release' }),
  );
  await writeFile(
    jiraStub,
    `#!/usr/bin/env bash
set -euo pipefail
printf 'CMD=%s\\n' "$*" >> "${logFile}"
if [[ "$1 $2" == "project list" ]]; then
  cat <<'EOF'
NAME KEY TYPE
Alpha BCIN software
Beta QA software
EOF
  exit 0
fi
if [[ "$1 $2" == "issue list" ]]; then
  cat <<'EOF'
[{"key":"BCIN-5809"},{"key":"BCIN-5810"}]
EOF
  exit 0
fi
exit 1
`,
  );
  spawnSync('chmod', ['+x', jiraStub], { timeout: SMALL_BINARY_TIMEOUT_MS, encoding: 'utf8' });

  const result = spawnSync('bash', [SCRIPT, '26.03', runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, JIRA_CLI_SCRIPT: jiraStub },
  });

  expect(result.status).toBe(0);
  const keys = JSON.parse(await readFile(join(runDir, 'context', 'feature_keys.json'), 'utf8'));
  const log = await readFile(logFile, 'utf8');
  const projectListLine = log
    .split('\n')
    .find((line) => line.startsWith('CMD=project list'));
  expect(keys.feature_keys).toEqual(['BCIN-5809', 'BCIN-5810']);
  expect(log).toMatch(/CMD=project list/);
  expect(projectListLine).toBe('CMD=project list');

  await rm(runDir, { recursive: true, force: true });
}, 69000);

it('treats reporter_scope_jql as a direct query instead of feature keys', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-phase1-jql-'));
  const jiraStub = join(runDir, 'jira-run.sh');
  await mkdir(join(runDir, 'context'), { recursive: true });
  await writeFile(
    join(runDir, 'context', 'route_decision.json'),
    JSON.stringify({ run_key: 'jql_deadbeefcafe', route_kind: 'reporter_scope_jql' }),
  );
  await writeFile(
    jiraStub,
    `#!/usr/bin/env bash
set -euo pipefail
if [[ "$1 $2" == "issue list" ]]; then
  cat <<'EOF'
[{"key":"BUG-123"},{"key":"BUG-456"}]
EOF
  exit 0
fi
exit 1
`,
  );
  spawnSync('chmod', ['+x', jiraStub], { timeout: SMALL_BINARY_TIMEOUT_MS, encoding: 'utf8' });

  const rawInput = 'project = BCIN AND issuetype = Defect';
  const result = spawnSync('bash', [SCRIPT, rawInput, runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, JIRA_CLI_SCRIPT: jiraStub },
  });

  expect(result.status).toBe(0);
  const keys = JSON.parse(await readFile(join(runDir, 'context', 'feature_keys.json'), 'utf8'));
  const scope = JSON.parse(await readFile(join(runDir, 'context', 'scope.json'), 'utf8'));
  expect(keys.feature_keys).toEqual([]);
  expect(scope.query_mode).toBe('direct_jql');
  expect(scope.raw_input).toBe(rawInput);

  await rm(runDir, { recursive: true, force: true });
}, 69000);

it('accepts --qa-owner CLI arg and injects currentUser filter when route_decision has no release_scope', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-phase1-qa-owner-cli-'));
  const jiraStub = join(runDir, 'jira-run.sh');
  const logFile = join(runDir, 'jira.log');
  await mkdir(join(runDir, 'context'), { recursive: true });
  // route_decision WITHOUT release_scope (simulates phase0 called without --qa-owner)
  await writeFile(
    join(runDir, 'context', 'route_decision.json'),
    JSON.stringify({
      run_key: 'release_26.04',
      route_kind: 'reporter_scope_release',
      release_version: '26.04',
      release_scope: null,
    }),
  );
  await writeFile(
    jiraStub,
    `#!/usr/bin/env bash
set -euo pipefail
printf 'CMD=%s\\n' "$*" >> "${logFile}"
if [[ "$1 $2" == "project list" ]]; then
  echo "NAME KEY TYPE"
  echo "Alpha BCIN software"
  exit 0
fi
if [[ "$1 $2" == "issue list" ]]; then
  echo '[{"key":"BCIN-5809"}]'
  exit 0
fi
exit 1
`,
  );
  spawnSync('chmod', ['+x', jiraStub], { timeout: SMALL_BINARY_TIMEOUT_MS, encoding: 'utf8' });

  const result = spawnSync(
    'bash',
    [SCRIPT, '26.04', runDir, '--qa-owner', 'current_user'],
    {
      timeout: BASH_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, JIRA_CLI_SCRIPT: jiraStub },
    },
  );

  expect(result.status).toBe(0);
  const log = await readFile(logFile, 'utf8');
  // The issued JQL must include currentUser()
  expect(log).toMatch(/"QA Owner" = currentUser\(\)/);
  // route_decision.json must now carry release_scope
  const route = JSON.parse(await readFile(join(runDir, 'context', 'route_decision.json'), 'utf8'));
  expect(route.release_scope).toBeTruthy();
  expect(route.release_scope.qa_owner_mode).toBe('current_user');

  await rm(runDir, { recursive: true, force: true });
}, 69000);

it('accepts --qa-owner me as alias for current_user in phase1', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-phase1-qa-owner-me-'));
  const jiraStub = join(runDir, 'jira-run.sh');
  const logFile = join(runDir, 'jira.log');
  await mkdir(join(runDir, 'context'), { recursive: true });
  await writeFile(
    join(runDir, 'context', 'route_decision.json'),
    JSON.stringify({
      run_key: 'release_26.04',
      route_kind: 'reporter_scope_release',
      release_version: '26.04',
      release_scope: null,
    }),
  );
  await writeFile(
    jiraStub,
    `#!/usr/bin/env bash
set -euo pipefail
printf 'CMD=%s\\n' "$*" >> "${logFile}"
if [[ "$1 $2" == "project list" ]]; then
  echo "NAME KEY TYPE"
  echo "Alpha BCIN software"
  exit 0
fi
if [[ "$1 $2" == "issue list" ]]; then
  echo '[{"key":"BCIN-5809"}]'
  exit 0
fi
exit 1
`,
  );
  spawnSync('chmod', ['+x', jiraStub], { timeout: SMALL_BINARY_TIMEOUT_MS, encoding: 'utf8' });

  const result = spawnSync(
    'bash',
    [SCRIPT, '26.04', runDir, '--qa-owner', 'me'],
    {
      timeout: BASH_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, JIRA_CLI_SCRIPT: jiraStub },
    },
  );

  expect(result.status).toBe(0);
  const log = await readFile(logFile, 'utf8');
  expect(log).toMatch(/"QA Owner" = currentUser\(\)/);
  const route = JSON.parse(await readFile(join(runDir, 'context', 'route_decision.json'), 'utf8'));
  expect(route.release_scope.qa_owner_mode).toBe('current_user');

  await rm(runDir, { recursive: true, force: true });
}, 69000);

it('--qa-owner does not override existing release_scope already set in route_decision.json', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-phase1-qa-owner-no-override-'));
  const jiraStub = join(runDir, 'jira-run.sh');
  const logFile = join(runDir, 'jira.log');
  await mkdir(join(runDir, 'context'), { recursive: true });
  // route_decision already has release_scope set (phase0 was called correctly)
  await writeFile(
    join(runDir, 'context', 'route_decision.json'),
    JSON.stringify({
      run_key: 'release_26.04__scope_30da81b1',
      route_kind: 'reporter_scope_release',
      release_version: '26.04',
      release_scope: {
        qa_owner_mode: 'current_user',
        qa_owner_value: null,
        qa_owner_field: 'QA Owner',
      },
    }),
  );
  await writeFile(
    jiraStub,
    `#!/usr/bin/env bash
set -euo pipefail
printf 'CMD=%s\\n' "$*" >> "${logFile}"
if [[ "$1 $2" == "project list" ]]; then
  echo "NAME KEY TYPE"
  echo "Alpha BCIN software"
  exit 0
fi
if [[ "$1 $2" == "issue list" ]]; then
  echo '[{"key":"BCIN-5809"}]'
  exit 0
fi
exit 1
`,
  );
  spawnSync('chmod', ['+x', jiraStub], { timeout: SMALL_BINARY_TIMEOUT_MS, encoding: 'utf8' });

  const result = spawnSync(
    'bash',
    [SCRIPT, '26.04', runDir],
    {
      timeout: BASH_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, JIRA_CLI_SCRIPT: jiraStub },
    },
  );

  expect(result.status).toBe(0);
  const log = await readFile(logFile, 'utf8');
  // release_scope was already set so query must still include currentUser()
  expect(log).toMatch(/"QA Owner" = currentUser\(\)/);

  await rm(runDir, { recursive: true, force: true });
}, 69000);

it('adds qa owner currentUser clause to release discovery query when release scope is set', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-phase1-release-scope-query-'));
  const jiraStub = join(runDir, 'jira-run.sh');
  const logFile = join(runDir, 'jira.log');
  await mkdir(join(runDir, 'context'), { recursive: true });
  await writeFile(
    join(runDir, 'context', 'route_decision.json'),
    JSON.stringify({
      run_key: 'release_26.04__scope_1234abcd',
      route_kind: 'reporter_scope_release',
      release_version: '26.04',
      release_scope: {
        qa_owner_mode: 'current_user',
        qa_owner_value: null,
        qa_owner_field: 'QA Owner',
      },
    }),
  );
  await writeFile(
    jiraStub,
    `#!/usr/bin/env bash
set -euo pipefail
printf 'CMD=%s\\n' "$*" >> "${logFile}"
if [[ "$1 $2" == "project list" ]]; then
  cat <<'EOF'
NAME KEY TYPE
Alpha BCIN software
EOF
  exit 0
fi
if [[ "$1 $2" == "issue list" ]]; then
  cat <<'EOF'
[{"key":"BCIN-5809"}]
EOF
  exit 0
fi
exit 1
`,
  );
  spawnSync('chmod', ['+x', jiraStub], { timeout: SMALL_BINARY_TIMEOUT_MS, encoding: 'utf8' });

  const result = spawnSync('bash', [SCRIPT, 'run defects analysis for release 26.04 with qa owner me', runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, JIRA_CLI_SCRIPT: jiraStub },
  });

  expect(result.status).toBe(0);
  const log = await readFile(logFile, 'utf8');
  const scope = JSON.parse(await readFile(join(runDir, 'context', 'scope.json'), 'utf8'));
  expect(log).toMatch(
    /CMD=issue list --jql project in \(BCIN\) AND "Release\[Version Picker \(single version\)\]" = "26\.04" AND type = Feature AND "QA Owner" = currentUser\(\) --raw --paginate 50/,
  );
  expect(scope.release_version).toBe('26.04');
  expect(scope.release_scope.qa_owner_mode).toBe('current_user');
  expect(scope.query).toMatch(/"QA Owner" = currentUser\(\)/);
  expect(scope.raw_input).toBe('run defects analysis for release 26.04 with qa owner me');

  await rm(runDir, { recursive: true, force: true });
}, 69000);

it('adds explicit qa owner clause to release discovery query when release scope is set', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-phase1-release-scope-explicit-'));
  const jiraStub = join(runDir, 'jira-run.sh');
  const logFile = join(runDir, 'jira.log');
  await mkdir(join(runDir, 'context'), { recursive: true });
  await writeFile(
    join(runDir, 'context', 'route_decision.json'),
    JSON.stringify({
      run_key: 'release_26.04__scope_deadbeef',
      route_kind: 'reporter_scope_release',
      release_version: '26.04',
      release_scope: {
        qa_owner_mode: 'explicit',
        qa_owner_value: 'qa.user@example.com',
        qa_owner_field: 'QA Owner',
      },
    }),
  );
  await writeFile(
    jiraStub,
    `#!/usr/bin/env bash
set -euo pipefail
printf 'CMD=%s\\n' "$*" >> "${logFile}"
if [[ "$1 $2" == "project list" ]]; then
  cat <<'EOF'
NAME KEY TYPE
Alpha BCIN software
EOF
  exit 0
fi
if [[ "$1 $2" == "issue list" ]]; then
  cat <<'EOF'
[{"key":"BCIN-5809"}]
EOF
  exit 0
fi
exit 1
`,
  );
  spawnSync('chmod', ['+x', jiraStub], { timeout: SMALL_BINARY_TIMEOUT_MS, encoding: 'utf8' });

  const result = spawnSync('bash', [SCRIPT, 'run defects analysis for release 26.04 with qa owner qa.user@example.com', runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, JIRA_CLI_SCRIPT: jiraStub },
  });

  expect(result.status).toBe(0);
  const log = await readFile(logFile, 'utf8');
  const scope = JSON.parse(await readFile(join(runDir, 'context', 'scope.json'), 'utf8'));
  expect(log).toMatch(
    /CMD=issue list --jql project in \(BCIN\) AND "Release\[Version Picker \(single version\)\]" = "26\.04" AND type = Feature AND "QA Owner" = "qa\.user@example\.com" --raw --paginate 50/,
  );
  expect(scope.release_scope.qa_owner_mode).toBe('explicit');
  expect(scope.release_scope.qa_owner_value).toBe('qa.user@example.com');
  expect(scope.query).toMatch(/"QA Owner" = "qa\.user@example\.com"/);

  await rm(runDir, { recursive: true, force: true });
}, 69000);
