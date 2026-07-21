import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { generateFixtureCli, generateFixtureFromSourceRun } from '../../lib/fixtureGeneration/generateFixture.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_SKILL_ROOT = resolve(__dirname, '..', '..', '..')
const SCRIPT = join(REPO_SKILL_ROOT, 'scripts', 'generate-fixture.sh')

let tmpDirs = []

function trackTmp(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tmpDirs.push(dir)
  return dir
}

function writeFile(root, relPath, content) {
  const fullPath = join(root, relPath)
  mkdirSync(dirname(fullPath), { recursive: true })
  writeFileSync(fullPath, content, 'utf8')
}

function setupTmpSkillRoot(featureId) {
  const skillRoot = trackTmp('generate-fixture-skill-')
  const stubFiles = [
    'scripts/generate-fixture.sh',
    'scripts/lib/runPhase.mjs',
    'scripts/lib/runtimeSetup/runtimeEnv.mjs',
    'scripts/lib/workflowState/workflowState.mjs',
    'scripts/lib/knowledge/wikiHelpers.mjs',
    'scripts/lib/artifact/artifactLookup.mjs',
    'scripts/lib/context/contextRules.mjs',
    'scripts/lib/eval/evalFixtures.mjs',
    'scripts/lib/fixtureGeneration/generateFixture.mjs',
    'scripts/lib/reviewContracts/qaPlanValidators.mjs',
    'benchmarks/qa-plan-v2/perPhase/coverageMatch.mjs',
  ]

  for (const relPath of stubFiles) {
    writeFile(skillRoot, relPath, `// ${relPath}\n`)
  }

  writeFile(skillRoot, `benchmarks/qa-plan-v2/goldens/${featureId}.md`, `# Golden ${featureId}\n\n## L1\n- canonical\n`)
  return skillRoot
}

function setupCanonicalRun(featureId, options = {}) {
  const runDir = trackTmp('generate-fixture-run-')
  const provenance = Object.prototype.hasOwnProperty.call(options, 'provenance')
    ? options.provenance
    : {
        eval_fixture_mode: true,
        excluded_issue_types: ['Defect'],
        supporting_issue_policy: 'context_only_no_defect_analysis',
      }

  writeFile(runDir, 'task.json', JSON.stringify({
    feature_id: featureId,
    run_key: `${featureId.toLowerCase()}-run`,
    current_phase: 'phase_7_finalization',
    overall_status: 'completed',
  }, null, 2))

  const runJson = {
    run_key: `${featureId.toLowerCase()}-run`,
    finalized_at: '2026-04-24T00:00:00.000Z',
  }
  if (provenance !== null) runJson.eval_fixture_provenance = provenance
  writeFile(runDir, 'run.json', JSON.stringify(runJson, null, 2))

  writeFile(runDir, `context/jira_issue_${featureId}.md`, `# Jira Issue ${featureId}\n`)
  writeFile(
    runDir,
    `context/jira_related_issues_${featureId}.md`,
    options.relatedIssuesContent ?? `# Jira Related Issues: ${featureId}\n\n| Key | Issue Type | Summary |\n| --- | --- | --- |\n| REL-1 | Story | Safe to keep |\n`,
  )
  writeFile(runDir, `context/artifact_lookup_${featureId}.md`, `# Artifact Lookup ${featureId}\n`)
  writeFile(runDir, `context/coverage_ledger_${featureId}.md`, '# Coverage Ledger\n')
  writeFile(runDir, `context/coverage_ledger_${featureId}.json`, JSON.stringify({ feature_id: featureId }, null, 2))
  writeFile(runDir, `context/review_delta_${featureId}.md`, '# Review Delta\n')
  writeFile(runDir, `context/review_notes_${featureId}.md`, '# Review Notes\n')
  writeFile(runDir, `context/checkpoint_audit_${featureId}.md`, '# Checkpoint Audit\n')
  writeFile(runDir, `context/checkpoint_delta_${featureId}.md`, '# Checkpoint Delta\n')
  writeFile(runDir, `context/finalization_record_${featureId}.md`, '# Finalization Record\n\n- Source: drafts/qa_plan_phase6_r1.md\n')
  writeFile(runDir, `context/final_plan_summary_${featureId}.md`, '# Final Plan Summary\n')
  writeFile(runDir, `context/quality_delta_${featureId}.md`, '# Quality Delta\n')
  writeFile(runDir, 'label_map.json', JSON.stringify({ Legacy: 'Canonical' }, null, 2))

  writeFile(runDir, 'drafts/qa_plan_phase4a_r1.md', '# Phase4a Draft\n')
  writeFile(runDir, 'drafts/qa_plan_phase4b_r1.md', '# Phase4b Draft\n')
  writeFile(runDir, 'drafts/qa_plan_phase6_r1.md', '# Phase6 Draft\n')
  writeFile(runDir, 'qa_plan_final.md', '# Final Plan\n')

  return runDir
}

afterEach(() => {
  for (const dir of tmpDirs) rmSync(dir, { recursive: true, force: true })
  tmpDirs = []
})

describe('generateFixtureFromSourceRun', () => {
  it('creates baseline and all seven phase packs using repo-local goldens', async () => {
    const featureId = 'FEAT-1'
    const skillRoot = setupTmpSkillRoot(featureId)
    const sourceRunDir = setupCanonicalRun(featureId)

    const result = await generateFixtureFromSourceRun({
      skillRoot,
      featureId,
      sourceRunDir,
      generatedAt: '2026-04-24T00:00:00.000Z',
    })

    const fixtureRoot = join(skillRoot, 'benchmarks', 'qa-plan-v2', 'fixtures', featureId)
    expect(result.phaseIds).toEqual(['phase3', 'phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6', 'phase7'])
    expect(existsSync(join(fixtureRoot, 'baseline', 'expected', 'golden_qa_plan.md'))).toBe(true)
    expect(readFileSync(join(fixtureRoot, 'baseline', 'expected', 'golden_qa_plan.md'), 'utf8')).toContain('# Golden FEAT-1')
    expect(existsSync(join(fixtureRoot, 'phases', 'phase3', 'input', 'context', `jira_issue_${featureId}.md`))).toBe(true)
    expect(existsSync(join(fixtureRoot, 'phases', 'phase6', 'expected', 'golden_qa_plan.md'))).toBe(true)
    expect(existsSync(join(fixtureRoot, 'phases', 'phase6', 'expected', 'label_map.json'))).toBe(true)
    expect(existsSync(join(fixtureRoot, 'phases', 'phase7', 'input', 'drafts', 'qa_plan_phase6_r1.md'))).toBe(true)
    expect(existsSync(join(fixtureRoot, 'phases', 'phase6', 'input', 'golden_qa_plan.md'))).toBe(false)

    const manifest = JSON.parse(readFileSync(join(fixtureRoot, 'phases', 'phase6', 'fixture_manifest.json'), 'utf8'))
    expect(manifest.expected_artifacts).toEqual(['golden_qa_plan.md', 'label_map.json'])
  })

  it('rejects source runs whose related-issues context still contains Defect entries', async () => {
    const featureId = 'FEAT-3'
    const skillRoot = setupTmpSkillRoot(featureId)
    const sourceRunDir = setupCanonicalRun(featureId, {
      relatedIssuesContent: [
        `# Jira Related Issues: ${featureId}`,
        '',
        '| Key | Issue Type | Summary |',
        '| --- | --- | --- |',
        '| DEF-1 | Defect | This should have been filtered |',
      ].join('\n'),
    })

    await expect(generateFixtureFromSourceRun({
      skillRoot,
      featureId,
      sourceRunDir,
      generatedAt: '2026-04-24T00:00:00.000Z',
    })).rejects.toThrow(/not produced with EVAL_FIXTURE_MODE=1/i)
  })

  it('rejects source runs when the repo-local golden is missing', async () => {
    const featureId = 'FEAT-4'
    const skillRoot = setupTmpSkillRoot(featureId)
    const sourceRunDir = setupCanonicalRun(featureId)

    rmSync(join(skillRoot, 'benchmarks', 'qa-plan-v2', 'goldens', `${featureId}.md`), { force: true })

    await expect(generateFixtureFromSourceRun({
      skillRoot,
      featureId,
      sourceRunDir,
      generatedAt: '2026-04-24T00:00:00.000Z',
    })).rejects.toThrow(/Repo-local golden not found or empty/i)
  })

  it('rejects CLI invocations that omit required arguments', async () => {
    await expect(generateFixtureCli([], { skillRoot: REPO_SKILL_ROOT }))
      .rejects.toThrow(/--source-run and ISSUE_KEY are required/)
  })

  it('rejects unknown CLI options', async () => {
    await expect(generateFixtureCli(['--bogus'], { skillRoot: REPO_SKILL_ROOT }))
      .rejects.toThrow(/Unknown option: --bogus/)
  })
})

describe('generate-fixture.sh', () => {
  it('passes --help through to the node CLI', () => {
    const result = spawnSync('bash', [SCRIPT, '--help'], {
      cwd: REPO_SKILL_ROOT,
      encoding: 'utf8',
      timeout: 30000,
    })

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('Usage: node scripts/lib/generateFixture.mjs --source-run <path> <ISSUE_KEY>')
  })

  it('rejects source runs that are missing eval fixture provenance in run.json', () => {
    const featureId = 'FEAT-2'
    const skillRoot = setupTmpSkillRoot(featureId)
    const sourceRunDir = setupCanonicalRun(featureId, { provenance: null })

    const result = spawnSync('bash', [SCRIPT, '--source-run', sourceRunDir, featureId], {
      cwd: REPO_SKILL_ROOT,
      encoding: 'utf8',
      timeout: 30000,
      env: { ...process.env, SKILL_ROOT_OVERRIDE: skillRoot },
    })

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('missing eval_fixture_provenance')
  })
})
