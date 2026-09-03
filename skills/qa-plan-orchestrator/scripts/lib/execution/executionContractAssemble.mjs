import { createHash } from 'node:crypto'
import { parseDeferredCoverage } from '../risk/riskTraceabilityArtifact.mjs'
import { executionScenariosFromPlan } from './executionPlanProjection.mjs'
import { buildExecutionContract } from './executionContractBuilder.mjs'
import { validateExecutionContract } from './executionContractSchema.mjs'

export function assembleExecutionContractArgs({
  featureId, planText, parsed, ledgerJson, manifest, fixturesRequired,
  dependencyClassification, manualGates, observablePlan, previous,
  clarification_sha256, coverings,
}) {
  return {
    featureId,
    planSha256: createHash('sha256').update(String(planText)).digest('hex'),
    scenarios: executionScenariosFromPlan(planText),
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
    dependencyClassification,
    manualGates: manualGates ?? {},
    observableSubstitutions: observablePlan.substitutions,
    observableEscalations: observablePlan.escalations,
    previous,
    clarification_sha256,
    coverings,
  }
}

export function buildValidatedExecutionContract(args) {
  const contract = buildExecutionContract(args)
  const { ok, failures } = validateExecutionContract(contract)
  if (!ok) {
    throw new Error(
      `phase-7 refuses promotion: execution contract failed schema v${contract.execution_contract_schema_version} validation — ${failures.join('; ')}`,
    )
  }
  return contract
}
