// Substitute contract tokens into the committed implementer-task template.
// The substitution is pure; the default template is loaded once from references/.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { contractHasCoverageLedger } from '../contract/schema.mjs'
import { approvedPathAllowlist } from './approvedPaths.mjs'

const TEMPLATE_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../references/implementer-task.md',
)

export const IMPLEMENTER_TASK_TEMPLATE = readFileSync(TEMPLATE_PATH, 'utf8')

function listed(value) {
  return Array.isArray(value) ? value : []
}

function formatPermittedPaths(contract) {
  return approvedPathAllowlist(contract).join('\n')
}

function formatSelectedCases(contract) {
  if (contractHasCoverageLedger(contract?.version)) {
    return JSON.stringify({
      selected_cases: listed(contract.selected_cases),
      coverage_map: listed(contract.coverage_map),
    }, null, 2)
  }
  return listed(contract?.selected_cases)
    .map((item) => {
      const objects = Array.isArray(item?.objects) && item.objects.length > 0
        ? item.objects.join(', ')
        : 'none'
      return [item?.id, item?.purpose, objects, item?.spec_path]
        .map((part) => String(part ?? '').trim())
        .join(' | ')
    })
    .join('\n')
}

function formatUserRoles(contract) {
  return listed(contract?.user_roles)
    .map((item) => `${item?.role ?? ''} ${item?.username ?? ''}`.trim())
    .join('\n')
}

const TOKENS = Object.freeze([
  ['{{WORKTREE}}', 'worktreePath'],
  ['{{FEATURE}}', 'feature'],
  ['{{MODE}}', 'mode'],
  ['{{SUITE_SLUG}}', 'suiteSlug'],
  ['{{CONTRACT_PATH}}', 'contractPath'],
  ['{{QA_PLAN_PATH}}', 'qaPlanPath'],
  ['{{INVENTORY_PATH}}', 'inventoryPath'],
  ['{{REUSE_EVIDENCE_PATH}}', 'reuseEvidencePath'],
  ['{{PERMITTED_PATHS}}', 'permittedPaths'],
  ['{{SELECTED_CASES}}', 'selectedCases'],
  ['{{USER_ROLES}}', 'userRoles'],
  ['{{RECEIPT_PATH}}', 'receiptPath'],
  ['{{COVERAGE_RECEIPT_PATH}}', 'coverageReceiptPath'],
  ['{{BIND_MAP_PATH}}', 'bindMapPath'],
])

export function fillImplementerTask({
  worktreePath,
  feature,
  contract,
  qaPlanPath,
  inventoryPath,
  reuseEvidencePath,
  contractPath,
  receiptPath,
  coverageReceiptPath,
  bindMapPath,
  template = IMPLEMENTER_TASK_TEMPLATE,
} = {}) {
  const values = {
    worktreePath,
    feature,
    mode: contract?.mode,
    suiteSlug: contract?.suite_slug,
    contractPath,
    qaPlanPath,
    inventoryPath,
    reuseEvidencePath,
    permittedPaths: formatPermittedPaths(contract),
    selectedCases: formatSelectedCases(contract),
    userRoles: formatUserRoles(contract),
    receiptPath,
    coverageReceiptPath,
    bindMapPath,
  }
  return TOKENS.reduce(
    (text, [token, key]) => text.replaceAll(token, String(values[key] ?? '')),
    template,
  )
}
