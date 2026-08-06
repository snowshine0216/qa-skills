import { join } from 'node:path'
import { ARTIFACT_IDENTITY_TOKEN, stagePromptContract } from './stagePromptContracts.mjs'

const INPUT_ROW_TEMPLATE = '- {{ABSOLUTE_INPUT_PATH}}{{#IF_FAMILY}} family:{{INPUT_FAMILY}}{{/IF_FAMILY}} sha256:{{INPUT_SHA256}}'
const OUTPUT_ROW_TEMPLATE = '- {{ABSOLUTE_OUTPUT_PATH}}'
const INPUT_BLOCK = `{{#EACH_INPUT}}\n${INPUT_ROW_TEMPLATE}\n{{/EACH_INPUT}}`
const OUTPUT_BLOCK = `{{#EACH_OUTPUT}}\n${OUTPUT_ROW_TEMPLATE}\n{{/EACH_OUTPUT}}`
const IDENTITY_FIELDS = Object.freeze([
  ['profile_id', '{{PROFILE_ID_JSON}}'],
  ['profile_revision', '{{PROFILE_REVISION_JSON}}'],
  ['cohort_generation', '{{COHORT_GENERATION_JSON}}'],
  ['profile_sha256', '{{PROFILE_SHA256_JSON}}'],
  ['trial_id', '{{TRIAL_ID_JSON}}'],
  ['sequence_index', '{{SEQUENCE_INDEX_JSON}}'],
  ['responsibility', '{{RESPONSIBILITY_JSON}}'],
])
const IDENTITY_TEMPLATE = `{${IDENTITY_FIELDS.map(([field, token]) => `${JSON.stringify(field)}:${token}`).join(',')}}`
const SOURCE_RESPONSIBILITIES = new Set([
  'coverage_spine', 'coverage_package', 'coverage_ledger', 'unified_audit', 'coverage_xf_audit',
])
const SOURCE_INTAKE = [
  'All listed source artifacts are required intake. Consume every listed source artifact and disposition its evidence in the declared outputs.',
  'Visually inspect every listed Figma PNG at its exact file path before dispositioning its evidence.',
].join('\n')

const outputContract = () => [
  'Write every mandatory output declared by the call manifest.',
  `Embed this exact identity in each JSON output as artifact_identity: ${ARTIFACT_IDENTITY_TOKEN}`,
  `Embed this exact first-line comment in each Markdown output: <!-- artifact_identity: ${ARTIFACT_IDENTITY_TOKEN} -->`,
  'No generated field can select or skip a call. Do not choose, request, or suggest another stage.',
].join('\n')

export function buildGenerationPromptTemplate({ basePrompt, responsibility, sequenceIndex, callBudget }) {
  if (typeof basePrompt !== 'string' || !basePrompt.trim()) throw new Error(`missing prompt: ${responsibility}`)
  return [
    basePrompt,
    `Pinned responsibility: ${responsibility} (${sequenceIndex + 1}/${callBudget}).`,
    `Read these exact absolute inputs:\n${INPUT_BLOCK}`,
    SOURCE_RESPONSIBILITIES.has(responsibility) ? SOURCE_INTAKE : null,
    `Write these exact absolute mandatory outputs:\n${OUTPUT_BLOCK}`,
    `Responsibility contract:\n${stagePromptContract(responsibility)}`,
    outputContract(),
  ].filter(Boolean).join('\n\n').replaceAll(ARTIFACT_IDENTITY_TOKEN, IDENTITY_TEMPLATE)
}

export function buildGenerationPromptTemplates(callSequence, prompts) {
  return Object.freeze(Object.fromEntries(callSequence.map((responsibility, sequenceIndex) => [
    responsibility,
    buildGenerationPromptTemplate({
      basePrompt: prompts?.[responsibility], responsibility, sequenceIndex, callBudget: callSequence.length,
    }),
  ])))
}

export function renderGenerationPrompt({ promptTemplate, manifest }) {
  const inputs = manifest.input_paths
    .map((row) => `- ${join(manifest.run_dir, row.path)}${row.family ? ` family:${row.family}` : ''} sha256:${row.sha256}`)
    .join('\n')
  const outputs = manifest.output_paths.map((path) => `- ${join(manifest.run_dir, path)}`).join('\n')
  const withRows = promptTemplate.replace(INPUT_BLOCK, inputs).replace(OUTPUT_BLOCK, outputs)
  return IDENTITY_FIELDS.reduce((rendered, [field, token]) => (
    rendered.replaceAll(token, JSON.stringify(manifest[field]) ?? 'null')
  ), withRows)
}

export function buildGenerationPrompt({ basePrompt, manifest }) {
  const promptTemplate = buildGenerationPromptTemplate({
    basePrompt, responsibility: manifest.responsibility,
    sequenceIndex: manifest.sequence_index, callBudget: manifest.call_budget,
  })
  return renderGenerationPrompt({ promptTemplate, manifest })
}
