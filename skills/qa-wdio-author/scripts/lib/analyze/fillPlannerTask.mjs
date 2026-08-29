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
  ['{{DRAFT_PATH}}', 'draftPath'],
  ['{{CONTRACT_SCHEMA_VERSION}}', 'schemaVersion'],
])

export function fillPlannerTask({
  feature,
  requestText,
  requestKind,
  requestValue,
  qaPlanPath,
  extractPath,
  checkoutRoot,
  inventoryPath,
  draftPath,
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
    draftPath,
    schemaVersion: CONTRACT_SCHEMA_VERSION,
  }
  return TOKENS.reduce(
    (text, [token, key]) => text.replaceAll(token, String(values[key] ?? '')),
    template,
  )
}
