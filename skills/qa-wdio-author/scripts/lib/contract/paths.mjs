import { join } from 'node:path'

export function contractDraftPath(runDir) {
  return join(runDir, 'ledger', 'automation_contract.draft.json')
}

export function contractPath(runDir) {
  return join(runDir, 'ledger', 'automation_contract.json')
}

export function automationPlanPath(runDir) {
  return join(runDir, 'work', 'automation_plan.md')
}

export function headBranch({ feature, suiteSlug } = {}) {
  const slug = String(suiteSlug ?? '').trim()
  const key = String(feature ?? '').trim()
  if (!slug || !key) return null
  return `codex/${key.toLowerCase()}-${slug}`
}
