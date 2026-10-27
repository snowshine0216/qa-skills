import { acceptPlanNormalization } from './planNormalization.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import {
  automationRequirementsPath,
  contractDraftPath,
  contractPath,
  e2eSuggestionsExtractPath,
} from '../contract/paths.mjs'
import { CONTRACT_SCHEMA_VERSION_V1, CONTRACT_SCHEMA_VERSION_V3 } from '../contract/schema.mjs'
import { matchSelectedCases } from '../inputs/e2eSuggestions.mjs'
import { retainedSourceRequirements } from '../inputs/automationRequirements.mjs'
import { reconcileCoverage } from '../coverage/reconcileCoverage.mjs'
import { validateContract } from '../contract/validate.mjs'
import { claimKeyExpectedResult } from '../contract/validateClaimKeyExpected.mjs'

async function v1Promotion(runDir, contract) {
  const extract = await readJson(e2eSuggestionsExtractPath(runDir), null)
  return matchSelectedCases(extract, contract.selected_cases)
}

function v2Promotion(source, contract) {
  const retained = retainedSourceRequirements(source, contract.requirements)
  if (!retained.ok) return retained
  return reconcileCoverage({
    requirements: contract.requirements,
    coverage_map: contract.coverage_map,
    selected_cases: contract.selected_cases,
  })
}

function v3Promotion(source, contract) {
  const retained = retainedSourceRequirements(source, contract.requirements)
  if (!retained.ok) return retained
  const expectedEq = claimKeyExpectedResult(source?.clarification_requirements || source?.requirements, contract.selected_cases)
  if (!expectedEq.ok) return expectedEq
  return reconcileCoverage({
    requirements: contract.requirements,
    coverage_map: contract.coverage_map,
    selected_cases: contract.selected_cases,
  })
}

export async function promoteDraft({ runDir, feature }) {
  const draft = await readJson(contractDraftPath(runDir), null)
  const normalized = await acceptPlanNormalization(runDir, draft)
  if (!normalized.ok) return normalized
  const result = validateContract(draft, { feature })
  if (!result.ok) return result
  const source = normalized.source || (result.value.version === CONTRACT_SCHEMA_VERSION_V1
    ? null : await readJson(automationRequirementsPath(runDir), null))
  const matched = result.value.version === CONTRACT_SCHEMA_VERSION_V1
    ? await v1Promotion(runDir, result.value)
    : result.value.version === CONTRACT_SCHEMA_VERSION_V3
      ? v3Promotion(source, result.value)
      : v2Promotion(source, result.value)
  if (!matched.ok) return matched
  await writeJsonAtomic(contractPath(runDir), result.value)
  if (normalized.source) await writeJsonAtomic(automationRequirementsPath(runDir), normalized.source)
  return result
}
