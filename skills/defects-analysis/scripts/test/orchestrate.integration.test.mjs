import { it, expect, beforeAll, afterAll } from 'vitest'
import { readFile, readdir, rm, writeFile, chmod, mkdir, mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync, execSync } from 'node:child_process';
import { ORCHESTRATOR_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const SCRIPT = new URL('../orchestrate.sh', import.meta.url).pathname;
const REPO_ROOT = execSync('git rev-parse --show-toplevel', { timeout: SMALL_BINARY_TIMEOUT_MS, encoding: 'utf8' }).trim();

let RUNS_ROOT;

beforeAll(async () => {
  RUNS_ROOT = await mkdtemp(join(tmpdir(), 'defects-integration-'));
});

afterAll(async () => {
  if (RUNS_ROOT) {
    await rm(RUNS_ROOT, { recursive: true, force: true });
  }
  // Leak guard: no test-fixture run key may appear under the real repo output/.
  // Every key referenced inside this suite is listed here. The per-test assertion
  // reads (`readFile(join(RUN_DIR, ...))`) provide the primary regression guard —
  // if TEST_RUNS_ROOT_OVERRIDE is ignored, those reads fail with ENOENT. This block
  // is a belt-and-braces check that also catches silent success paths that don't
  // read the artifact they wrote.
  const defectsOut = join(REPO_ROOT, 'output', 'defects-analysis');
  const leakKeys = [
    'BCIN-5809',
    'TREL-9001',
    'TREL-9002',
    'TREL-9101',
    'release_99.98',
  ];
  for (const key of leakKeys) {
    expect(existsSync(join(defectsOut, key))).toBe(false);
  }
  // release_77.66 uses a scope-hash suffix; verify no matching dirs exist under
  // defects-analysis output.
  if (existsSync(defectsOut)) {
    const entries = await readdir(defectsOut).catch(() => []);
    const scopedLeaks = entries.filter((e) => /^release_77\.66(?:__scope_[a-f0-9]{8})?$/.test(e));
    expect(scopedLeaks).toEqual([]);
  }
});

it('runs the full reporter-local flow with test fixtures', async () => {
  const RUN_DIR = join(RUNS_ROOT, 'BCIN-5809');
  await rm(RUN_DIR, { recursive: true, force: true });

  const jiraRaw = {
    issues: [
      {
        key: 'BUG-1',
        fields: {
          summary: 'Panel hides unexpectedly',
          description: 'Fix in https://github.com/org/repo/pull/12',
          status: { name: 'Resolved' },
          priority: { name: 'High' },
          assignee: { displayName: 'Ada' },
          resolutiondate: '2026-03-10T12:00:00.000+0000',
          comment: { comments: [] },
        },
      },
    ],
  };

  const result = spawnSync('bash', [SCRIPT, 'BCIN-5809'], {
    timeout: ORCHESTRATOR_TIMEOUT_MS,
    encoding: 'utf8',
    env: {
      ...process.env,
      TEST_RUNS_ROOT_OVERRIDE: RUNS_ROOT,
      TEST_RUNTIME_ENV_OK: '1',
      TEST_JIRA_ISSUE_TYPE: 'Feature',
      TEST_JIRA_RAW_JSON: JSON.stringify(jiraRaw),
      TEST_SPAWN_OUTPUT_MODE: 'materialize',
      SUPPRESS_NOTIFICATION: '1',
    },
  });

  expect(result.status).toBe(0);
  const finalReport = await readFile(join(RUN_DIR, 'BCIN-5809_REPORT_FINAL.md'), 'utf8');
  expect(finalReport).toMatch(/QA Risk & Defect Analysis Report/);

  await rm(RUN_DIR, { recursive: true, force: true });
}, 125000);

it('runs the full release coordinator flow and materializes feature packets', async () => {
  const releaseRunDir = join(RUNS_ROOT, 'release_99.98');
  const featureRunDirs = [
    join(RUNS_ROOT, 'TREL-9001'),
    join(RUNS_ROOT, 'TREL-9002'),
  ];
  await rm(releaseRunDir, { recursive: true, force: true });
  for (const featureRunDir of featureRunDirs) {
    await rm(featureRunDir, { recursive: true, force: true });
  }

  const jiraRaw = {
    issues: [
      {
        key: 'BUG-10',
        fields: {
          summary: 'Release child flow keeps the packetization path honest',
          description: 'Fix in https://github.com/org/repo/pull/12',
          status: { name: 'Resolved' },
          priority: { name: 'High' },
          assignee: { displayName: 'Ada' },
          resolutiondate: '2026-03-10T12:00:00.000+0000',
          comment: { comments: [] },
        },
      },
    ],
  };

  try {
    const result = spawnSync('bash', [SCRIPT, '99.98'], {
      timeout: ORCHESTRATOR_TIMEOUT_MS,
      encoding: 'utf8',
      env: {
        ...process.env,
        TEST_RUNS_ROOT_OVERRIDE: RUNS_ROOT,
        TEST_RUNTIME_ENV_OK: '1',
        TEST_JIRA_ISSUE_TYPE: 'Feature',
        TEST_JIRA_RAW_JSON: JSON.stringify(jiraRaw),
        TEST_SPAWN_OUTPUT_MODE: 'materialize',
        TEST_FEATURE_KEYS_JSON: '["TREL-9001","TREL-9002"]',
        SUPPRESS_NOTIFICATION: '1',
      },
    });

    expect(result.status).toBe(0);

    const featureRuns = JSON.parse(
      await readFile(join(releaseRunDir, 'context', 'feature_runs.json'), 'utf8'),
    );
    const releaseInputs = JSON.parse(
      await readFile(join(releaseRunDir, 'context', 'release_summary_inputs.json'), 'utf8'),
    );
    const childMetadata = JSON.parse(
      await readFile(join(RUNS_ROOT, 'TREL-9001', 'context', 'feature_metadata.json'), 'utf8'),
    );
    const releaseReport = await readFile(
      join(releaseRunDir, 'release_99.98_REPORT_FINAL.md'),
      'utf8',
    );
    const packetManifest = JSON.parse(
      await readFile(
        join(releaseRunDir, 'features', 'TREL-9001', 'packet_manifest.json'),
        'utf8',
      ),
    );

    expect(featureRuns.features.length).toBe(2);
    expect(releaseInputs.features.length).toBe(2);
    expect(childMetadata.release_version).toBe('99.98');
    expect(releaseReport).toMatch(/Release Defect Analysis Report/);
    expect(releaseReport).toMatch(/TREL-9001/);
    expect(releaseReport).toMatch(/release_99\.98\/features\/TREL-9001/);
    expect(packetManifest.feature_key).toBe('TREL-9001');
  } finally {
    await rm(releaseRunDir, { recursive: true, force: true });
    for (const featureRunDir of featureRunDirs) {
      await rm(featureRunDir, { recursive: true, force: true });
    }
  }
}, 125000);

it('creates a scope-aware release run directory for qa owner scoped release input', async () => {
  const releaseStubRoot = join(RUNS_ROOT, '.tmp-release-scope-stub');
  const jiraStub = join(releaseStubRoot, 'jira-run.sh');
  const codexStub = join(releaseStubRoot, 'fake-codex.sh');
  const featureRunDir = join(RUNS_ROOT, 'TREL-9101');
  await rm(featureRunDir, { recursive: true, force: true });
  await rm(releaseStubRoot, { recursive: true, force: true });
  for (const entry of await readdir(RUNS_ROOT)) {
    if (/^release_77\.66(?:__scope_[a-f0-9]{8})?$/.test(entry)) {
      await rm(join(RUNS_ROOT, entry), { recursive: true, force: true });
    }
  }

  let scopedDirName = '';
  try {
    await mkdir(releaseStubRoot, { recursive: true });
    await writeFile(
      jiraStub,
      `#!/usr/bin/env bash
set -euo pipefail
if [[ "$1 $2" == "issue view" ]]; then
  cat <<'EOF'
{"fields":{"issuetype":{"name":"Feature"}}}
EOF
  exit 0
fi
if [[ "$1 $2" == "project list" ]]; then
  cat <<'EOF'
NAME KEY TYPE
Alpha BCIN software
EOF
  exit 0
fi
if [[ "$1 $2" == "issue list" ]]; then
  jql=""
  shift 2
  while [[ $# -gt 0 ]]; do
    if [[ "$1" == "--jql" ]]; then
      jql="$2"
      break
    fi
    shift
  done
  if [[ "$jql" == *'Release[Version Picker (single version)]'* ]]; then
    cat <<'EOF'
[{"key":"TREL-9101","fields":{"summary":"Scoped release feature"}}]
EOF
    exit 0
  fi
  if [[ "$jql" == *'TREL-9101'* ]]; then
    cat <<'EOF'
[{"key":"BUG-77","fields":{"summary":"Scoped release run captures qa owner filter","description":"Fix in https://github.com/org/repo/pull/12","status":{"name":"Resolved"},"priority":{"name":"High"},"assignee":{"displayName":"Ada"},"resolutiondate":"2026-03-10T12:00:00.000+0000","comment":{"comments":[]}}}]
EOF
    exit 0
  fi
  printf '{"issues":[]}\n'
  exit 0
fi
exit 1
`,
    );
    await chmod(jiraStub, 0o755);
    await writeFile(
      codexStub,
      `#!/usr/bin/env bash
set -euo pipefail
output=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    -o)
      output="$2"
      shift 2
      ;;
    *)
      shift
      ;;
  esac
done
[[ -n "$output" ]] || exit 1
mkdir -p "$(dirname "$output")"
cat <<'EOF' > "$output"
# Generated PR Impact

Repository: repo
Risk: Medium
Domains: api,ui
PR: https://github.com/org/repo/pull/12
EOF
`,
    );
    await chmod(codexStub, 0o755);

    const result = spawnSync(
      'bash',
      [SCRIPT, 'run defects analysis for release 77.66 with qa owner me', '--release-version', '77.66', '--qa-owner', 'current_user'],
      {
        timeout: ORCHESTRATOR_TIMEOUT_MS,
        encoding: 'utf8',
        env: {
          ...process.env,
          TEST_RUNS_ROOT_OVERRIDE: RUNS_ROOT,
          TEST_RUNTIME_ENV_OK: '1',
          JIRA_CLI_SCRIPT: jiraStub,
          OPENCLAW_BIN: join(releaseStubRoot, 'missing-openclaw'),
          CODEX_BIN: codexStub,
          TEST_SPAWN_OUTPUT_MODE: 'materialize',
          SUPPRESS_NOTIFICATION: '1',
        },
      },
    );

    expect(result.status).toBe(0);
    const releaseDirs = (await readdir(RUNS_ROOT)).filter((entry) =>
      /^release_77\.66__scope_[a-f0-9]{8}$/.test(entry),
    );
    expect(releaseDirs.length).toBe(1);
    scopedDirName = releaseDirs[0];
    const scopedRoute = JSON.parse(
      await readFile(
        join(RUNS_ROOT, scopedDirName, 'context', 'route_decision.json'),
        'utf8',
      ),
    );
    const scopedQuery = JSON.parse(
      await readFile(
        join(RUNS_ROOT, scopedDirName, 'context', 'scope_query.json'),
        'utf8',
      ),
    );
    const scopedFeatures = JSON.parse(
      await readFile(
        join(RUNS_ROOT, scopedDirName, 'context', 'feature_keys.json'),
        'utf8',
      ),
    );
    const prSummary = JSON.parse(
      await readFile(join(RUNS_ROOT, 'TREL-9101', 'context', 'pr_impact_summary.json'), 'utf8'),
    );
    expect(scopedRoute.release_version).toBe('77.66');
    expect(scopedRoute.release_scope.qa_owner_mode).toBe('current_user');
    expect(scopedQuery.query).toMatch(/"QA Owner" = currentUser\(\)/);
    expect(scopedFeatures.feature_keys).toEqual(['TREL-9101']);
    expect(prSummary.pr_count).toBe(1);
  } finally {
    if (scopedDirName) {
      await rm(join(RUNS_ROOT, scopedDirName), { recursive: true, force: true });
    }
    await rm(featureRunDir, { recursive: true, force: true });
    await rm(releaseStubRoot, { recursive: true, force: true });
  }
}, 125000);

it('fails fast with a clear error when a CLI flag value is missing', async () => {
  const result = spawnSync('bash', [SCRIPT, 'run defects analysis', '--qa-owner'], {
    timeout: ORCHESTRATOR_TIMEOUT_MS,
    encoding: 'utf8',
  });

  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/Missing value for --qa-owner/);
}, 125000);
