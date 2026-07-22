import { describe, it, expect } from 'vitest';
import { chmod, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PHASE1_SH = join(SKILL_ROOT, 'scripts', 'phase1.sh');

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
  await writeFile(join(plannerDir, 'qa_plan_final.md'), '# QA Plan\n- Test 1\n', 'utf8');
}

async function makeJiraStub(binDir) {
  const jiraPath = join(binDir, 'jira');
  const payload = JSON.stringify({
    fields: {
      summary: 'CLI test feature',
      fixVersions: [],
      subtasks: [{ key: 'FEAT-5001' }],
    },
  });
  await writeFile(jiraPath, [
    '#!/usr/bin/env bash',
    'if [[ "${4:-}" == "--output" && "${5:-}" == "json" ]]; then',
    `  echo '${payload}'`,
    '  exit 0',
    'fi',
    "echo '**1. Description**'",
    'echo "CLI test description."',
  ].join('\n'), 'utf8');
  await chmod(jiraPath, 0o755);
}

describe('phase1.sh CLI smoke test', () => {
  it('creates phase1_feature_context_manifest.json when invoked via shell', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase1-cli-'));
    const featureKey = 'FEAT-7001';
    const runDir = await makeRunDir(root, featureKey);
    const binDir = join(root, 'bin');
    await mkdir(binDir, { recursive: true });
    await makePlannerArtifacts(root, featureKey);
    await makeJiraStub(binDir);
    await writeFile(
      join(runDir, 'task.json'),
      JSON.stringify({ planner_run_root: 'output/qa-plan-orchestrator' }),
      'utf8'
    );
    await writeFile(join(runDir, 'run.json'), JSON.stringify({}), 'utf8');

    try {
      const result = spawnSync('bash', [PHASE1_SH, featureKey, runDir], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${binDir}:${process.env.PATH}` },
        timeout: 30_000,
      });

      const output = result.stdout + result.stderr;
      expect(output).toContain('SPAWN_MANIFEST');
      expect(output).toContain('phase1_feature_context_manifest.json');

      const { existsSync } = await import('node:fs');
      expect(existsSync(join(runDir, 'phase1_feature_context_manifest.json'))).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
