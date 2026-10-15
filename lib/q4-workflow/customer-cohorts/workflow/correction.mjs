import { appendEvidenceCorrection } from '../../review/correction.mjs'
import { validateCorrection } from '../../review/contract.mjs'
import { recoveryFailure } from '../../recovery/failure.mjs'
import { readCustomerCohorts } from './read.mjs'
import { validateSnapshot } from './contract.mjs'

export async function correctCustomerCohorts(request, dependencies = {}) {
  try {
    validateCorrection(request)
    const current = await readCustomerCohorts(request.id, dependencies)
    if (current.exitCode !== 0) return current
    return await appendEvidenceCorrection(request, { ...dependencies,
      normalizeCorrection: (_previous, candidate) => validateSnapshot(candidate) })
  } catch (error) { return recoveryFailure(error) }
}
