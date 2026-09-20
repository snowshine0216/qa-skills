import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { verifySpineCoverageReceipt } from './spineCoverageReceipt.mjs'
import { validatePlanSpineCoverage } from './planSpineCoverage.mjs'

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const readJsonBytes = async (path) => {
  const bytes = await readFile(path, 'utf8')
  return { bytes, value: JSON.parse(bytes) }
}

export async function assertCurrentPlanSpineCoverage({ runDir, planPath, planText, mappingPath = join(runDir, 'spine_mapping.json') }) {
  const context = join(runDir, 'context')
  const [planBytes, mapping, spine, ledger, bindings, receipt] = await Promise.all([
    planText === undefined ? readFile(planPath, 'utf8') : Promise.resolve(String(planText)), readJsonBytes(mappingPath), readJsonBytes(join(runDir, 'coverage_spine.json')),
    readJsonBytes(join(context, 'spine_source_obligations.json')), readJsonBytes(join(context, 'spine_obligation_bindings.json')),
    readJsonBytes(join(context, 'spine_coverage_receipt.json')),
  ])
  const receiptCheck = await verifySpineCoverageReceipt({ receipt: receipt.value, packetRoot: runDir, expectedFeatureId: spine.value.feature_key })
  const proof = validatePlanSpineCoverage({ planText: planBytes, spine: spine.value, mapping: mapping.value, obligationLedger: ledger.value, bindings: bindings.value, receipt: receipt.value })
  const result = { schema: 'qpo-plan-spine-coverage/v1', plan_sha256: hash(planBytes), mapping_sha256: hash(mapping.bytes), spine_receipt_sha256: hash(receipt.bytes), status: receiptCheck.ok ? proof.status : 'stale', rows: proof.rows, failures: [...receiptCheck.failures, ...proof.failures] }
  await writeJsonAtomic(join(context, 'plan_spine_coverage.json'), result)
  if (result.status !== 'pass') throw new Error(`PLAN_SPINE_COVERAGE_INVALID: ${result.failures.join('; ')}`)
  return result
}
