import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { loadVerifiedSpineProjectionInputs } from './spineProjectionIo.mjs'
import { validatePlanSpineCoverage } from './planSpineCoverage.mjs'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')

export async function assertCurrentPlanSpineCoverage({ runDir, planPath, planText, mappingPath = join(runDir, 'spine_mapping.json'), includeStrictProof = false }) {
  const [planBytes, mappingBytes, input] = await Promise.all([
    planText === undefined ? readFile(planPath, 'utf8') : Promise.resolve(String(planText)),
    readFile(mappingPath, 'utf8'), loadVerifiedSpineProjectionInputs({ runDir, strict: true }),
  ])
  const proof = validatePlanSpineCoverage({ ...input, planText: planBytes, mapping: JSON.parse(mappingBytes) })
  const result = { schema: 'qpo-plan-spine-coverage/v1', plan_sha256: hash(planBytes), mapping_sha256: hash(mappingBytes),
    spine_receipt_sha256: hash(input.receiptBytes), status: proof.status, rows: proof.rows, failures: proof.failures }
  await writeJsonAtomic(join(runDir, 'context/plan_spine_coverage.json'), result)
  if (result.status !== 'pass') throw new Error(`PLAN_SPINE_COVERAGE_INVALID: ${result.failures.join('; ')}`)
  return includeStrictProof ? { ...result, strictProof: proof } : result
}
