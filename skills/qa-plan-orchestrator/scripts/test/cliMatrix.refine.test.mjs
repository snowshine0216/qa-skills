import { modernPublishedRefineFixture } from './cli/refineMatrix.fixtures.mjs'
// WS0-4a: compatibility oracle for refine.mjs's CLI exit-code matrix and
// marker-order trace — pins TODAY's measured behavior so a future extraction
// (the nine-batch runPhase.mjs/refine.mjs decomposition) goes red on any
// change to an exit code, a marker string, marker ORDER, or which STREAM a
// marker lands on.
//
// Deliberately does NOT re-pin what these already cover exactly (per the
// brief): refine.runSmoke (exit 3 the UX-gate hard-halt on stdout),
// refine.spineResolve (exit 6 REFINE_SPINE_INVALID), refine.runNoop (exit 0
// REFINE_NOOP). This file adds THREE rows with zero prior *stream-pinned*
// coverage anywhere in this directory (grepped): exit 5 (the decisionContext
// halt, distinct from the UX-gate's exit 3 halt refine.runSmoke already
// pins), a genuine SUBPROCESS pin for REFINE_DISPOSITIONS_INVALID (exit 1) —
// refine.dispositionsShape.test.mjs only unit-tests the pure
// `validateRefineDispositionsShape` helper, never the CLI exit code — and
// exit 4 (HALT_REFINE_PARSE) pinned to STDERR SPECIFICALLY.
//
// On that last one: refine.runSmoke.test.mjs's exit-4 smoke test concatenates
// `${result.stdout}${result.stderr}` before asserting (see its own file,
// around the HALT_REFINE_PARSE subprocess smoke), so it cannot tell stdout
// from stderr — a mutation that reroutes the exit-4 marker's console.error to
// console.log stays green there. This file's exit-5/1/0 tests already assert
// streams directly (`expect(res.stderr).toBe('')`-style); the exit-4 block
// below follows that same pattern via markerTrace.mjs's `streamTrace` helper,
// which was added specifically for "must pin WHICH STREAM a marker landed
// on" (see its own file comment).
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { markerSequence, streamTrace } from './cliMatrix.markerTrace.mjs'

const REFINE_BIN = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'refine.mjs')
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

function runRefine(featureId, runDir, env = {}) {
  return spawnResilient(process.execPath, [REFINE_BIN, featureId, runDir], {
    encoding: 'utf8',
    timeout: NODE_TIMEOUT_MS,
    env: { ...process.env, ...env },
  })
}

// Every fixture below needs an isolated parity-map shard so the ADR 0025
// decision gate resolves without touching the committed references/parity-map/
// (mirrors runPhase.malformedSpine.test.mjs / refine.runSmoke.test.mjs's
// declareDecision helper).
function declareDecision(featureId) {
  const mapDir = mkdtempSync(join(tmpdir(), 'fqpo-parity-map-'))
  dirs.push(mapDir)
  writeFileSync(join(mapDir, `${featureId}.json`), JSON.stringify({
    schema_version: 1,
    feature_key: featureId,
    entry: { feature_type: 'enhancement', capability_applicability: 'not-applicable' },
  }, null, 2))
  return mapDir
}

function writeEmptyClarificationClaims(runDir) {
  mkdirSync(join(runDir, 'clarification'), { recursive: true })
  writeFileSync(join(runDir, 'clarification', 'candidate_claims.json'), '[]\n')
}

const BASELINE_PLAN = [
  'Plan',
  '- Cat',
  '    - Sub',
  '        - <P1> Existing scenario A',
  '            - Open the existing scenario',
  '                - The existing scenario renders',
].join('\n')

describe('refine.mjs — exit 5 (decisionContext halt, no prior coverage anywhere in this directory)', () => {
  it('an undecided feature (no declaration, no parity-map shard) halts with HALT_ROUTING_UNCONFIRMED on STDOUT, exit exactly 5', () => {
    const runDir = tempDir('refine-halt5-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'TEST-REFINE-HALT5', feature_summary: 'thing', jira_labels: [] }, null, 2))
    // A DIFFERENT (empty) parity-map dir than declareDecision's — this feature
    // is deliberately undecided.
    const emptyMapDir = mkdtempSync(join(tmpdir(), 'fqpo-parity-map-empty-'))
    dirs.push(emptyMapDir)

    const res = runRefine('TEST-REFINE-HALT5', runDir, { SPAWN_BRIDGE: 'orchestrator', FQPO_PARITY_MAP_DIR: emptyMapDir })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(5)
    expect(res.stdout).toMatch(/^HALT_ROUTING_UNCONFIRMED$/m)
    expect(res.stderr).toBe('')
    expect(markerSequence(res.stdout, res.stderr)).toEqual(['HALT_ROUTING_UNCONFIRMED', 'PHASE:', 'NEXT_ACTION'])
  }, TWO_SPAWN_BUDGET_MS)
})

describe('refine.mjs — exit 4 (HALT_REFINE_PARSE): stream contract pin (stderr, never stdout)', () => {
  it('a broken 4-space-grammar hand-edit halts with HALT_REFINE_PARSE on STDERR only, exit exactly 4', () => {
    const runDir = tempDir('refine-halt4-')
    const broken = ['Plan', '- Cat', '  - Sub (3-space, broken)', '        - <P1> t'].join('\n')
    writeFileSync(join(runDir, 'qa_plan_final.md'), broken)

    const res = runRefine('TEST-REFINE-HALT4', runDir)
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(4)
    expect(res.stderr).toMatch(/^HALT_REFINE_PARSE: /m)
    // The contract: exit 4 prints to stderr; stdout must carry NEITHER the
    // marker NOR anything else (mirrors the exit-5/1/0 blocks' `toBe('')`
    // style, applied to the opposite stream here).
    expect(res.stdout).toBe('')
    expect(streamTrace(res)).toEqual([{ stream: 'stderr', marker: 'HALT_REFINE_PARSE' }])
  }, TWO_SPAWN_BUDGET_MS)
})

describe('refine.mjs — exit 1 (plain-Error generic bucket): REFINE_DISPOSITIONS_INVALID via the real CLI', () => {
  it('a malformed refine_dispositions.json (unknown disposition value) exits exactly 1 with REFINE_DISPOSITIONS_INVALID on stderr', () => {
    const featureId = 'TEST-REFINE-DISPINVALID'
    const runDir = tempDir('refine-dispinvalid-')
    const mapDir = declareDecision(featureId)
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEmptyClarificationClaims(runDir)
    writeFileSync(join(runDir, 'context', `jira_issue_${featureId}.md`), '# Jira Issue\n\nsummary')
    writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [{ scenario_title: '<P1> Existing scenario A', disposition: 'delete', reason: 'x' }],
    }, null, 2))

    const res = runRefine(featureId, runDir, { SPAWN_BRIDGE: 'orchestrator', FQPO_PARITY_MAP_DIR: mapDir })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(1)
    expect(res.stderr).toMatch(/^REFINE_DISPOSITIONS_INVALID: /m)
    expect(res.stderr).toContain('disposition "delete" is not one of add|merge-into|supersede|no-change')
    // The stale-spine advisory (stdout) fires BEFORE the disposition-shape
    // check (stderr) — the spine-refresh leg runs ahead of the diff-agent leg.
    expect(markerSequence(res.stdout, res.stderr)).toEqual(['REFINE_SPINE_STALE', 'REFINE_DISPOSITIONS_INVALID'])
  }, TWO_SPAWN_BUDGET_MS)
})

describe('refine.mjs — marker-order traces', () => {
  it('spawn-handoff path: dispatching qa-refine-diff on new evidence prints REFINE_SPINE_STALE then SPAWN_MANIFEST, both on stdout, exit 0', () => {
    const featureId = 'TEST-REFINE-DISPATCH'
    const runDir = tempDir('refine-dispatch-')
    const mapDir = declareDecision(featureId)
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEmptyClarificationClaims(runDir)
    writeFileSync(join(runDir, 'context', `jira_issue_${featureId}.md`), '# Jira Issue\n\nsummary')
    writeFileSync(join(runDir, 'context', `figma_capture_late_${featureId}.md`), 'late figma capture body')
    writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))

    const res = runRefine(featureId, runDir, { SPAWN_BRIDGE: 'orchestrator', FQPO_PARITY_MAP_DIR: mapDir })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    expect(res.stderr).toBe('')
    expect(markerSequence(res.stdout, res.stderr)).toEqual(['REFINE_SPINE_STALE', 'SPAWN_MANIFEST'])
    const manifestPath = res.stdout.match(/^SPAWN_MANIFEST:\s*(.+)$/m)[1].trim()
    expect(JSON.parse(readFileSync(manifestPath, 'utf8')).requests[0].dispatch.agentName).toBe('qa-refine-diff')
  }, TWO_SPAWN_BUDGET_MS)

  it('resume/success path: a resolved no-change disposition set applies and prints REFINE_SPINE_STALE then REFINE_APPLIED, both on stdout, exit 0', () => {
    const featureId = 'TEST-REFINE-ORDER'
    const runDir = tempDir('refine-order-')
    const mapDir = declareDecision(featureId)
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEmptyClarificationClaims(runDir)
    writeFileSync(join(runDir, 'context', `jira_issue_${featureId}.md`), '# Jira Issue\n\nsummary')
    const published = modernPublishedRefineFixture({ featureId, runDir, plan: BASELINE_PLAN, now: new Date() })
    writeFileSync(join(runDir, 'qa_plan_final.md'), published.plan)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(published.task, null, 2))
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [{ scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'unchanged' }],
    }, null, 2))

    const res = runRefine(featureId, runDir, { SPAWN_BRIDGE: 'orchestrator', FQPO_PARITY_MAP_DIR: mapDir })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    expect(res.stderr).toBe('')
    expect(markerSequence(res.stdout, res.stderr)).toEqual(['REFINE_SPINE_STALE', 'REFINE_APPLIED'])
  }, TWO_SPAWN_BUDGET_MS)
})
