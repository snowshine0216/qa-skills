// Characterization: the ORDER in which generateCoverageExecutionManifest's guards
// run, and the guards no other suite constructs the discriminating state for.
//
// Written BEFORE the manifestGeneration.mjs decomposition and confirmed green
// against the pre-decomposition 119-line function, so it is evidence about
// behavior rather than a description of the post-split module layout. Every fact
// below was probed pre-split by mutate-observe-revert; the ones that did not bite
// then are exactly the ones this file adds.
//
// The pre-existing suites (manifestWiring, manifestSchemaCompat, executionContractV3)
// cover the happy paths and the v1/v2 classification. What they do NOT cover is
// (a) which guard wins when two could fire, and (b) the v3 resume branch's two
// defence-in-depth checks, whose discriminating state — an on-disk v3 manifest that
// disagrees with a freshly-derived one — no fixture ever builds.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  generateCoverageExecutionManifest,
  resolveExecutionContractForRun,
} from '../../lib/coverage-contract/manifestGeneration.mjs'
import { buildV3Manifest } from '../../lib/coverage-contract/executionContractV3.mjs'
import { buildClarificationClosure } from '../../../../qa-plan-orchestrator/scripts/lib/clarification/closure.mjs'

const V2_PLAN_MD = `Metric Data Type QA Plan
- Formatting
    - Metric formatting
        - <P1> Metric data type renders correctly
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Iterates: metric-data-type = Date; String
                - Given a report with a Date metric
                    - Then it renders formatted
`

const V1_PLAN_MD = `Legacy QA Plan
- Formatting
    - Metric formatting
        - <P1> Metric renders correctly
            - Given a report
                - Then it renders
`

const V2_OBJECTS_TO_CREATE = {
  standalone_files: [],
  strategy_objects: [
    { name: 'QA-MetricType-Report', covers_iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String'] }] },
  ],
  iteration_fixture_bindings: [
    { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' },
    { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-MetricType-Report' },
  ],
}

const chk = (n) => ({
  id: `check_${String(n).padStart(8, '0')}`, display_id: `CHK-${n}`,
  action_kind: 'ui', oracle_kind: 'state',
  action: `perform action ${n}`, oracle: `observe result ${n}`,
  values: [{ dimension: 'data-type', executed: 'Number', claims: ['BigDecimal'] }],
})

const campaign = (n) => ({
  id: `campaign_${String(n).padStart(8, '0')}`, display_id: `CMP-${n}`, priority: 'P0',
  risk_refs: [], fixture: 'RPT_Fixture_A', fixture_binding: 'bound', setup_ref: null,
  route: 'browser', status: 'pending', scenario_titles: [`Scenario ${n}`],
  required_initial_state: [], state_mutations: [],
  reset_strategy: { kind: 'none', evidence_ref: null },
  idempotent: true, depends_on: [], must_run_in_order: false,
  master: {
    surface: 'Library-Report', mode: 'authoring', selection_reason: 'evidence-named surface',
    rejected_coordinates: [{ surface: 'WebStation-Report', reason: 'higher setup cost' }],
  },
  canaries: [], checks: [chk(n * 10 + 1), chk(n * 10 + 2)],
})

const contractFor = (planText, campaigns) => ({
  execution_contract_schema_version: 1,
  browser_coverage_contract_version: 3,
  feature_id: 'BCIN-9999',
  plan_sha256: createHash('sha256').update(planText).digest('hex'),
  knowledge_feedback: [], campaigns, manual_gates: [], deferred_coverage: [], id_migrations: [],
})

const ENFORCE = { QA_EXECUTION_CONTRACT_MODE: 'enforce' }
const SHADOW = { QA_EXECUTION_CONTRACT_MODE: 'shadow' }
const LEGACY = { QA_CLARIFICATION_LEGACY: '1' }

const writeClosedClarification = (runDir, planText) => {
  const closure = buildClarificationClosure({
    featureId: 'WIDGET-1',
    planSha256: createHash('sha256').update(planText).digest('hex'),
    claims: [],
    now: '2026-09-03T12:00:00Z',
  })
  writeFileSync(join(runDir, 'context', 'qa_clarification_closure.json'), JSON.stringify(closure))
  return closure
}

const MANIFEST = 'coverage_execution_manifest.json'
const SHADOW_FILE = 'coverage_contract_shadow.json'

describe('generateCoverageExecutionManifest — guard order', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'manifest-order-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
  })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  const writePlan = (md) => writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), md)
  const writeSidecar = (contract) =>
    writeFileSync(join(runDir, 'context', 'qa_execution_contract.json'), JSON.stringify(contract))
  const writeObjects = (objects) =>
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(objects))
  const writeEnvironment = () =>
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ project: 'R', envs: {} }))

  // O1: the missing-plan early return precedes EVERYTHING, including the v3
  // rollout gate. A run dir carrying a valid sidecar under `enforce` still
  // returns null and writes nothing at all — not even the shadow comparison
  // sidecar, which is otherwise written for every non-`off` mode.
  it('returns null without resolving the execution contract when qa_plan_input.md is absent', async () => {
    writeSidecar(contractFor(V2_PLAN_MD, [campaign(1)]))

    expect(await generateCoverageExecutionManifest(runDir, ENFORCE)).toBeNull()

    expect(existsSync(join(runDir, MANIFEST))).toBe(false)
    expect(existsSync(join(runDir, SHADOW_FILE))).toBe(false)
  })

  // O1b: the same early return also precedes the legacy path, so a run dir with
  // no plan never consults an already-frozen manifest.
  it('returns null for an absent plan even when a frozen manifest is already on disk', async () => {
    writeFileSync(join(runDir, MANIFEST), JSON.stringify({ coverage_contract_version: 2, content_hash: 'x' }))

    expect(await generateCoverageExecutionManifest(runDir)).toBeNull()
  })

  // O2: under `shadow` the comparison sidecar is written BEFORE the legacy path
  // runs, and the legacy path still runs to completion. The existing coverage of
  // shadow uses a v1 plan, where "legacy still ran" is indistinguishable from
  // "legacy returned null immediately"; a v2 plan makes the completion visible.
  it('shadow writes the v3 comparison sidecar and still completes the legacy v2 freeze', async () => {
    writePlan(V2_PLAN_MD)
    writeClosedClarification(runDir, V2_PLAN_MD)
    writeEnvironment()
    writeObjects(V2_OBJECTS_TO_CREATE)
    writeSidecar(contractFor(V2_PLAN_MD, [campaign(1)]))

    const result = await generateCoverageExecutionManifest(runDir, SHADOW)

    expect(result.coverage_contract_version).toBe(2)
    const shadow = JSON.parse(readFileSync(join(runDir, SHADOW_FILE), 'utf8'))
    expect(shadow.coverage_contract_version).toBe(3)
    expect(JSON.parse(readFileSync(join(runDir, MANIFEST), 'utf8')).coverage_contract_version).toBe(2)
  })

  // O3: the v1 classification guard precedes readObjectsManifest. A v1 plan
  // returns null without ever reading objects_to_create.json — proven with a
  // file that would throw a SyntaxError if it were read.
  it('never reads objects_to_create.json for a v1 plan (classification precedes Stage-2 input)', async () => {
    writePlan(V1_PLAN_MD)
    writeFileSync(join(runDir, 'objects_to_create.json'), '{ this is not json')

    expect(await generateCoverageExecutionManifest(runDir, LEGACY)).toBeNull()
  })

  // O4: fixture-coverage validation precedes both the env/policy reads and every
  // write. Asserting environment.json is "absent" afterwards would prove nothing
  // — nothing on this path writes it. The discriminator is readJson's ENOENT-only
  // fallback: a corrupt-but-present environment.json propagates a SyntaxError, so
  // surfacing the coverage error instead is only possible if the gate ran first.
  it('throws on incomplete fixture coverage before reading environment.json or writing anything', async () => {
    writePlan(V2_PLAN_MD)
    writeObjects({ standalone_files: [], strategy_objects: [], iteration_fixture_bindings: [] })
    writeFileSync(join(runDir, 'context', 'environment.json'), '{ this is not json')

    await expect(generateCoverageExecutionManifest(runDir, LEGACY)).rejects.toThrow(/fixture coverage incomplete/)

    expect(existsSync(join(runDir, MANIFEST))).toBe(false)
  })

  // O4b: the same discriminator for coverage_policy.json, which is read on the
  // line after environment.json and would otherwise be untested for ordering.
  it('throws on incomplete fixture coverage before reading coverage_policy.json', async () => {
    writePlan(V2_PLAN_MD)
    writeEnvironment()
    writeObjects({ standalone_files: [], strategy_objects: [], iteration_fixture_bindings: [] })
    writeFileSync(join(runDir, 'coverage_policy.json'), '{ this is not json')

    await expect(generateCoverageExecutionManifest(runDir, LEGACY)).rejects.toThrow(/fixture coverage incomplete/)
  })

  // O5: the resume branch precedes the fresh-freeze branch, so a resume never
  // re-enters fix A1's scenario seeding. task.json keeps its empty scenarios
  // array rather than being re-materialized from the manifest.
  it('a resume returns the existing manifest without re-seeding task.json', async () => {
    writePlan(V2_PLAN_MD)
    writeEnvironment()
    writeObjects(V2_OBJECTS_TO_CREATE)

    const first = await generateCoverageExecutionManifest(runDir, LEGACY)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [] }))

    const second = await generateCoverageExecutionManifest(runDir, LEGACY)

    expect(second.content_hash).toBe(first.content_hash)
    expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).scenarios).toEqual([])
  })
})

// The v3 resume branch's two checks. Under `enforce` with a sidecar already
// consumed once, a second call re-derives the manifest and compares it against
// what is on disk. Both checks are defence in depth and neither is reachable
// from the happy-path idempotence test, which only ever compares a manifest to
// an identical re-derivation of itself.
describe('generateCoverageExecutionManifest — v3 resume checks', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'manifest-v3-resume-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), V1_PLAN_MD)
    writeClosedClarification(runDir, V1_PLAN_MD)
  })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  const writeSidecar = (contract) =>
    writeFileSync(join(runDir, 'context', 'qa_execution_contract.json'), JSON.stringify(contract))

  // The integrity check runs FIRST: an on-disk v3 manifest whose content_hash no
  // longer matches its own body is rejected as tampering (V3_MANIFEST_INTEGRITY_MISMATCH),
  // not as a stale manifest — even though it is also stale relative to a fresh
  // derivation. Ordering matters because the two errors tell an operator to do
  // different things.
  it('rejects a self-inconsistent on-disk v3 manifest as an integrity failure, not a stale one', async () => {
    writeSidecar(contractFor(V1_PLAN_MD, [campaign(1)]))
    const frozen = await generateCoverageExecutionManifest(runDir, ENFORCE)
    expect(frozen.coverage_contract_version).toBe(3)

    const tampered = { ...frozen, feature_id: 'BCIN-0000' }
    writeFileSync(join(runDir, MANIFEST), JSON.stringify(tampered))

    await expect(generateCoverageExecutionManifest(runDir, ENFORCE))
      .rejects.toThrow(/integrity/i)
  })

  // The staleness check runs SECOND and is the only thing that catches a manifest
  // that is internally consistent but was frozen from a DIFFERENT contract — the
  // sidecar moved under an existing run dir. Integrity cannot see this: the
  // on-disk manifest hashes correctly against itself.
  it('rejects a self-consistent v3 manifest frozen from a different contract as stale', async () => {
    writeSidecar(contractFor(V1_PLAN_MD, [campaign(1)]))
    await generateCoverageExecutionManifest(runDir, ENFORCE)

    writeSidecar(contractFor(V1_PLAN_MD, [campaign(1), campaign(2)]))

    await expect(generateCoverageExecutionManifest(runDir, ENFORCE))
      .rejects.toThrow(/stale manifest/)
  })

  // The re-derivation the staleness check compares against is genuinely a fresh
  // one built from the CURRENT sidecar, not a re-read of the file: the two
  // contracts above differ only in campaign count, and buildV3Manifest is what
  // turns that into a different content_hash.
  it('the stale rejection is driven by a fresh derivation from the current sidecar', () => {
    const one = buildV3Manifest(contractFor(V1_PLAN_MD, [campaign(1)]))
    const two = buildV3Manifest(contractFor(V1_PLAN_MD, [campaign(1), campaign(2)]))

    expect(one.content_hash).not.toBe(two.content_hash)
  })

  // The unchanged-sidecar resume must stay silent and side-effect-free: it
  // returns the on-disk manifest verbatim rather than rewriting it.
  it('an unchanged sidecar resume returns the on-disk manifest without rewriting it', async () => {
    writeSidecar(contractFor(V1_PLAN_MD, [campaign(1)]))
    await generateCoverageExecutionManifest(runDir, ENFORCE)
    const onDiskBefore = readFileSync(join(runDir, MANIFEST), 'utf8')

    const second = await generateCoverageExecutionManifest(runDir, ENFORCE)

    expect(second.content_hash).toBe(JSON.parse(onDiskBefore).content_hash)
    expect(readFileSync(join(runDir, MANIFEST), 'utf8')).toBe(onDiskBefore)
  })
})

// The `off` rollback position. Found by probing: deleting the `mode === 'off'`
// early return from resolveExecutionContractForRun changed nothing observable
// across the whole qa-browser-test suite.
//
// There IS an existing case named "mode off never reads the sidecar"
// (executionContractV3.test.mjs), but its fixture is `{ garbage: true }` — which
// is perfectly valid JSON. readJson parses it happily, and consumeExecutionContract
// under mode `off` answers `legacy` regardless, so the assertion holds whether or
// not the file was ever opened. The test's name claims more than its fixture can
// discriminate.
//
// An UNPARSEABLE sidecar is the discriminator: readJson's fallback is ENOENT-only,
// so a corrupt-but-present file propagates a SyntaxError. Surviving it is only
// possible if the read never happened.
describe('resolveExecutionContractForRun — mode off is a true rollback position', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'manifest-rollback-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), V1_PLAN_MD)
    writeClosedClarification(runDir, V1_PLAN_MD)
  })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  const writeCorruptSidecar = () =>
    writeFileSync(join(runDir, 'context', 'qa_execution_contract.json'), '{ this is not json')

  it('does not read the sidecar under mode off, even when reading it would throw', async () => {
    writeCorruptSidecar()

    const decision = await resolveExecutionContractForRun(runDir, { QA_EXECUTION_CONTRACT_MODE: 'off' })

    expect(decision).toEqual({ mode: 'off', execute: 'legacy', contract: null, reason: 'rollout-off' })
  })

  // The same corrupt sidecar under enforce DOES surface, which is what proves the
  // test above is discriminating rather than vacuous: the file is genuinely
  // unreadable, and only mode `off` is unaffected by that.
  it('the same corrupt sidecar is fatal under enforce, proving the file really is unreadable', async () => {
    writeCorruptSidecar()

    await expect(resolveExecutionContractForRun(runDir, { QA_EXECUTION_CONTRACT_MODE: 'enforce' }))
      .rejects.toThrow(SyntaxError)
  })

  // And the whole-stage entry point inherits it: mode off never opens the sidecar,
  // so a corrupt one cannot break a run that has rolled back.
  it('generateCoverageExecutionManifest under mode off ignores a corrupt sidecar entirely', async () => {
    writeCorruptSidecar()

    expect(await generateCoverageExecutionManifest(runDir, { QA_EXECUTION_CONTRACT_MODE: 'off' })).toBeNull()
  })
})
