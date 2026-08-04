// Task 8 Step 9: the Milestone-B four-feature OFFLINE shadow gate. For each
// benchmark feature this builds the LEGACY (v2) schedule and the v3 schedule
// from the committed frozen plan snapshot — reusing the Task 6 producer
// (buildExecutionContract) and the Task 7 consumer (consumeExecutionContract /
// buildV3ExecutionView / buildV3Manifest / scheduler / metrics) with NO new
// scheduling logic and NO browser dispatch. A feature without a committed
// snapshot is reported missing (honest red until the Milestone-A replays land).
//
// Snapshot adapter honesty: pre-improvement snapshots carry no risk machinery,
// so fixture bindings are derived ONLY from the plan's own declarations
// (scenario text and recursively expanded Common Setup bodies — the
// defect-recall planParser precedent). Scenarios the v3 pipeline cannot build
// (no declared coordinates; P0/P1 with no derivable fixture) are EXCLUDED and
// reported per feature, never fabricated.
import { createHash } from 'node:crypto'
import { parseQaPlan } from '../../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs'
import { buildExecutionContract } from '../../../scripts/lib/execution/executionContractBuilder.mjs'
import {
  consumeExecutionContract, buildV3ExecutionView, buildV3Manifest,
} from '../../../../qa-browser-test/scripts/lib/coverage-contract/executionContractV3.mjs'
import { buildManifest } from '../../../../qa-browser-test/scripts/lib/coverage-contract/manifestBuilder.mjs'
import {
  computeAmplificationMetrics, AMPLIFICATION_GATES,
} from '../../../../qa-browser-test/scripts/lib/coverage-contract/amplificationMetrics.mjs'
import { simulateCanaryGate } from './canarySim.mjs'

const FIXTURE_TOKEN_RE = /\b(?:RPT_|DB_|GRP_|APP_|USR_|ENV_|DSH_|PV_|FX-)[A-Za-z0-9_-]+/g
const CS_HEADING_RE = /^### (CS-[\w-]+)\s*$/
const CS_REF_RE = /\bCS-[A-Za-z0-9][A-Za-z0-9-]*/g
const isP01 = (priority) => priority === 'P0' || priority === 'P1'
const nonAccount = (tokens) => tokens.filter((t) => !t.startsWith('ENV_') && !t.startsWith('USR_'))

function commonSetupBodies(planText) {
  const bodies = {}
  let current = null
  for (const line of planText.split('\n')) {
    const heading = line.match(CS_HEADING_RE)
    if (heading) { current = heading[1]; bodies[current] = []; continue }
    if (/^#{1,6} /.test(line) || (line.trim() !== '' && line.trimStart() === line)) { current = null; continue }
    if (current && line.trim() !== '') bodies[current].push(line)
  }
  return bodies
}

// Recursive CS expansion (planParser precedent): a setup body may reference
// another CS whose body names the fixture object.
function fixtureBySetupRef(planText) {
  const bodies = commonSetupBodies(planText)
  const expand = (ref, seen = new Set()) => {
    if (seen.has(ref) || !bodies[ref]) return ''
    const text = bodies[ref].join('\n')
    const nextSeen = new Set([...seen, ref])
    return (text.match(CS_REF_RE) ?? []).reduce((acc, next) => `${acc}\n${expand(next, nextSeen)}`, text)
  }
  return Object.fromEntries(Object.keys(bodies).map((ref) => {
    const tokens = expand(ref).match(FIXTURE_TOKEN_RE) ?? []
    return [ref, nonAccount(tokens)[0] ?? tokens[0] ?? null]
  }))
}

function fixtureForScenario(scenario, fixtureOfCs) {
  const raw = String(scenario.rawText ?? '')
  const direct = nonAccount(raw.match(FIXTURE_TOKEN_RE) ?? [])
  if (direct.length > 0) return direct[0]
  for (const ref of raw.match(CS_REF_RE) ?? []) {
    if (fixtureOfCs[ref]) return fixtureOfCs[ref]
  }
  return null
}

// Pure: split a snapshot's scenarios into v3-buildable and honestly excluded,
// and derive fixture rows { name, scenarios[] } from the plan's declarations.
export function partitionScenarios(planText, scenarios) {
  const fixtureOfCs = fixtureBySetupRef(planText ?? '')
  const rows = new Map()
  const excluded = []
  const included = []
  for (const scenario of scenarios ?? []) {
    const fixture = fixtureForScenario(scenario, fixtureOfCs)
    if ((scenario.matrix ?? []).length === 0) {
      excluded.push({ title: scenario.title, priority: scenario.priority, reason: 'no declared coordinates (Applies to:) — v3 master selection has nothing to select from' })
      continue
    }
    if (isP01(scenario.priority) && !fixture) {
      excluded.push({ title: scenario.title, priority: scenario.priority, reason: 'P0/P1 scenario with no derivable fixture binding — fails closed rather than fabricating one' })
      continue
    }
    included.push(scenario)
    if (fixture) {
      if (!rows.has(fixture)) rows.set(fixture, { name: fixture, kind: 'strategy_object', scenarios: [] })
      rows.get(fixture).scenarios.push(scenario.title)
    }
  }
  return { included, excluded, fixtures: [...rows.values()] }
}

async function consumptionCode(args) {
  try {
    await consumeExecutionContract(args)
    return null
  } catch (err) {
    return err.code ?? 'THREW_WITHOUT_CODE'
  }
}

const missingResult = (featureKey) => ({
  featureKey,
  snapshotPresent: false,
  sidecarValid: false,
  sidecarFailures: ['no committed trial snapshot — Milestone-A three-trial replays have not landed'],
  shadowExecute: null,
  checksMapOnce: null,
  canarySim: null,
  failClosed: { invalidSidecarCode: null, digestMismatchCode: null },
  metrics: null,
  excluded: [],
  legacy: null,
  v3: null,
})

// Stand-in for a run's `context/execution_gate_assignments_<KEY>.json`.
//
// Since routes are derived from the master surface, a plan with a P0/P1 non-browser
// coordinate is refused promotion until a human owns its gate — correct for a real run, and
// meaningless for an offline replay, which measures amplification over frozen bytes and has
// no human to name. Both committed BCIN-8337 trial snapshots have such coordinates (a P1
// `Android-Dashboard/consumption` scenario and a `Developer-Report` one), and before the
// routing fix both were silently `route: browser`.
//
// Declared here rather than defaulted inside the builder: a real run must still fail loudly.
const benchmarkGate = (scope) => ({
  owner: 'benchmark-replay',
  evidence_instructions: 'Offline replay only; no operator gate is closed.',
  evidence_schema: {
    evidence_schema_version: '3.0.0', schema_id: `benchmark-${scope}`, route_id: `benchmark-${scope}-route`, scope,
    summary: 'Offline replay evidence contract; no operator gate is closed.',
    required_fields: [
      { name: 'operator', type: 'string', required: true },
      { name: 'captured_at', type: 'string', required: true, format: 'date-time' },
      { name: 'result', type: 'string', required: true, enum: ['pass', 'fail', 'blocked'] },
    ],
    required_artifacts: [{ id: 'observable', kind: 'snapshot', required: true, artifact_ref_required: true, redaction_profile: 'strict' }],
    required_assertions: [{ name: 'replay_matches', evaluator: 'automated', required: true }],
    redaction_rules: [{ field: 'credentials', action: 'redact', proof_required: true }],
  },
})
const BENCHMARK_GATE_ASSIGNMENTS = Object.freeze({
  mobile: benchmarkGate('mobile'),
  workstation_native_editor: benchmarkGate('workstation'),
  manual: benchmarkGate('general'),
})

// The per-feature offline evaluation. Async only because the consumer's
// schema import is lazy — no I/O happens here; the caller reads snapshots.
export async function evaluateShadowFeature({ featureKey, planText }) {
  if (planText == null) return missingResult(featureKey)
  const parsed = parseQaPlan(planText)
  const { included, excluded, fixtures } = partitionScenarios(planText, parsed.scenarios)
  const contract = buildExecutionContract({
    featureId: featureKey,
    planSha256: createHash('sha256').update(planText).digest('hex'),
    scenarios: included,
    fixtures,
    fixturesRequired: true,
    manualGates: BENCHMARK_GATE_ASSIGNMENTS,
  })
  const { validateExecutionContract } = await import('../../../scripts/lib/execution/executionContractSchema.mjs')
  const { ok, failures } = validateExecutionContract(contract)
  if (!ok) {
    return { ...missingResult(featureKey), snapshotPresent: true, sidecarFailures: failures, excluded }
  }
  const consumed = await consumeExecutionContract({ mode: 'shadow', contract, planBytes: planText })
  const view = buildV3ExecutionView(contract)
  const v3Manifest = buildV3Manifest(contract)
  const legacyManifest = buildManifest({ parsedPlan: parsed, objectsToCreate: null, policy: {}, contractVersion: 2 })
  const checkCampaigns = new Map()
  for (const check of v3Manifest.checks) {
    checkCampaigns.set(check.check_id, (checkCampaigns.get(check.check_id) ?? new Set()).add(check.campaign_id))
  }
  const canarySim = simulateCanaryGate(view)
  return {
    featureKey,
    snapshotPresent: true,
    sidecarValid: true,
    sidecarFailures: [],
    shadowExecute: consumed.execute,
    checksMapOnce: v3Manifest.checks.length === checkCampaigns.size
      && [...checkCampaigns.values()].every((campaigns) => campaigns.size === 1),
    canarySim,
    failClosed: {
      invalidSidecarCode: await consumptionCode({ mode: 'shadow', contract: { ...contract, execution_contract_schema_version: 99 }, planBytes: planText }),
      digestMismatchCode: await consumptionCode({ mode: 'shadow', contract, planBytes: `${planText}\ntampered` }),
    },
    metrics: computeAmplificationMetrics(view, canarySim.journal),
    excluded,
    legacy: { units: legacyManifest.execution_units.length, checks: legacyManifest.checks.length },
    v3: { units: view.units.length, checks: v3Manifest.checks.length, campaigns: contract.campaigns.length },
    // One row per campaign: the coordinate it is dispatched on, the route derived from it,
    // and whether that route gates the campaign. Cheap to carry and it is the only place an
    // offline replay can show whether a frozen plan's non-browser coordinates are routed
    // honestly — the BCIN-8194 defect, which this corpus turned out to share.
    routes: contract.campaigns.map((c) => ({
      surface: c.master.surface, route: c.route, status: c.status,
    })),
  }
}

const slug = (featureKey) => featureKey.toLowerCase().replace(/-/g, '')
const gate = (value, threshold, ok, unit) => ({ value, threshold, ok, unit })

// Pure: the fixed shadow-gate rows for every feature (never tuned per result).
export function buildShadowGates(entries) {
  return Object.fromEntries(entries.flatMap(({ featureKey, result }) => {
    const p = slug(featureKey)
    const sim = result.canarySim
    const metrics = result.metrics
    const canaryOk = sim != null && sim.mandatoryCanaries > 0 && sim.canariesRunnableBeforeMasterPass === 0
      && sim.activatedAllMandatory && sim.canaryRunnableAfterMasterPass && sim.masterFailActivatesCanary === false
    return Object.entries({
      [`${p}_snapshot_present`]: gate(result.snapshotPresent ? 'present' : 'missing-snapshot', 'committed frozen snapshot', result.snapshotPresent, 'bool'),
      [`${p}_sidecar_valid`]: gate(result.sidecarValid, 'supported schema valid', result.sidecarValid, 'bool'),
      [`${p}_shadow_keeps_legacy`]: gate(result.shadowExecute ?? 'n/a', '== legacy', result.shadowExecute === 'legacy', 'path'),
      [`${p}_checks_map_once`]: gate(result.checksMapOnce ?? 'n/a', 'every check -> exactly one campaign', result.checksMapOnce === true, 'bool'),
      [`${p}_canary_unlock_gated`]: gate(
        sim ? `before=${sim.canariesRunnableBeforeMasterPass} activated=${sim.activatedByMasterPass} onFail=${sim.masterFailActivatesCanary}` : 'n/a',
        'unlock only after simulated master pass', canaryOk, 'sim',
      ),
      [`${p}_invalid_sidecar_fails_closed`]: gate(result.failClosed.invalidSidecarCode ?? 'n/a', '== EXECUTION_CONTRACT_INVALID', result.failClosed.invalidSidecarCode === 'EXECUTION_CONTRACT_INVALID', 'code'),
      [`${p}_digest_mismatch_fails_closed`]: gate(result.failClosed.digestMismatchCode ?? 'n/a', '== EXECUTION_CONTRACT_DIGEST_MISMATCH', result.failClosed.digestMismatchCode === 'EXECUTION_CONTRACT_DIGEST_MISMATCH', 'code'),
      [`${p}_initial_amplification`]: gate(metrics?.initialAmplification ?? 'n/a', `<= ${AMPLIFICATION_GATES.initialMax}`, metrics != null && metrics.initialAmplification <= AMPLIFICATION_GATES.initialMax, 'ratio'),
      [`${p}_realized_amplification`]: gate(metrics?.realizedAmplification ?? 'n/a', `<= ${AMPLIFICATION_GATES.realizedMax}`, metrics != null && metrics.realizedAmplification <= AMPLIFICATION_GATES.realizedMax, 'ratio'),
      [`${p}_fixture_block_rates`]: gate(
        metrics ? `p0p1=${metrics.p0p1FixtureBlockRate} total=${metrics.totalFixtureBlockRate}` : 'n/a',
        `p0p1 == ${AMPLIFICATION_GATES.p0p1FixtureBlockMax}, total <= ${AMPLIFICATION_GATES.totalFixtureBlockMax}`,
        metrics != null && metrics.p0p1FixtureBlockRate === AMPLIFICATION_GATES.p0p1FixtureBlockMax
          && metrics.totalFixtureBlockRate <= AMPLIFICATION_GATES.totalFixtureBlockMax,
        'rate',
      ),
    })
  }))
}
