import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CONTRACT_SCHEMA_VERSION_V2 } from '../contract/schema.mjs'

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

function planInstructions(input, normalizationPath) {
  return [
    '', '## Whole plan normalization', '',
    `Read the whole plan at ${input.text_path}. Original source: ${input.original_path}. Frozen text SHA-256: ${input.text_sha256}.`,
    `4. \`${normalizationPath}\` — whole-plan normalization JSON. Follow ${join(dirname(TEMPLATE_PATH), 'plan-input.md')}.`,
    'Normalize the whole plan; metadata is optional enrichment and cannot narrow it. Use source_kind=plan for generic requirements. Preserve explicit case IDs, user selections, actions, expectations and source references. Never invent missing facts.',
    `Verified clarification digest: ${input.clarification_sha256 || 'none; use v2, omit clarification_sha256'}. Use only this persisted capability decision.`,
    `Optional enrichment: ${JSON.stringify(input.enrichment)}`, '',
  ].join('\n')
}

export function fillPlannerTask(options = {}) {
  const { planInput, qaRun, normalizationPath, template = PLANNER_TASK_TEMPLATE } = options
  const values = {
    ...options,
    schemaVersion: planInput?.contract_schema_version || options.contractSchemaVersion || CONTRACT_SCHEMA_VERSION_V2,
    revisionInputs: revisionInputsText(options),
  }
  const prompt = TOKENS.reduce(
    (text, [token, key]) => text.replaceAll(token, String(values[key] ?? '')),
    template,
  )
  if (planInput) return prompt + planInstructions(planInput, normalizationPath)
  if (!qaRun) return prompt
  return `${prompt}\n## Approved run input\n\nThe extract contains only approved, passed source cases. Each source_case contains the full detailed block, prerequisites, steps and expectations; test_objects contains the exact used-object rows and recipes. Author exactly these cases. Keep each source_case.id as its selected_cases id and its purpose and objects from the extract. Retain every source action in order, grouping consecutive setup actions through their next explicit source outcome as shown in requirements.steps; preserve prerequisites and every expectation. Do not infer object capabilities from names. Use the existing v2 contract; this input has no clarification sidecar.\n`
}
