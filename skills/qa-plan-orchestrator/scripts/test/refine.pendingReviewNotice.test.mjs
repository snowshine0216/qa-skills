// Item 5.5 (2026-07-16-parity-capability-gaps-remediation.md; ADR 0025 §5):
// --refine is one of the write boundaries that must stamp/surface the SAME
// pendingReview marker the fresh leg (runPhase2_5.mjs) does — spine top-level
// field, task.json mirror, and the exact notice injected into the committed
// qa_plan_final.md. This reuses BCIN-8337's REAL committed parity-map
// association (capability-matrix-advanced-sort.md, which ships status:draft
// per ADR 0025 §5's own consequence) the same way
// refine.spineResolve.test.mjs's "unreachable -> used" fixture does, isolated
// via an injected FQPO_PARITY_MAP_DIR so the committed shard is never touched.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { hashCapabilityReference } from '../lib/featureRouting/referenceHashing.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

// File-relative so the path is identical whether the run starts at the repository
// root or in skills/qa-plan-orchestrator (drift-remediation plan §3.2).
const REFINE_BIN = fileURLToPath(new URL('../lib/refine.mjs', import.meta.url))
const FEATURE_ID = 'BCIN-8337'
const CAP_SLUG = 'capability-matrix-advanced-sort'

const BASELINE_PLAN = [
  'Plan',
  '- Cat',
  '    - Sub',
  '        - <P1> Existing scenario A',
  '            - Applies to: Library-Report/authoring',
  '                - Execute scenario A',
  '                    - Scenario A completes successfully',
  '',
  '## Pre-Requisites',
  '',
  'No additional fixtures required.',
].join('\n')

const TEN_VALUES = ['Integer', 'Long', 'Float', 'Double', 'Big Decimal', 'Date', 'DateTime', 'Time', 'Text', 'HTML']

const STALE_SPINE = {
  feature_key: FEATURE_ID,
  spine_contract_version: 2,
  dimensions: [{ id: 'metric-data-type', values: TEN_VALUES, source: `capability:${CAP_SLUG}#metric-data-type`, status: 'confirmed' }],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
  taxonomy_dispositions: [
    { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
    { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
    { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
    { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
  ],
  source_accounting: [
    { source: 'capability_matrix', outcome: 'used', evidence: 'knowledge/domain/capability-matrix-advanced-sort.md' },
    { source: 'sibling_plans', outcome: 'not-applicable', evidence: 'output/x/context/sibling_plans_X/_fetch.json', reason: 'phase-1 sibling fetch produced no manifest' },
    { source: 'taxonomy_backstop', outcome: 'used', evidence: 'skills/qa-plan-orchestrator/references/interrogation-taxonomy.md' },
  ],
}

const FRESH_RESOLVED_SPINE = {
  feature_key: FEATURE_ID,
  dimensions: [
    { id: 'metric-data-type', values: TEN_VALUES, source: `capability:${CAP_SLUG}#metric-data-type`, status: 'confirmed' },
  ],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
}

function hashOf(content) {
  return createHash('sha256').update(Buffer.from(content)).digest('hex')
}

function seedRunDir() {
  const runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-pending-review-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'clarification'), { recursive: true })
  writeFileSync(join(runDir, 'clarification', 'candidate_claims.json'), '[]\n')
  const jiraContent = '# Jira Issue\n\nsummary'
  writeFileSync(join(runDir, 'context', `jira_issue_${FEATURE_ID}.md`), jiraContent)
  writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
    standalone_files: [],
    strategy_objects: [],
    environment_prerequisites: [],
    scenario_dependencies: [{
      scenario: 'Existing scenario A',
      status: 'none_required',
      prerequisites: [],
    }],
  }, null, 2))
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    feature_id: FEATURE_ID, feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'required', generator: 'comprehensive',
  }, null, 2))
  writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(STALE_SPINE, null, 2))
  writeFileSync(
    join(runDir, 'refine_evidence_manifest.json'),
    JSON.stringify({ hashes: { [`context/jira_issue_${FEATURE_ID}.md`]: hashOf(jiraContent), 'coverage_spine.json': hashOf(JSON.stringify(STALE_SPINE, null, 2)) } }, null, 2),
  )
  return runDir
}

function seedIsolatedParityMap() {
  const parityMapDir = mkdtempSync(join(tmpdir(), 'fqpo-parity-map-bcin8337-pending-'))
  writeFileSync(join(parityMapDir, `${FEATURE_ID}.json`), JSON.stringify({
    schema_version: 1,
    feature_key: FEATURE_ID,
    entry: {
      feature_type: 'parity-port',
      legacy_reference: 'Workstation',
      capability_applicability: 'required',
      capability_matrix: CAP_SLUG,
      capability_reference_hash: hashCapabilityReference('Workstation'),
    },
  }, null, 2))
  return parityMapDir
}

// FQPO_ENABLE_CAPABILITY_FETCH: '0' is explicit here (Task 4: the
// capability-fetch lane is ON by default) even though this file's
// capability_applicability: 'required' fixture below resolves a LOCAL article
// (never reaches the fetch stage) — resolveCapabilityFetchConfluenceConfig
// still runs unconditionally at the refine entry point for any `required`
// decision, so leaving this unset would read real ~/.confluence-cli/config.json
// credentials on this machine. test-setup/capability-fetch-isolation.mjs
// already defaults process.env to '0' for this subprocess spawn (it spreads
// `...process.env`), but this repeats it explicitly for legibility.
function run(runDir, envOverrides = {}) {
  return spawnSync(process.execPath, [REFINE_BIN, FEATURE_ID, runDir], {
    timeout: NODE_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_ENABLE_CAPABILITY_FETCH: '0', ...envOverrides },
  })
}

function resumeClassifierIfRequested(result, runDir, envOverrides) {
  const manifestPath = result.stdout.match(/^SPAWN_MANIFEST:\s*(.+)$/m)?.[1]
  if (!manifestPath) return result
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const outputPath = manifest.requests[0].dispatch.args.output_file
  writeFileSync(outputPath, JSON.stringify({
    standalone_files: [], strategy_objects: [], environment_prerequisites: [],
    scenario_dependencies: [{ scenario: 'Existing scenario A', status: 'none_required', prerequisites: [] }],
  }, null, 2))
  return run(runDir, envOverrides)
}

describe('runRefine — pending-review marker + notice surfacing (Item 5.5)', () => {
  let runDir
  let parityMapDir

  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
    if (parityMapDir) { rmSync(parityMapDir, { recursive: true, force: true }); parityMapDir = undefined }
  })

  it('stamps coverage_spine.json + task.json with {slug, path} and injects the exact notice into the committed qa_plan_final.md when the resolved article is an unreviewed draft', () => {
    runDir = seedRunDir()
    parityMapDir = seedIsolatedParityMap()
    writeFileSync(join(runDir, 'refine_spine_resolution.json'), JSON.stringify(FRESH_RESOLVED_SPINE, null, 2))
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [
        { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'evidence does not touch it' },
      ],
    }, null, 2))

    const env = { FQPO_PARITY_MAP_DIR: parityMapDir }
    const result = resumeClassifierIfRequested(run(runDir, env), runDir, env)

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/REFINE_APPLIED/)
    expect(result.stdout).toMatch(new RegExp(`CAPABILITY_DRAFT_PENDING_REVIEW: ${CAP_SLUG}`))

    const spine = JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))
    expect(spine.capability_draft_pending_review).toBeTruthy()
    expect(spine.capability_draft_pending_review.slug).toBe(CAP_SLUG)
    expect(spine.capability_draft_pending_review.path).toMatch(/capability-matrix-advanced-sort\.md$/)

    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.capability_draft_pending_review).toEqual(spine.capability_draft_pending_review)

    const plan = readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')
    expect(plan).toContain(`Capability article ${CAP_SLUG} is an UNREVIEWED draft (status: draft).`)
    expect(plan).toContain(`node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs promote --feature ${FEATURE_ID} --slug ${CAP_SLUG}`)
    expect(plan).toContain(`node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs demote --feature ${FEATURE_ID} --slug ${CAP_SLUG}`)
  }, 45_000)
})
