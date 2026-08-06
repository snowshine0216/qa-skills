import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { validateManifestInputs } from './manifestContract.mjs'
import { readJson, sha256 } from './runContext.mjs'
import {
  conservativeSemanticJoin, extractReferenceRows, randomizeReferences,
  validateDistinctSeeds, validateEvaluatorOutput,
} from './semanticEvaluation.mjs'

const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const readOptionalJson = (path) => readJson(path).catch(() => null)
const RECEIPT_FIELDS = Object.freeze([
  'agent_name', 'model_id', 'reasoning_effort', 'randomized_order_seed',
  'evaluator_prompt_sha256', 'evaluator_rubric_sha256', 'evaluation_bundle_sha256',
  'candidate_sha256', 'reference_sha256', 'rendered_prompt_sha256',
  'staging_workspace_path', 'staging_output_path', 'final_output_path',
  'staging_output_sha256', 'output_sha256',
])
const BOUND_FIELDS = new Set(RECEIPT_FIELDS.filter((field) => ![
  'model_id', 'reasoning_effort', 'staging_output_sha256', 'output_sha256',
].includes(field)))

async function verifyOne(runDir, completion, index, references) {
  const expected = `evaluator-${index + 1}`
  const violations = completion.evaluator === expected ? [] : [`evaluation order mismatch: expected ${expected}`]
  const [receipt, manifest] = await Promise.all([
    readOptionalJson(join(runDir, completion.receipt_path)),
    readOptionalJson(join(runDir, `semantic-${index + 1}.manifest.json`)),
  ])
  if (receipt?.status !== 'accepted') violations.push(`missing accepted evaluation receipt: ${expected}`)
  if (!manifest) return { violations: [...violations, `missing evaluation manifest: ${expected}`], receipt, output: null }
  const output = await readOptionalJson(join(runDir, manifest.output_path))
  if (!output) violations.push(`${expected} output is missing or malformed`)
  else violations.push(...validateEvaluatorOutput(output, randomizeReferences(references, manifest.randomized_order_seed)).violations.map((row) => `${expected}: ${row}`))
  violations.push(...(await validateManifestInputs(runDir, manifest)).map((row) => `${expected}: ${row}`))
  for (const field of RECEIPT_FIELDS) if (!receipt?.[field]) violations.push(`${expected} receipt is missing ${field}`)
  for (const field of BOUND_FIELDS) if (manifest[field] !== receipt?.[field]) violations.push(`${expected} receipt ${field} mismatch`)
  if (manifest.output_path !== manifest.final_output_path) violations.push(`${expected} final output path mismatch`)
  if (receipt?.staging_output_sha256 !== receipt?.output_sha256) violations.push(`${expected} staging output digest mismatch`)
  const promptBytes = await readFile(join(runDir, manifest.prompt_path)).catch(() => null)
  if (!promptBytes || sha256(promptBytes) !== manifest.rendered_prompt_sha256) violations.push(`${expected} rendered prompt digest mismatch`)
  const outputBytes = await readFile(join(runDir, manifest.output_path)).catch(() => null)
  if (!outputBytes || sha256(outputBytes) !== receipt?.output_sha256) violations.push(`${expected} output digest mismatch`)
  const usage = await readOptionalJson(join(runDir, receipt?.usage_sidecar_path ?? ''))
  if (!['exact', 'estimated'].includes(usage?.source)) violations.push(`${expected} usage sidecar is missing or unmeasurable`)
  return { violations, receipt, output }
}

async function verifyComparison(runDir, outputs, references) {
  if (outputs.length !== 2 || outputs.some((output) => !output)) return { violations: ['semantic comparison cannot be recomputed'], comparison: null }
  const result = conservativeSemanticJoin(outputs[0].verdicts, outputs[1].verdicts, references)
  const comparison = { semantic_comparison_schema_version: 1, ...result }
  const [persisted, receipt, bytes] = await Promise.all([
    readOptionalJson(join(runDir, 'semantic_comparison.json')),
    readOptionalJson(join(runDir, 'semantic_comparison_receipt.json')),
    readFile(join(runDir, 'semantic_comparison.json')).catch(() => null),
  ])
  const violations = same(persisted, comparison) ? [] : ['semantic comparison does not match evaluator outputs']
  if (receipt?.semantic_comparison_receipt_schema_version !== 1) violations.push('semantic comparison receipt schema mismatch')
  if (!receipt || receipt.comparison_sha256 !== (bytes && sha256(bytes))) violations.push('semantic comparison receipt digest mismatch')
  if (receipt?.reference_sha256 !== sha256(await readFile(join(runDir, 'semantic-reference-v4-control.md')))) violations.push('semantic comparison reference binding mismatch')
  for (const [index, output] of outputs.entries()) {
    const outputBytes = await readFile(join(runDir, `semantic-${index + 1}.output.json`)).catch(() => null)
    if (!outputBytes || receipt?.[`evaluator_${index + 1}_output_sha256`] !== sha256(outputBytes)) violations.push(`semantic comparison evaluator-${index + 1} binding mismatch`)
  }
  return { violations, comparison }
}

export async function verifyEvaluations(runDir, task) {
  const control = await readFile(join(runDir, 'semantic-reference-v4-control.md'), 'utf8').catch(() => '')
  const references = extractReferenceRows(control)
  const rows = await Promise.all((task.evaluations_completed ?? []).map((completion, index) => verifyOne(runDir, completion, index, references)))
  const receipts = rows.map((row) => row.receipt).filter(Boolean)
  const violations = rows.flatMap((row) => row.violations)
  violations.push(...validateDistinctSeeds(receipts.map((receipt) => receipt.randomized_order_seed)))
  if (new Set(receipts.map((receipt) => receipt.evaluation_bundle_sha256)).size > 1) violations.push('evaluation bundle identity mismatch')
  const compared = await verifyComparison(runDir, rows.map((row) => row.output), references)
  return { violations: [...violations, ...compared.violations], comparison: compared.comparison }
}
