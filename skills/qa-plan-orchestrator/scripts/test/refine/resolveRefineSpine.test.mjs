// New coverage (batch-7, step 5: spine refresh) for lib/refine/resolveRefineSpine.mjs.
//
// SIGNAL PROPAGATION (written BEFORE the try/catch split into
// buildSpineResultOrDegrade, per the batch-7 brief's mandatory ordering): a
// dispatch signal thrown by dispatchOrLoadSpineResolution's runSingleAgent
// call must propagate through resolveRefineSpine uncaught — it is a
// DIFFERENT try scope than the contextBuilder catch
// (../refine.spineResolve.test.mjs / ./resolveRefineSpine.contextFailure.test.mjs
// exercise the latter). The end-to-end subprocess proof of the SAME dispatch
// signal already exists at ../refine.spineResolve.test.mjs's "dispatches a
// qa-spine-resolver manifest leg BEFORE the diff-agent leg" test (unchanged
// by this move, re-verified green); this file adds the focused in-process
// equivalent plus the malformed-coverage_spine.json end-to-end smoke moved
// out of ../refine.spineMalformed.test.mjs (its message-only assertions moved
// to ./buildRefineSpineStaleMessage.test.mjs instead).
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveRefineSpine } from '../../lib/refine/resolveRefineSpine.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const FEATURE_ID = 'BCIN-SPINESIG1'
const REFINE_BIN = fileURLToPath(new URL('../../lib/refine.mjs', import.meta.url))
const MALFORMED_FEATURE_ID = 'BCIN-9512'
const MALFORMED_SPINE_TEXT = '{ "feature_key": "BCIN-9512", "dimensions": [ NOT VALID JSON'

const STALE_SPINE = {
  feature_key: FEATURE_ID,
  spine_contract_version: 2,
  dimensions: [{ id: 'metric-data-type', values: ['Integer'], source: 'kb:x', status: 'confirmed' }],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
}

function declareDecision(featureId) {
  const mapDir = mkdtempSync(join(tmpdir(), 'fqpo-parity-map-'))
  writeFileSync(join(mapDir, `${featureId}.json`), JSON.stringify({
    schema_version: 1,
    feature_key: featureId,
    entry: { feature_type: 'enhancement', capability_applicability: 'not-applicable' },
  }, null, 2))
  return mapDir
}

const BASELINE_PLAN = [
  'Plan',
  '- Cat',
  '    - Sub',
  '        - <P1> Existing scenario A',
  '            - Applies to: Library-Report/authoring',
  '                - Open the report editor and save scenario A.',
  '                    - The saved report retains scenario A configuration.',
].join('\n')

describe('resolveRefineSpine — SIGNAL PROPAGATION: dispatch throw is NOT caught by the contextBuilder try/catch', () => {
  let runDir, savedEnv

  afterEach(() => {
    if (savedEnv) { process.env = savedEnv; savedEnv = undefined }
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('a prior (parseable) spine + no cached resolver output + SPAWN_BRIDGE=orchestrator: throws OrchestratorSpawnSignal, coverage_spine.json untouched', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-spine-sig-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const staleJson = JSON.stringify(STALE_SPINE, null, 2)
    writeFileSync(join(runDir, 'coverage_spine.json'), staleJson)
    // Deliberately no refine_spine_resolution.json — forces the dispatch leg.

    savedEnv = { ...process.env }
    process.env.SPAWN_BRIDGE = 'orchestrator'

    await expect(resolveRefineSpine(FEATURE_ID, runDir, {
      decision: { feature_type: 'parity-port', capability_applicability: 'not-applicable' },
      capabilityMatrixPaths: [],
      capabilitySlug: null,
    })).rejects.toBeInstanceOf(OrchestratorSpawnSignal)

    // Never reached the contextBuilder or the write — the stale spine is untouched.
    expect(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8')).toBe(staleJson)
  })
})

describe('runRefine — malformed coverage_spine.json subprocess smoke (P1)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('prints REFINE_SPINE_MALFORMED (never the bootstrap/absent wording), proceeds degraded, and leaves the corrupt file untouched', () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-spine-malformed-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'clarification'), { recursive: true })
    writeFileSync(join(runDir, 'clarification', 'candidate_claims.json'), '[]\n')

    writeFileSync(join(runDir, 'context', `jira_issue_${MALFORMED_FEATURE_ID}.md`), '# Jira Issue\n\nsummary')
    writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: MALFORMED_FEATURE_ID }, null, 2))
    // The spine exists on disk but is NOT valid JSON — this is the case that used to
    // misdiagnose as 'absent'.
    writeFileSync(join(runDir, 'coverage_spine.json'), MALFORMED_SPINE_TEXT)
    // Pre-resolved dispositions so the diff-agent leg resolves synchronously — this
    // round's REFINE_APPLIED path is what proves "proceeds degraded" rather than
    // blocking on the corrupt spine.
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [
        { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'evidence does not touch it' },
      ],
    }, null, 2))

    const result = spawnSync(process.execPath, [REFINE_BIN, MALFORMED_FEATURE_ID, runDir], {
      timeout: NODE_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_PARITY_MAP_DIR: declareDecision(MALFORMED_FEATURE_ID) },
    })

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/REFINE_SPINE_MALFORMED: .*coverage_spine\.json — .*; fix or delete the file, then re-run --refine/)
    expect(result.stdout).not.toMatch(/no coverage_spine\.json exists for this run/)
    // Still proceeds — refine applies dispositions despite the corrupt spine (degraded,
    // never blocking per spec §5's "a spine failure must never block --refine").
    expect(result.stdout).toMatch(/REFINE_APPLIED/)

    // The malformed file is left exactly as-is for the operator to fix or delete —
    // resolveRefineSpine never attempts to overwrite what it could not parse.
    expect(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8')).toBe(MALFORMED_SPINE_TEXT)
  })
})
