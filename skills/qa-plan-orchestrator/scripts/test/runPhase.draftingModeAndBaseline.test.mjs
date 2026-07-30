// Item 003 fix round 1 — findings 1 & 2 (ship-blocked round 1).
//
// Finding 1: resolvePreviousDraftPath's phase4b-after-4c baseline resolution must key off the
// ACTUAL phase4c draft artifact on disk, never off task.compress_groups field presence — a
// sticky/stale field (e.g. a transient flag-ON round, or a corrupted resume) must not corrupt
// the coverage-preservation baseline once the field is set.
//
// Finding 2: postValidatePhase4c must resolve the phase4a "before" (candidate) draft via
// resolveDraftPath/findLatestPhaseDraftPath (the SAME resolver spawnPhase4cAgents uses), never
// by reconstructing the path from phase4c's OWN round counter — those two round counters
// diverge as soon as either phase re-runs a round independently of the other.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolvePreviousDraftPath, findLatestPhaseDraftPath } from '../lib/draftPaths/draftPathResolver.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

let toCleanup = []
afterEach(() => {
  while (toCleanup.length) rmSync(toCleanup.pop(), { recursive: true, force: true })
})

function makeRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'resolve-prev-draft-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  toCleanup.push(dir)
  return dir
}

describe('resolvePreviousDraftPath: phase4b baseline resolves via ACTUAL artifacts, never field presence', () => {
  it('uses the phase4c draft when one is actually on disk, even with no compress_groups field on task', async () => {
    const runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), '# candidate\n')
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4c_r1.md'), '# compressed\n')
    // No task.compress_groups at all (e.g. a legacy field-tracking bug, or corrupted resume) —
    // the artifact on disk is what matters.
    const before = await resolvePreviousDraftPath({}, runDir, 'phase4b')
    expect(before).toBe(join(runDir, 'drafts', 'qa_plan_phase4c_r1.md'))
  })

  it('falls back to phase4a when task.compress_groups is set (even non-empty) but no phase4c draft exists on disk', async () => {
    const runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), '# candidate\n')
    // Stale/sticky field from an earlier round or a transient flag flip — must NOT be trusted
    // over reality.
    const task = { compress_groups: [{ gid: 'g0', members: ['a', 'b'] }] }
    const before = await resolvePreviousDraftPath(task, runDir, 'phase4b')
    expect(before).toBe(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'))
  })

  it('still resolves phase4a as the phase4b baseline in the ordinary legacy (no 4c ever) case', async () => {
    const runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), '# candidate\n')
    const before = await resolvePreviousDraftPath({}, runDir, 'phase4b')
    expect(before).toBe(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'))
  })
})

describe('findLatestPhaseDraftPath sanity (used directly by the fix)', () => {
  it('returns "" when no draft for the phase exists', async () => {
    const runDir = makeRunDir()
    expect(await findLatestPhaseDraftPath(runDir, 'phase4c')).toBe('')
  })
})

// Finding 1's headline integration test: task.drafting_mode is stamped ONCE at phase-4a start
// (postValidatePhase3) and stays sticky across a flag on -> off -> on resume cycle, with a loud
// warning on every contradicting resume. Harness modeled on
// runPhase.priorityBudgetPersisted.test.mjs (spawnSync against the real CLI entrypoint with a
// phase3 cached-output marker so the run falls straight through to postValidatePhase3).
// Item 005 fix: postValidatePhase3 (exhaustive mode) now calls planPhase4aShards(content), which
// HALTS when the ledger has no allowlisted scenario-bearing section (Scenario Units). This
// fixture needs one so the flag-ON run (first test below) completes instead of throwing.
const LEDGER_WITH_ONE_ROW = `# Coverage Ledger

## Scenario Units
| id | parent_capability | trigger | outcome | priority | source |
| --- | --- | --- | --- | --- | --- |
| S1 | Open dashboard | user opens the dashboard | dashboard renders | P1 | src |

## Scenario Mapping Table
| scenario id | mapped candidate | mapped capability | recommended section | priority |
| --- | --- | --- | --- | --- |
| S1 | C1 | Open dashboard | EndToEnd | P1 |

## Coverage Distribution Summary
- candidate_count: 1

## Explicit Exclusions
- none
`

function setupPhase3Fixture(featureId) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase3-drafting-mode-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'eval'), { recursive: true })
  writeFileSync(join(runDir, 'phase3_output.md'), 'phase3 complete\n')
  writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.md`), LEDGER_WITH_ONE_ROW)
  writeFileSync(
    join(runDir, 'context', `artifact_lookup_${featureId}.md`),
    '# Artifact Lookup\n\n| Artifact | Status |\n|---|---|\n| coverage_ledger.md | present |\n'
  )
  const task = {
    feature_id: featureId,
    primary_feature_id: featureId,
    run_key: 'test-run-drafting-mode-1',
    overall_status: 'in_progress',
    current_phase: 'phase_1_evidence_gathering',
    report_state: 'CONTEXT_ONLY',
    selected_mode: 'auto',
    requested_source_families: ['jira'],
    completed_source_families: ['jira'],
    deep_research_topics: [],
    supporting_issue_keys: [],
    has_supporting_artifacts: false,
    spawn_plan: [],
    artifacts: {},
    latest_draft_version: null,
    latest_draft_path: null,
    latest_draft_phase: null,
    latest_review_version: null,
    latest_validation_version: null,
    phase3_attempts: 0,
    phase4a_round: 0,
    phase4b_round: 0,
    phase5a_round: 0,
    phase5b_round: 0,
    phase6_round: 0,
    phase4a_disk_round: 0,
    phase4b_disk_round: 0,
    phase5a_disk_round: 0,
    phase5b_disk_round: 0,
    phase6_disk_round: 0,
    return_to_phase: null,
    rerun_active_for_phase: '',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_key: 'test-run-drafting-mode-1',
    wiki_knowledge_slugs: [],
    blocking_issues: [],
    advisories: [],
    bypass_audit_log: [],
    spawn_history: [],
    updated_at: new Date().toISOString(),
  }, null, 2))
  return runDir
}

function runPhase3(runDir, featureId, env) {
  return spawnSync(
    process.execPath,
    ['scripts/lib/runPhase.mjs', 'phase3', featureId, runDir],
    { cwd: SKILL_ROOT, timeout: 20_000, env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', ...env } }
  )
}

describe('task.drafting_mode is stamped once and stays sticky across a flag on -> off -> on resume cycle', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('stamps exhaustive on first run, then ignores every later env flip (with a loud contradiction warning)', () => {
    const featureId = 'TEST-DRAFTING-MODE-1'
    runDir = setupPhase3Fixture(featureId)

    const first = runPhase3(runDir, featureId, { FQPO_EXHAUSTIVE_DRAFT: '1' })
    expect(first.status, `stdout:\n${first.stdout}\nstderr:\n${first.stderr}`).toBe(0)
    let task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.drafting_mode).toBe('exhaustive')
    expect(String(first.stderr)).not.toContain('drafting_mode stamp')

    // env reverts to off — the stamp must NOT move, and the contradiction must be loud.
    const second = runPhase3(runDir, featureId, {})
    expect(second.status, `stdout:\n${second.stdout}\nstderr:\n${second.stderr}`).toBe(0)
    task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.drafting_mode).toBe('exhaustive')
    expect(String(second.stderr)).toContain('drafting_mode stamp')
    expect(String(second.stderr)).toContain('contradicts')

    // env flips back on — still sticky, and now no contradiction to warn about.
    const third = runPhase3(runDir, featureId, { FQPO_EXHAUSTIVE_DRAFT: '1' })
    expect(third.status, `stdout:\n${third.stdout}\nstderr:\n${third.stderr}`).toBe(0)
    task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.drafting_mode).toBe('exhaustive')
    expect(String(third.stderr)).not.toContain('drafting_mode stamp')
  }, 65000)

  it('a task.json with no drafting_mode (pre-003) behaves as legacy when the env is off', () => {
    const featureId = 'TEST-DRAFTING-MODE-2'
    runDir = setupPhase3Fixture(featureId)
    const result = runPhase3(runDir, featureId, {})
    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.drafting_mode).toBe('legacy')
    expect(task.phase4a_shards).toBeUndefined()
  })
})

// Finding 2 (postValidatePhase4c reconstructs phase4a's draft path from phase4c's OWN round
// counter): a multi-round phase4a (retried to round 2) combined with a single-round phase4c
// (round 1) must resolve the phase4a "before" via resolveDraftPath — the SAME resolver
// spawnPhase4cAgents already uses to build the candidate draft — never via
// `qa_plan_phase4a_r${phase4c's round}.md`. Proven by making round 1 and round 2 phase4a drafts
// DIFFER by a removed scenario (round 2 legitimately dropped "scenario gamma"): resolving
// against the WRONG (round 1) file makes the dropped scenario look like an UNAUDITED
// phase4a->phase4c coverage regression (a false failure); resolving against the CORRECT (round
// 2, latest) file has nothing to regress against and passes cleanly.
describe('postValidatePhase4c resolves the phase4a candidate via resolveDraftPath, not via phase4c\'s own round counter', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  const ROUND1_STALE = [
    '- Sorting',
    '    - Ascending',
    '        - <P1> scenario alpha',
    '            - Applies to: Library-Report/grid',
    '            - step alpha',
    '        - <P1> scenario gamma',
    '            - Applies to: Library-Report/grid',
    '            - step gamma',
    '',
  ].join('\n')

  const ROUND2_LATEST = [
    '- Sorting',
    '    - Ascending',
    '        - <P1> scenario alpha',
    '            - Applies to: Library-Report/grid',
    '            - step alpha',
    '        - <P1> scenario beta',
    '            - Applies to: Library-Report/grid',
    '            - step beta',
    '',
  ].join('\n')

  function setupPhase4cFixture(featureId) {
    const dir = mkdtempSync(join(tmpdir(), 'phase4c-round-'))
    mkdirSync(join(dir, 'context'), { recursive: true })
    mkdirSync(join(dir, 'drafts'), { recursive: true })
    writeFileSync(join(dir, 'drafts', 'qa_plan_phase4a_r1.md'), ROUND1_STALE)
    writeFileSync(join(dir, 'drafts', 'qa_plan_phase4a_r2.md'), ROUND2_LATEST)
    writeFileSync(join(dir, 'context', `coverage_ledger_${featureId}.md`), '# Coverage Ledger\n\n## Scenario Mapping Table\n- none\n')
    const task = {
      feature_id: featureId,
      current_phase: 'phase_4a_subcategory_draft',
      overall_status: 'in_progress',
      phase4a_round: 2,
      phase4c_attempts: 0,
      drafting_mode: 'exhaustive',
      latest_draft_path: 'drafts/qa_plan_phase4a_r2.md',
      latest_draft_phase: 'phase4a',
    }
    writeFileSync(join(dir, 'task.json'), JSON.stringify(task, null, 2))
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ updated_at: new Date().toISOString() }, null, 2))
    return dir
  }

  it('passes cleanly against the LATEST (round 2) phase4a draft, even though phase4c is on its own round 1', () => {
    const featureId = 'TEST-4C-ROUND-1'
    runDir = setupPhase4cFixture(featureId)
    const result = spawnSync(
      process.execPath,
      ['scripts/lib/runPhase.mjs', 'phase4c', featureId, runDir],
      { cwd: SKILL_ROOT, timeout: 20_000, env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' } }
    )
    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(String(result.stdout)).toContain('PHASE_4C_COMPLETE')
    expect(String(result.stdout)).not.toContain('silent coverage regression')
  })
})
