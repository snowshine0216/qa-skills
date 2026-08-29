import { join } from 'node:path'
import { planDigest } from '../plan/planDigest.mjs'
import { canonicalJson } from './canonicalize.mjs'

export function contractDraftPath(runDir) {
  return join(runDir, 'ledger', 'automation_contract.draft.json')
}

export function contractPath(runDir) {
  return join(runDir, 'ledger', 'automation_contract.json')
}

export function automationPlanPath(runDir) {
  return join(runDir, 'work', 'automation_plan.md')
}

export function sourceInventoryPath(runDir) {
  return join(runDir, 'context', 'source_inventory.json')
}

export function e2eSuggestionsExtractPath(runDir) {
  return join(runDir, 'context', 'e2e_coverage_suggestions.json')
}

export function bindRequirementsPath(runDir) {
  return join(runDir, 'ledger', 'bind_requirements.json')
}

export function headBranch({ feature, suiteSlug } = {}) {
  const slug = String(suiteSlug ?? '').trim()
  const key = String(feature ?? '').trim()
  if (!slug || !key) return null
  return `codex/${key.toLowerCase()}-${slug}`
}

export function canonicalContractJson(contract) {
  return canonicalJson(contract)
}

export function contractDigest(contract) {
  return planDigest(canonicalContractJson(contract))
}
