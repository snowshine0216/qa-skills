// Task 6 Step 4: the Phase-7 I/O edge for qa_execution_contract.json. Loads
// the run's risk ledger / evidence state / frozen evidence inventory / spine /
// objects manifest, evaluates every promotion-refusal rule BEFORE anything is
// written, builds the sidecar via the pure builder, validates it against the
// current schema, and (at the caller's write point) persists it ATOMICALLY next to
// qa_plan_final.md. Handoff obligations wired here:
//   1. (Task 2) isFinalizationBlockedByGithubEvidence — Jira names
//      implementation changes + GitHub evidence `unavailable` refuses promotion.
//   2. (Task 4B) the priority-aware value-equivalence check runs with the
//      run's frozen evidence inventory — REUSING postValidatePhase5a's gate
//      machinery (buildFrozenEvidenceResolver + evaluateSpineFixtureGate),
//      never a duplicate (references/phase4b-contract.md "Value Equivalence
//      Enforcement").
// Legacy-inert: a run whose coverage ledger has no risk_vectors[] machinery
// skips emission entirely and promotes as before — but a sidecar that already
// EXISTS and is invalid (or has no risk machinery behind it) is a hard error,
// never a legacy-fallback signal.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { parseRiskLedgerJson } from '../risk/riskVectorContract.mjs'
import { parseDeferredCoverage } from '../risk/riskTraceabilityArtifact.mjs'
import { isFinalizationBlockedByGithubEvidence } from '../risk/evidenceStateContract.mjs'
import { loadCoverageSpine } from '../spine/coverageLedgerMapping.mjs'
import { buildFrozenEvidenceResolver, evaluateSpineFixtureGate } from '../postValidate/fixtureFeasibilityGate.mjs'
import { normalizeObjectsManifest } from './fixtureFeasibilityContract.mjs'
import { emitObjectsManifest } from '../objectsManifestEmitter.mjs'
import { traceMaterializedInput } from '../cli/materializedInputTrace.mjs'
import { parseQaPlan } from '../../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs'
import { buildExecutionContract } from './executionContractBuilder.mjs'
import { validateExecutionContract } from './executionContractSchema.mjs'
import { resolveObservableSubstitutions } from './observabilityContract.mjs'

export const EXECUTION_CONTRACT_FILENAME = 'qa_execution_contract.json'

// Pure: a parity-port feature whose capability matrix is required is legitimate
// grounds for the execution-contract sidecar even without a change-derived risk
// ledger. Its scenarios already carry the surface matrices the campaign model
// collapses to one master + canaries, and the parity capability matrix (captured
// in the spine) is the risk basis. Without this carve-out such a run is
// legacy-inert (no risk_vectors[] -> no sidecar), so the qa-browser-test consumer
// fans every Applies-to surface coordinate into a full master — the surface
// triplication this fix removes.
export function isParityCapabilityRun(spine) {
  return String(spine?.feature_type ?? '').trim() === 'parity-port'
    && String(spine?.capability_applicability ?? '').trim() === 'required'
}

// Pure: does the Jira artifact name implementation changes (PRs/commits) that
// GitHub evidence is expected to corroborate?
const IMPLEMENTATION_CHANGE_PATTERNS = [
  /github\.com\/[^\s)]+\/pull\/\d+/i,
  /\bpull requests?\b/i,
  /\bPR[\s#-]?\d+\b/,
  /\/commit\/[0-9a-f]{7,40}\b/i,
]
export function jiraNamesImplementationChanges(jiraText) {
  return IMPLEMENTATION_CHANGE_PATTERNS.some((re) => re.test(String(jiraText ?? '')))
}

// Hard error, never legacy fallback: an existing sidecar must validate; a
// sidecar with no risk machinery behind it would be digest-stale the moment
// promotion rewrites the plan, so it fails closed too.
async function readExistingSidecar(sidecarPath, hasRiskMachinery) {
  if (!(await fileExists(sidecarPath))) return null
  const existing = await readJson(sidecarPath, undefined)
  const { ok, failures } = validateExecutionContract(existing)
  if (!ok) {
    throw new Error(`phase-7 refuses promotion: existing ${EXECUTION_CONTRACT_FILENAME} is invalid — a present but invalid sidecar is a hard error, not a legacy-fallback signal (${failures.slice(0, 3).join('; ')})`)
  }
  if (!hasRiskMachinery) {
    throw new Error(`phase-7 refuses promotion: ${EXECUTION_CONTRACT_FILENAME} exists but the run has no risk machinery (coverage ledger emits no risk_vectors[]) — the sidecar would go stale and fail closed downstream; remove it or restore the risk artifacts`)
  }
  return existing
}

// Handoff obligation 1 (Task 2): read context/evidence_state_<KEY>.json.
async function assertGithubEvidenceUsable(runDir, featureId) {
  const contextDir = join(runDir, 'context')
  const evidenceState = await readJson(join(contextDir, `evidence_state_${featureId}.json`), null)
  const jiraPath = join(contextDir, `jira_issue_${featureId}.md`)
  const jiraText = (await fileExists(jiraPath)) ? await readFile(jiraPath, 'utf8') : ''
  const blocked = isFinalizationBlockedByGithubEvidence({
    jiraNamesImplementationChanges: jiraNamesImplementationChanges(jiraText),
    githubStatus: evidenceState?.sources?.github?.status ?? null,
  })
  if (blocked) {
    throw new Error(`phase-7 refuses promotion: Jira names implementation changes but GitHub evidence is unavailable (${evidenceState?.sources?.github?.failure_reason ?? 'no failure reason recorded'}) — P0/P1 finalization blocks until evidence collection succeeds or is legitimately empty`)
  }
}

// Handoff obligation 2 (Task 4B): the SAME priority-aware equivalence /
// feasibility / observability gate 5a enforces, re-run with the run's frozen
// evidence inventory at the promotion boundary.
async function assertEquivalenceResolved(runDir, featureId) {
  const spine = await loadCoverageSpine(runDir, featureId)
  if (!Array.isArray(spine?.dimensions) || spine.dimensions.length === 0) {
    return { substitutions: {}, escalations: {} }
  }
  const resolves = await buildFrozenEvidenceResolver(join(runDir, 'context'), featureId)
  const { failures } = evaluateSpineFixtureGate(spine, resolves)
  if (failures.length > 0) {
    throw new Error(`phase-7 refuses promotion: value-equivalence/feasibility gate failed against the run's frozen evidence inventory — ${failures.slice(0, 5).join('; ')}`)
  }
  return resolveObservableSubstitutions(spine, resolves)
}

// Reasons emitObjectsManifest returns when the PLAN ITSELF (not a classifier
// failure) says no fixtures are needed — the only signal that legitimizes a
// campaign's fixture_binding: 'none_required' rather than 'unbound'.
const NO_FIXTURES_NEEDED_RE = /no (additional )?fixtures required|no Pre-Requisites section/i

// Finding 1(a): resolve the SAME fixture manifest writeFinalizationCompanions
// eventually writes, but BUILD it here — in memory, before the plan/sidecar
// are written — so the contract builder sees real fixture bindings on the
// primary first-run path instead of a not-yet-emitted objects_to_create.json.
// Reuses emitObjectsManifest's own idempotency (existsSync-guarded): a resumed
// run (or a companion emission later in the same run) never re-dispatches.
// Returns fixturesRequired as a tri-state: true (Form A, fixtures declared),
// false (plan genuinely needs none — the ONLY state that licenses
// none_required), or null (ambiguous — a classifier failure — which fails
// closed to 'unbound' for any campaign lacking a resolved fixture name).
async function resolveObjectsManifest({ runDir, featureId, sourcePath, classifyFn }) {
  const objectsPath = join(runDir, 'objects_to_create.json')
  if (!sourcePath) {
    const manifest = await readJson(objectsPath, null)
    await traceMaterializedInput({ runDir, stage: 'phase7' }, objectsPath)
    return { manifest, fixturesRequired: null }
  }
  const result = await emitObjectsManifest({ planPath: sourcePath, outputPath: objectsPath, featureId, classifyFn })
  const fixturesRequired = result.written ? true : (NO_FIXTURES_NEEDED_RE.test(result.reason ?? '') ? false : null)
  const manifest = await readJson(objectsPath, null)
  await traceMaterializedInput({ runDir, stage: 'phase7' }, objectsPath)
  return { manifest, fixturesRequired }
}

// Build + validate the contract from the EXACT final-plan bytes about to be
// written. Returns null when the run is legacy-inert (no risk_vectors[]);
// throws on any refusal rule. Nothing is written here — the caller writes the
// plan first, then persists via writeExecutionContractSidecar. `sourcePath`
// (the pre-promotion draft, already on disk) and `classifyFn` (test injection)
// drive the fixture-manifest resolution below — see resolveObjectsManifest.
export async function prepareExecutionContract({ featureId, runDir, planText, sourcePath, classifyFn }) {
  const ledgerJson = await readJson(join(runDir, 'context', `coverage_ledger_${featureId}.json`), null)
  const parsed = parseRiskLedgerJson(ledgerJson || {})
  // A parity-capability run has valid execution-contract grounds even with no
  // risk_vectors[] — its scenarios drive the master/canary surface collapse.
  const parityRun = isParityCapabilityRun(await loadCoverageSpine(runDir, featureId))
  const hasMachinery = parsed.riskVectors !== null || parityRun
  const previous = await readExistingSidecar(join(runDir, EXECUTION_CONTRACT_FILENAME), hasMachinery)
  if (parsed.riskVectors === null && !parityRun) return null

  await assertGithubEvidenceUsable(runDir, featureId)
  const observablePlan = await assertEquivalenceResolved(runDir, featureId)

  const { manifest: rawManifest, fixturesRequired } = await resolveObjectsManifest({ runDir, featureId, sourcePath, classifyFn })
  const manifest = normalizeObjectsManifest(rawManifest)
  const manualGates = await readJson(join(runDir, 'context', `execution_gate_assignments_${featureId}.json`), {})
  const contract = buildExecutionContract({
    featureId,
    planSha256: createHash('sha256').update(String(planText)).digest('hex'),
    scenarios: parseQaPlan(String(planText)).scenarios,
    riskVectors: parsed.riskVectors ?? [],
    idMigrations: parsed.idMigrations,
    deferredCoverage: parseDeferredCoverage(ledgerJson),
    evidenceNamedCoordinates: parsed.coordinateUniverse.evidence_named,
    fixtures: manifest?.strategy_objects ?? [],
    prerequisites: [
      ...(manifest?.strategy_objects ?? []),
      ...(manifest?.environment_prerequisites ?? []),
    ],
    scenarioDependencies: manifest?.scenario_dependencies ?? [],
    fixturesRequired,
    manualGates: manualGates ?? {},
    observableSubstitutions: observablePlan.substitutions,
    observableEscalations: observablePlan.escalations,
    previous,
  })
  const { ok, failures } = validateExecutionContract(contract)
  if (!ok) {
    throw new Error(`phase-7 refuses promotion: execution contract failed schema v${contract.execution_contract_schema_version} validation — ${failures.join('; ')}`)
  }
  return contract
}

// I/O: atomic write next to qa_plan_final.md (crash-safe temp+fsync+rename).
export async function writeExecutionContractSidecar(runDir, contract) {
  const sidecarPath = join(runDir, EXECUTION_CONTRACT_FILENAME)
  await writeJsonAtomic(sidecarPath, contract)
  return sidecarPath
}
