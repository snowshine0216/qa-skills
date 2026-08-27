/**
 * evalBypass.test.mjs
 *
 * Subprocess tests for the EVAL_FIXTURES_DIR bypass paths in runPhase.mjs.
 * Uses real temp dirs and real spawnSync — no mocks for the bypass logic itself.
 */
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PHASE_CLI = 'scripts/lib/runPhase.mjs'
const FEATURE_ID = 'EVAL-TEST'

// ─── Helpers ──────────────────────────────────────────────────────────────────

let tmpRoots = []
function newTmpDir() {
  const d = mkdtempSync(join(tmpdir(), 'eval-bypass-'))
  tmpRoots.push(d)
  return d
}

afterAll(() => {
  for (const d of tmpRoots) rmSync(d, { recursive: true, force: true })
})

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

function makeFixtureDir(files = {}) {
  const dir = newTmpDir()
  mkdirSync(join(dir, 'context'), { recursive: true })

  // Default fixture files
  const taskContent = JSON.stringify({
    feature_id: FEATURE_ID,
    primary_feature_id: FEATURE_ID,
    seed_confluence_url: null,
    supporting_issue_keys: [],
    supporting_issue_policy: 'context_only_no_defect_analysis',
    deep_research_policy: 'tavily_first_confluence_second',
    deep_research_topics: [],
    supporting_summary_required: false,
    request_fulfillment_required: false,
    request_requirements: [],
    request_materials: [],
    request_commands: [],
    run_key: 'eval-test-run',
    overall_status: 'in_progress',
    current_phase: 'phase_2_artifact_index',
    report_state: 'FRESH',
    selected_mode: null,
    requested_source_families: ['jira'],
    completed_source_families: ['jira'],
    has_supporting_artifacts: false,
    spawn_plan: [],
    artifacts: {},
    latest_draft_version: null,
    latest_draft_path: null,
    latest_draft_phase: null,
    latest_review_version: null,
    latest_validation_version: null,
    phase4a_round: 0, phase4b_round: 0, phase5a_round: 0, phase5b_round: 0, phase6_round: 0,
    return_to_phase: null,
    created_at: '2026-04-16T00:00:00.000Z',
    updated_at: '2026-04-16T00:00:00.000Z',
  })

  const runContent = JSON.stringify({
    run_key: 'eval-test-run',
    started_at: '2026-04-16T00:00:00.000Z',
    updated_at: '2026-04-16T00:00:00.000Z',
    runtime_setup_generated_at: '2026-04-16T00:01:00.000Z',
    wiki_knowledge_loaded_at: null,
    wiki_knowledge_article_count: 0,
    data_fetched_at: '2026-04-16T00:02:00.000Z',
    artifact_index_generated_at: '2026-04-16T00:03:00.000Z',
    coverage_ledger_generated_at: null,
    draft_generated_at: null,
    review_completed_at: null,
    refactor_completed_at: null,
    finalized_at: null,
    notification_pending: false,
    supporting_context_generated_at: null,
    deep_research_generated_at: null,
    deep_research_fallback_used: false,
    request_fulfillment_generated_at: null,
    has_supporting_artifacts: false,
    spawn_history: [{ source_family: 'jira', status: 'completed', artifact_paths: [`context/jira_issue_${FEATURE_ID}.md`], disallowed_tools: [], approved_skill: null }],
    request_execution_log: [],
    unsatisfied_request_requirements: [],
    validation_history: [],
    blocking_issues: [],
  })

  const jiraContent = `# Jira Issue ${FEATURE_ID}\n\nTest fixture content`
  const artifactLookupContent = `# Artifact Lookup ${FEATURE_ID}\n\nFixed artifact index`

  const allFiles = {
    'task.json': taskContent,
    'run.json': runContent,
    [`context/jira_issue_${FEATURE_ID}.md`]: jiraContent,
    [`context/artifact_lookup_${FEATURE_ID}.md`]: artifactLookupContent,
    ...files,
  }

  for (const [relPath, content] of Object.entries(allFiles)) {
    const fullPath = join(dir, relPath)
    mkdirSync(dirname(fullPath), { recursive: true })
    writeFileSync(fullPath, content, 'utf8')
  }

  const manifestFiles = Object.entries(allFiles).map(([path, content]) => ({
    path,
    sha256: sha256(content),
  }))

  const manifest = {
    generated_at: '2026-04-16T10:00:00Z',
    source_ticket: FEATURE_ID,
    generator_version: '1.0.0',
    generator_code_hash: 'test-hash',
    source_files_hashed: [],
    files: manifestFiles,
  }
  writeFileSync(join(dir, 'evidence_manifest.json'), JSON.stringify(manifest, null, 2), 'utf8')

  return dir
}

function runPhase(phaseId, featureId, runDir, extraEnv = {}) {
  return spawnSync(
    process.execPath,
    [PHASE_CLI, phaseId, featureId, runDir],
    {
      cwd: SKILL_ROOT,
      timeout: NODE_TIMEOUT_MS,
      env: { ...process.env, ...extraEnv },
      encoding: 'utf8',
    }
  )
}

// ─── Phase 0 bypass ───────────────────────────────────────────────────────────

describe('phase0 bypass — EVAL_FIXTURES_DIR', () => {
  it('copies fixture files to runDir and exits 0', () => {
    const fixtureDir = makeFixtureDir()
    const runDir = newTmpDir()

    const result = runPhase('phase0', FEATURE_ID, runDir, { EVAL_FIXTURES_DIR: fixtureDir })

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('PHASE_0_COMPLETE')
    expect(existsSync(join(runDir, 'task.json'))).toBe(true)
    expect(existsSync(join(runDir, 'run.json'))).toBe(true)
    expect(existsSync(join(runDir, 'context', `jira_issue_${FEATURE_ID}.md`))).toBe(true)
  })

  it('writes eval_mode: true and eval_fixtures_dir into run.json', () => {
    const fixtureDir = makeFixtureDir()
    const runDir = newTmpDir()

    const result = runPhase('phase0', FEATURE_ID, runDir, { EVAL_FIXTURES_DIR: fixtureDir })
    expect(result.status).toBe(0)

    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(run.eval_mode).toBe(true)
    expect(run.eval_fixtures_dir).toBe(fixtureDir)
  })

  it('emits [EVAL MODE] banner to stderr', () => {
    const fixtureDir = makeFixtureDir()
    const runDir = newTmpDir()

    const result = runPhase('phase0', FEATURE_ID, runDir, { EVAL_FIXTURES_DIR: fixtureDir })
    expect(result.stderr).toContain('[EVAL MODE]')
    expect(result.stderr).toContain(fixtureDir)
  })

  it('exits non-zero when fixture dir does not exist', () => {
    const runDir = newTmpDir()
    const result = runPhase('phase0', FEATURE_ID, runDir, { EVAL_FIXTURES_DIR: '/nonexistent/path/12345' })
    expect(result.status).not.toBe(0)
  })

  it('exits non-zero when manifest JSON is corrupt', () => {
    const dir = newTmpDir()
    writeFileSync(join(dir, 'evidence_manifest.json'), 'CORRUPTED JSON!!!', 'utf8')
    const runDir = newTmpDir()
    const result = runPhase('phase0', FEATURE_ID, runDir, { EVAL_FIXTURES_DIR: dir })
    expect(result.status).not.toBe(0)
  })

  it('exits non-zero when manifest has SHA256 mismatch', () => {
    const fixtureDir = makeFixtureDir({ 'context/extra.md': 'original content' })
    // Tamper the file after manifest was created
    writeFileSync(join(fixtureDir, 'context', 'extra.md'), 'tampered content', 'utf8')

    const runDir = newTmpDir()
    const result = runPhase('phase0', FEATURE_ID, runDir, { EVAL_FIXTURES_DIR: fixtureDir })
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('EVAL_FIXTURES_INCOMPLETE')
  })

  it('exits non-zero when a manifest file is missing from fixture dir', () => {
    const fixtureDir = makeFixtureDir()
    // Delete one of the files listed in the manifest
    const manifest = JSON.parse(readFileSync(join(fixtureDir, 'evidence_manifest.json'), 'utf8'))
    const targetFile = manifest.files.find((f) => f.path.startsWith('context/'))
    if (targetFile) {
      rmSync(join(fixtureDir, targetFile.path))
    }
    const runDir = newTmpDir()
    const result = runPhase('phase0', FEATURE_ID, runDir, { EVAL_FIXTURES_DIR: fixtureDir })
    expect(result.status).not.toBe(0)
  })

  it('does NOT emit [EVAL MODE] when EVAL_FIXTURES_DIR is not set', () => {
    // Use phase2 with an empty runDir: fails fast on missing task.json without
    // triggering wiki retrieval or external CLI setup that phase0 performs.
    const runDir = newTmpDir()
    const result = runPhase('phase2', FEATURE_ID, runDir)
    expect(result.stderr).not.toContain('[EVAL MODE]')
  })
})

// ─── Phase 1 bypass ───────────────────────────────────────────────────────────

describe('phase1 bypass — EVAL_FIXTURES_DIR', () => {
  it('skips agent spawning and exits 0 with PHASE_ALREADY_COMPLETE', { timeout: 45000 }, () => {
    // phase1 bypass needs valid state (task.json). Use the fixture as the run dir
    // by first doing a phase0 bypass run to populate runDir, then running phase1.
    const fixtureDir = makeFixtureDir()
    const runDir = newTmpDir()

    // Phase 0 bypass populates runDir
    const phase0Result = runPhase('phase0', FEATURE_ID, runDir, { EVAL_FIXTURES_DIR: fixtureDir })
    expect(phase0Result.status).toBe(0)

    // Phase 1 with EVAL_FIXTURES_DIR: should skip spawning and return immediately
    const result = runPhase('phase1', FEATURE_ID, runDir, { EVAL_FIXTURES_DIR: fixtureDir })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('PHASE_ALREADY_COMPLETE')
    expect(result.stderr).toContain('[EVAL MODE]')
  })
})

// ─── Phase 2 bypass ───────────────────────────────────────────────────────────

describe('phase2 bypass — EVAL_FIXTURES_DIR', () => {
  it('skips artifact index generation and exits 0 with PHASE_2_COMPLETE', { timeout: 45000 }, () => {
    const fixtureDir = makeFixtureDir()
    const runDir = newTmpDir()

    // Populate runDir via phase0 bypass first
    const phase0Result = runPhase('phase0', FEATURE_ID, runDir, { EVAL_FIXTURES_DIR: fixtureDir })
    expect(phase0Result.status).toBe(0)

    const result = runPhase('phase2', FEATURE_ID, runDir, { EVAL_FIXTURES_DIR: fixtureDir })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('PHASE_2_COMPLETE')
    expect(result.stderr).toContain('[EVAL MODE]')
  })

  it('does not call writeArtifactLookup — uses artifact_lookup from fixture', { timeout: 45000 }, () => {
    const fixtureDir = makeFixtureDir()
    const runDir = newTmpDir()
    runPhase('phase0', FEATURE_ID, runDir, { EVAL_FIXTURES_DIR: fixtureDir })

    const before = readFileSync(join(runDir, 'context', `artifact_lookup_${FEATURE_ID}.md`), 'utf8')
    runPhase('phase2', FEATURE_ID, runDir, { EVAL_FIXTURES_DIR: fixtureDir })
    const after = readFileSync(join(runDir, 'context', `artifact_lookup_${FEATURE_ID}.md`), 'utf8')

    // File should be unchanged (not regenerated)
    expect(after).toBe(before)
  })
})

// ─── Safety guard — no production leakage ─────────────────────────────────────

describe('safety guard — EVAL_FIXTURES_DIR not set', () => {
  it('phase2 with no EVAL_FIXTURES_DIR calls writeArtifactLookup (returns non-zero due to missing state)', () => {
    const runDir = newTmpDir()
    // No EVAL_FIXTURES_DIR — normal phase2 path, will fail since no prior phases ran
    const result = runPhase('phase2', FEATURE_ID, runDir)
    // It will fail (no valid task.json) but must NOT have [EVAL MODE] in stderr
    expect(result.stderr).not.toContain('[EVAL MODE]')
  })
})
