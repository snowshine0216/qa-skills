// Post-publish re-entry (ADR 0037, issue #966): phase 7 records the published
// plan's hash; --refine (the re-entry command) refuses a qa_plan_final.md
// changed outside it, re-runs the layer-tree gates, and records the new hash.
// Driven through the real CLIs (runPhase.mjs phase7, refine.mjs) on temp runs.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { addedTopLayers, droppedLayers, publishedPlanMismatch, withPublishedPlan } from '../../lib/final/publishedPlanRecord.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(TEST_DIR, '..', '..', '..')
const REFINE_BIN = fileURLToPath(new URL('../../lib/refine.mjs', import.meta.url))
const PLAN = readFileSync(join(TEST_DIR, '..', 'fixtures', 'publication', 'qa_plan_final.md'), 'utf8')
const sha = (text) => createHash('sha256').update(text, 'utf8').digest('hex')
const P1 = '<P1> Open the saved report from Library'

const dirs = []
const tempDir = (prefix) => { const d = mkdtempSync(join(tmpdir(), prefix)); dirs.push(d); return d }
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function seedRun(featureId) {
  const runDir = tempDir('qpo-reentry-')
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'clarification'), { recursive: true })
  writeFileSync(join(runDir, 'clarification', 'candidate_claims.json'), '[]\n')
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), PLAN)
  writeFileSync(join(runDir, 'context', `request_fulfillment_${featureId}.json`), JSON.stringify({ requirements: [] }))
  writeFileSync(join(runDir, 'context', `jira_issue_${featureId}.md`), '# Jira Issue\n\nSummary: test fixture\n')
  writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({ dimensions: [] }))
  const now = new Date().toISOString()
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    feature_id: featureId, primary_feature_id: featureId, run_key: 'reentry', overall_status: 'in_progress',
    current_phase: 'phase_6_quality_refactor', report_state: 'CONTEXT_ONLY', selected_mode: 'auto',
    requested_source_families: ['jira'], completed_source_families: ['jira'], deep_research_topics: [],
    supporting_issue_keys: [], has_supporting_artifacts: false, spawn_plan: [], artifacts: {},
    feature_type: 'net-new', legacy_reference: null, capability_applicability: 'not-applicable',
    created_at: now, updated_at: now,
  }, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_key: 'reentry', wiki_knowledge_slugs: [], blocking_issues: [], advisories: [], bypass_audit_log: [], spawn_history: [], updated_at: now,
  }, null, 2))
  return runDir
}

const parityDir = (featureId) => {
  const dir = tempDir('qpo-reentry-map-')
  writeFileSync(join(dir, `${featureId}.json`), JSON.stringify({
    schema_version: 1, feature_key: featureId, entry: { feature_type: 'net-new', capability_applicability: 'not-applicable' },
  }))
  return dir
}

function phase7(featureId, runDir) {
  return spawnSync(process.execPath, ['scripts/lib/runPhase.mjs', 'phase7', featureId, runDir, '--dry-run'], {
    cwd: SKILL_ROOT, timeout: 60_000, encoding: 'utf8',
    env: { ...process.env, FQPO_PARITY_MAP_DIR: parityDir(featureId), EVAL_FIXTURES_DIR: '1' },
  })
}

// No prior spine: --refine takes its bootstrap path (warn, no spine-refresh spawn),
// keeping these tests on the gates under test.
function refine(featureId, runDir, dispositions) {
  rmSync(join(runDir, 'coverage_spine.json'), { force: true })
  writeFileSync(join(runDir, 'context', `figma_capture_late_${featureId}.md`), `late evidence ${Date.now()}`)
  writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({ dispositions }, null, 2))
  return spawnSync(process.execPath, [REFINE_BIN, featureId, runDir], {
    cwd: SKILL_ROOT, timeout: 60_000, encoding: 'utf8',
    env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_PARITY_MAP_DIR: parityDir(featureId), EVAL_FIXTURES_DIR: '1' },
  })
}

const readTask = (runDir) => JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
const readPlan = (runDir) => readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')
const out = (r) => `stdout:\n${r.stdout}\nstderr:\n${r.stderr}`
const addScenario = (category, subcategory) => ({
  scenario_title: '<P2> Reopen the saved report after a sort reset', disposition: 'add', reason: 'new evidence',
  category, subcategory, steps: [{ action: 'Reset the sort and reopen the report', expected: 'The default sort is restored' }],
  new_matrix: ['Library-Report/consumption'],
})

describe('post-publish re-entry (#966)', () => {
  it('phase 7 records the hash of the published qa_plan_final.md', () => {
    const runDir = seedRun('REENTRY-1')
    const result = phase7('REENTRY-1', runDir)
    expect(result.status, out(result)).toBe(0)
    const { published_plan: published } = readTask(runDir)
    expect(published.path).toBe(join(runDir, 'qa_plan_final.md'))
    expect(published.sha256).toBe(sha(readPlan(runDir)))
  }, 130_000)

  it('a re-entry that keeps the canonical tree republishes and records the new hash', () => {
    const runDir = seedRun('REENTRY-2')
    expect(phase7('REENTRY-2', runDir).status).toBe(0)
    const before = readTask(runDir).published_plan.sha256
    const result = refine('REENTRY-2', runDir, [
      { scenario_title: P1, disposition: 'no-change', reason: 'untouched' },
      addScenario('Core Functional Flows', 'Saved report access'),
    ])
    expect(result.status, out(result)).toBe(0)
    expect(result.stdout).toMatch(/REFINE_APPLIED/)
    const plan = readPlan(runDir)
    expect(plan).toContain('Reopen the saved report after a sort reset')
    const after = readTask(runDir).published_plan.sha256
    expect(after).toBe(sha(plan))
    expect(after).not.toBe(before)
  }, 130_000)

  it('a re-entry that adds a top layer is refused and the published plan is left untouched', () => {
    const runDir = seedRun('REENTRY-3')
    expect(phase7('REENTRY-3', runDir).status).toBe(0)
    const published = readPlan(runDir)
    const result = refine('REENTRY-3', runDir, [
      { scenario_title: P1, disposition: 'no-change', reason: 'untouched' },
      addScenario('Brand New Layer', 'Anything'),
    ])
    expect(result.status, out(result)).toBe(14)
    expect(`${result.stdout}${result.stderr}`).toMatch(/PLAN_TREE_INVALID|not a canonical|Brand New Layer/)
    expect(readPlan(runDir)).toBe(published)
    expect(readTask(runDir).published_plan.sha256).toBe(sha(published))
  }, 130_000)

  it('refuses a qa_plan_final.md modified outside the command, naming the file', () => {
    const runDir = seedRun('REENTRY-4')
    expect(phase7('REENTRY-4', runDir).status).toBe(0)
    const edited = readPlan(runDir).replace(/- EndToEnd\n {4}- Not applicable:[^\n]*\n/, '')
    writeFileSync(join(runDir, 'qa_plan_final.md'), edited)
    const result = refine('REENTRY-4', runDir, [{ scenario_title: P1, disposition: 'no-change', reason: 'untouched' }])
    expect(result.status).toBe(13)
    expect(result.stderr).toContain('PUBLISHED_PLAN_MODIFIED')
    expect(result.stderr).toContain(join(runDir, 'qa_plan_final.md'))
    expect(readPlan(runDir)).toBe(edited)
  }, 130_000)

  it('a recorded plan without EndToEnd (no approved outline: comprehensive) fails the canonical-layer check', () => {
    const runDir = seedRun('REENTRY-5')
    expect(phase7('REENTRY-5', runDir).status).toBe(0)
    const noE2E = readPlan(runDir).replace(/- EndToEnd\n {4}- Not applicable:[^\n]*\n/, '')
    writeFileSync(join(runDir, 'qa_plan_final.md'), noE2E)
    const task = readTask(runDir)
    expect(task.plan_outline).toBeUndefined()
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(withPublishedPlan(task, join(runDir, 'qa_plan_final.md'), noE2E), null, 2))
    const result = refine('REENTRY-5', runDir, [{ scenario_title: P1, disposition: 'no-change', reason: 'untouched' }])
    expect(result.status, out(result)).toBe(14)
    expect(`${result.stdout}${result.stderr}`).toMatch(/PLAN_TREE_INVALID[\s\S]*EndToEnd/)
    expect(readPlan(runDir)).toBe(noE2E)
  }, 130_000)
})

describe('a plan published before #966 (no recorded hash)', () => {
  it('warns that the gates are skipped on the first --refine, then records the hash', () => {
    const runDir = seedRun('REENTRY-6')
    expect(phase7('REENTRY-6', runDir).status).toBe(0)
    const { published_plan: _drop, ...legacyTask } = readTask(runDir)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(legacyTask, null, 2))
    const result = refine('REENTRY-6', runDir, [{ scenario_title: P1, disposition: 'no-change', reason: 'untouched' }, addScenario('Core Functional Flows', 'Saved report access')])
    expect(result.status, out(result)).toBe(0)
    expect(result.stderr).toContain('WARN_PUBLISHED_PLAN_UNRECORDED')
    expect(result.stderr).toContain(join(runDir, 'qa_plan_final.md'))
    expect(result.stderr).toMatch(/skips the hash, plan-tree and outline-lock gates/)
    expect(readTask(runDir).published_plan.sha256).toBe(sha(readPlan(runDir)))
  }, 130_000)
})

describe('Platform migration grace for a plan from before #966', () => {
  const NO_PLATFORM = (plan) => plan.replace(/- Platform\n {4}- Not applicable:[^\n]*\n/, '')
  const keep = [{ scenario_title: P1, disposition: 'no-change', reason: 'untouched' }]
  it('first --refine records the hash with grace, the second warns on the missing Platform, the third refuses with the fix', () => {
    const runDir = seedRun('REENTRY-7')
    expect(phase7('REENTRY-7', runDir).status).toBe(0)
    writeFileSync(join(runDir, 'qa_plan_final.md'), NO_PLATFORM(readPlan(runDir)))
    const { published_plan: _drop, ...legacyTask } = readTask(runDir)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(legacyTask, null, 2))

    const first = refine('REENTRY-7', runDir, [...keep, addScenario('Core Functional Flows', 'Saved report access')])
    expect(first.status, out(first)).toBe(0)
    expect(first.stderr).toContain('WARN_PUBLISHED_PLAN_UNRECORDED')
    expect(readTask(runDir).published_plan.platform_grace).toBe(true)

    const second = refine('REENTRY-7', runDir, keep)
    expect(second.status, out(second)).toBe(0)
    expect(second.stderr).toContain('WARN_PLATFORM_MIGRATION_GRACE')
    expect(second.stderr).toContain('- Platform')
    expect(readTask(runDir).published_plan.platform_grace).toBeUndefined()

    const third = refine('REENTRY-7', runDir, keep)
    expect(third.status, out(third)).toBe(14)
    expect(third.stderr).toMatch(/Required top layer "Platform" is missing\. Fix: add a top-level "- Platform" layer[\s\S]*Not applicable: <reason>[\s\S]*"has_ui": false/)
  }, 330_000)
})

describe('publishedPlanRecord (pure)', () => {
  it('reports top layers the re-entry drops, such as Platform', () => {
    const published = '- EndToEnd\n    - A\n- Platform\n    - Web\n'
    expect(droppedLayers(published, '- EndToEnd\n    - A\n')).toEqual(['Platform'])
    expect(droppedLayers(published, published)).toEqual([])
    expect(addedTopLayers(published, `${published}\n## Pre-Requisites\n\n- New Layer\n    - Sub\n`)).toEqual(['New Layer'])
  })

  it('no recorded hash means no mismatch (runs published before #966)', () => {
    expect(publishedPlanMismatch({}, '/x/qa_plan_final.md', 'text')).toBeNull()
    const task = withPublishedPlan({}, '/x/qa_plan_final.md', 'text')
    expect(publishedPlanMismatch(task, '/x/qa_plan_final.md', 'text')).toBeNull()
    expect(publishedPlanMismatch(task, '/x/qa_plan_final.md', 'edited').message).toContain('/x/qa_plan_final.md')
  })
})
