import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CONTRACT_SCHEMA_VERSION } from '../contract/schema.mjs'

const TEMPLATE_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../references/planner-task.md',
)

export const PLANNER_TASK_TEMPLATE = readFileSync(TEMPLATE_PATH, 'utf8')

const TOKENS = Object.freeze([
  ['{{FEATURE}}', 'feature'],
  ['{{REQUEST_TEXT}}', 'requestText'],
  ['{{REQUEST_KIND}}', 'requestKind'],
  ['{{REQUEST_VALUE}}', 'requestValue'],
  ['{{QA_PLAN_PATH}}', 'qaPlanPath'],
  ['{{EXTRACT_PATH}}', 'extractPath'],
  ['{{CHECKOUT_ROOT}}', 'checkoutRoot'],
  ['{{INVENTORY_PATH}}', 'inventoryPath'],
  ['{{REUSE_EVIDENCE_PATH}}', 'reuseEvidencePath'],
  ['{{DRAFT_PATH}}', 'draftPath'],
  ['{{CONTRACT_SCHEMA_VERSION}}', 'schemaVersion'],
  ['{{AUTOMATION_REQUIREMENTS_PATH}}', 'requirementsPath'],
  ['{{REVISION_INPUTS}}', 'revisionInputs'],
])

function revisionInputsText({
  requirementsPath,
  priorContractPath,
  priorPlanPath,
  planFeedbackPath,
} = {}) {
  if (!priorContractPath && !planFeedbackPath) return ''
  return [
    '## Plan revision',
    '',
    'Operator feedback revises the plan; it does not approve it.',
    'The operator or feedback MAY add a requirement. Do not silently drop persisted source requirement ids.',
    '',
    'Read these revision inputs:',
    '',
    `- Current requirements at \`${requirementsPath ?? ''}\``,
    `- Prior contract at \`${priorContractPath ?? ''}\``,
    `- Prior projection at \`${priorPlanPath ?? ''}\``,
    `- Verbatim feedback at \`${planFeedbackPath ?? ''}\``,
    '',
    'Do not paste secrets. Do not add a password value.',
    '',
  ].join('\n')
}

export function fillPlannerTask({
  feature,
  requestText,
  requestKind,
  requestValue,
  qaPlanPath,
  extractPath,
  checkoutRoot,
  inventoryPath,
  reuseEvidencePath,
  draftPath,
  requirementsPath,
  priorContractPath,
  priorPlanPath,
  planFeedbackPath,
  template = PLANNER_TASK_TEMPLATE,
} = {}) {
  const values = {
    feature,
    requestText,
    requestKind,
    requestValue,
    qaPlanPath,
    extractPath,
    checkoutRoot,
    inventoryPath,
    reuseEvidencePath,
    draftPath,
    schemaVersion: CONTRACT_SCHEMA_VERSION,
    requirementsPath,
    revisionInputs: revisionInputsText({
      requirementsPath,
      priorContractPath,
      priorPlanPath,
      planFeedbackPath,
    }),
  }
  return TOKENS.reduce(
    (text, [token, key]) => text.replaceAll(token, String(values[key] ?? '')),
    template,
  )
}
