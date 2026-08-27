// WS0-4a: compatibility oracle for runPhase4_5.mjs's CLI exit-code matrix and
// marker-order trace, driven ONLY through `runPhase.mjs phase4_5 ...` —
// runPhase4_5.mjs has no main guard of its own (confirmed: running it
// directly does nothing and exits 0, since it only defines exports).
//
// This module had ZERO subprocess-level coverage anywhere in the repo before
// this file (grepped scripts/test/runPhase4_5.*.test.mjs — every existing
// test imports `runPhase4_5` directly and calls it in-process with
// `vi.mock('../../../../lib/wiki-retrieval.mjs', ...)`; none spawn the real
// CLI or assert an exit code). All rows below are measured via the real
// subprocess entrypoint for the first time.
//
// KNOWLEDGE_DIR points every fixture at an isolated temp dir (never the
// committed knowledge/_catalog.json) — hermetic per the isolation gate.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { markerSequence, streamTrace } from './cliMatrix.markerTrace.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const RUN_PHASE = join(SKILL_ROOT, 'scripts', 'lib', 'runPhase.mjs')
// A test's budget must clear its spawn sum by SETUP_HEADROOM_MS, or it has nothing
// left for its own fixture writes — lib/spawnBudget/rule.mjs enforces that, and
// `TWO_SPAWN_BUDGET_MS` alone left exactly zero.
const SETUP_HEADROOM_MS = 5000
const TWO_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 2 + SETUP_HEADROOM_MS

const dirs = []
const tempDir = (prefix) => {
  const d = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(d)
  return d
}
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function runPhase45(featureId, runDir, extraEnv = {}) {
  return spawnResilient(process.execPath, [RUN_PHASE, 'phase4_5', featureId, runDir], {
    cwd: SKILL_ROOT,
    encoding: 'utf8',
    timeout: NODE_TIMEOUT_MS,
    env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', ...extraEnv },
  })
}

function seedRunDir(featureId, draftText = '# Plan\n\n## Core Functional Flows\n- some scenario\n') {
  const runDir = tempDir('p45-')
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    feature_id: featureId, current_phase: 'phase_4b_top_category_draft', phase4b_round: 1,
    jira_labels: [], jira_components: [],
  }, null, 2))
  writeFileSync(join(runDir, 'run.json'), '{}')
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), draftText)
  return runDir
}

// A catalog article whose `applies_to_feature_keywords: []` makes it
// "universal" (xfReservoirFilter.mjs's filterByTokenBag bypasses the overlap
// floor for tier=universal entries when includeUniversal is set, which
// runPhase4_5.mjs's retrieve() call always passes) — the simplest way to get
// ONE deterministic, always-selected article without reverse-engineering the
// real keyword-overlap scoring.
function seedUniversalKnowledgeDir() {
  const kdir = tempDir('p45-kdir-')
  mkdirSync(join(kdir, 'cross_functional'), { recursive: true })
  writeFileSync(join(kdir, 'cross_functional', 'xf_universal_test_pattern.md'), [
    '---',
    'pattern_id: xf_universal_test_pattern',
    'title: Universal test pattern',
    'applies_when: always for this fixture',
    'scenario_template: "Do the thing. Expectation: it works."',
    'target_category: Core Functional Flows',
    'applies_to_feature_keywords: []',
    'type: cross_functional',
    'status: reviewed',
    '---',
    '',
    '## What this pattern is',
    '',
  ].join('\n'))
  return kdir
}

describe('runPhase4_5.mjs (via runPhase.mjs phase4_5) — exit-code matrix (first subprocess coverage)', () => {
  it('PHASE_ALREADY_COMPLETE: phase4_5 (current_phase already past the gate), exit 0, single marker', () => {
    const runDir = seedRunDir('TEST-P45-ALR')
    // Overwrite: past the phase4_5 gate already.
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'TEST-P45-ALR', current_phase: 'phase_5a_review_refactor' }, null, 2))
    const res = runPhase45('TEST-P45-ALR', runDir)
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    expect(res.stdout.trim()).toBe('PHASE_ALREADY_COMPLETE: phase4_5')
    expect(markerSequence(res.stdout, res.stderr)).toEqual(['PHASE_ALREADY_COMPLETE'])
  }, TWO_SPAWN_BUDGET_MS)

  it('env-disabled short-circuit: FQPO_XF_AUDIT_ENABLED=false prints the disabled notice then PHASE_4_5_COMPLETE, exit 0', () => {
    const runDir = seedRunDir('TEST-P45-DIS')
    const res = runPhase45('TEST-P45-DIS', runDir, { FQPO_XF_AUDIT_ENABLED: 'false' })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    expect(res.stdout).toContain('[phase4.5] disabled (FQPO_XF_AUDIT_ENABLED=false); skipping')
    expect(streamTrace(res)).toEqual([{ stream: 'stdout', marker: 'PHASE_4_5_COMPLETE' }]) // stream-pinned
  }, TWO_SPAWN_BUDGET_MS)

  // *** DIVERGENCE FROM THE BRIEF, MEASURED — see ws0-4a-report.md ***
  // The brief hypothesised (from reading emitEmptyReservoir): "empty/failed
  // reservoir -> emitEmptyReservoir returns WITHOUT printing
  // PHASE_4_5_COMPLETE". Measured reality: emitEmptyReservoir's LAST line IS
  // `console.log('PHASE_4_5_COMPLETE')` (runPhase4_5.mjs:219) — it prints the
  // marker exactly like every other success path. Pinned here as what
  // actually happens today; see the report for the full analysis and for why
  // this reads as a real (if narrow) documentation/spec bug rather than a
  // runtime defect.
  it('empty/failed reservoir (KNOWLEDGE_DIR points at a directory that does not exist -> reservoir_status "failed") DOES print PHASE_4_5_COMPLETE, exit 0', () => {
    const runDir = seedRunDir('TEST-P45-EMPTYFAIL')
    const res = runPhase45('TEST-P45-EMPTYFAIL', runDir, { KNOWLEDGE_DIR: join(runDir, 'no-such-knowledge-dir') })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    expect(res.stdout).toContain('[phase4.5] reservoir failed:')
    expect(res.stdout.trim().endsWith('PHASE_4_5_COMPLETE')).toBe(true)
    expect(markerSequence(res.stdout, res.stderr)).toEqual(['PHASE_4_5_COMPLETE'])
  }, TWO_SPAWN_BUDGET_MS)

  it('empty reservoir (a real, empty catalog -> reservoir_status "empty") ALSO prints PHASE_4_5_COMPLETE, exit 0', () => {
    const runDir = seedRunDir('TEST-P45-EMPTY2')
    const kdir = tempDir('p45-kdir-empty-')
    writeFileSync(join(kdir, '_catalog.json'), JSON.stringify({ schema_version: 1, entries: [] }))
    const res = runPhase45('TEST-P45-EMPTY2', runDir, { KNOWLEDGE_DIR: kdir })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    expect(res.stdout).toContain("reservoir empty (0 articles)")
    // Stream-pinned (same vulnerability class as finding 1's five named sites).
    expect(streamTrace(res)).toEqual([{ stream: 'stdout', marker: 'PHASE_4_5_COMPLETE' }])
  }, TWO_SPAWN_BUDGET_MS)

  it('spawn-handoff path: a non-empty reservoir with no prior xf_audit.json dispatches qa-xf-auditor via SPAWN_MANIFEST, exit 0', () => {
    const runDir = seedRunDir('TEST-P45-SPAWN')
    const kdir = seedUniversalKnowledgeDir()
    const res = runPhase45('TEST-P45-SPAWN', runDir, { KNOWLEDGE_DIR: kdir })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    // Stream-pinned: the real orchestrator greps stdout for SPAWN_MANIFEST.
    expect(streamTrace(res)).toEqual([{ stream: 'stdout', marker: 'SPAWN_MANIFEST' }])
  }, TWO_SPAWN_BUDGET_MS)

  it('success/resume path: a pre-seeded matching xf_audit.json resumes without dispatch and prints PHASE_4_5_COMPLETE, exit 0', () => {
    const runDir = seedRunDir('TEST-P45-SUCCESS')
    const kdir = seedUniversalKnowledgeDir()
    writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify({
      schema_version: 1,
      feature_key: 'TEST-P45-SUCCESS',
      reservoir_size: 1,
      reservoir_status: 'ok',
      verdicts: [
        { pattern_id: 'xf_universal_test_pattern', verdict: 'SKIPPED', target_category: 'Core Functional Flows', reason: 'out-of-scope per draft §Test: n/a' },
      ],
    }, null, 2))
    const res = runPhase45('TEST-P45-SUCCESS', runDir, { KNOWLEDGE_DIR: kdir })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    // Stream-pinned: PHASE_4_5_COMPLETE must land on stdout, never stderr.
    expect(streamTrace(res)).toEqual([{ stream: 'stdout', marker: 'PHASE_4_5_COMPLETE' }])
  }, TWO_SPAWN_BUDGET_MS)

  it('PHASE_4_5_INVALID_AUDIT: a resumed xf_audit.json whose shape mismatches the reservoir exits exactly 1, marker on stderr', () => {
    const runDir = seedRunDir('TEST-P45-INVALID')
    const kdir = seedUniversalKnowledgeDir()
    writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify({
      schema_version: 1,
      feature_key: 'TEST-P45-INVALID',
      reservoir_size: 99, // mismatches the real reservoir (1 article)
      reservoir_status: 'ok',
      verdicts: [],
    }, null, 2))
    const res = runPhase45('TEST-P45-INVALID', runDir, { KNOWLEDGE_DIR: kdir })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(1)
    expect(res.stderr).toMatch(/^PHASE_4_5_INVALID_AUDIT: /m)
    expect(res.stderr).toContain('reservoir_size mismatch: expected 1, got 99')
    expect(markerSequence(res.stdout, res.stderr)).toEqual(['PHASE_4_5_INVALID_AUDIT'])
  }, TWO_SPAWN_BUDGET_MS)

  it('malformed JSON in xf_audit.json exits exactly 1 with "malformed JSON in <path>" on stderr', () => {
    const runDir = seedRunDir('TEST-P45-MALFORMED')
    // Needs a NON-empty reservoir — loadExistingAuditOrThrow is only reached
    // after the empty-reservoir short-circuit, which would otherwise return
    // before ever reading xf_audit.json.
    const kdir = seedUniversalKnowledgeDir()
    writeFileSync(join(runDir, 'xf_audit.json'), '{ not valid json')
    const res = runPhase45('TEST-P45-MALFORMED', runDir, { KNOWLEDGE_DIR: kdir })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(1)
    expect(res.stderr).toMatch(/^malformed JSON in .*xf_audit\.json:/m)
    // "malformed JSON in ..." carries no recognized marker prefix — a plain
    // Error message, not a structured marker.
    expect(markerSequence(res.stdout, res.stderr)).toEqual([])
  }, TWO_SPAWN_BUDGET_MS)
})

// Attempted and NOT reached — see ws0-4a-report.md for the full trace of why.
// PHASE_4_5_TRANSFORM_FAILED (runPhase4_5.mjs: `if (transformed.errors.length > 0)
// throw new Error('PHASE_4_5_TRANSFORM_FAILED: ...')`) re-runs validateAuditShape
// internally on the EXACT SAME (auditJson, projectedReservoir) pair the caller
// already validated one line above via the outer `validateAuditShape(auditJson,
// projectedReservoir)` check (which throws PHASE_4_5_INVALID_AUDIT first on any
// shape mismatch). Since validateAuditShape is a pure, deterministic function of
// those same two arguments, `transformed.errors` cannot be non-empty by the time
// applyXfAudit runs — this branch is unreachable through the real entrypoint.
