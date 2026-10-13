import { importEvidence } from '../../recovery/import.mjs'
import { recoveryFailure } from '../../recovery/failure.mjs'
import { validateSnapshot } from './contract.mjs'

export async function importCustomerCohorts(request, dependencies = {}) {
  try {
    if (request?.bundle?.kind !== 'customer-cohorts') throw new Error('INVALID_CONTRACT')
    validateSnapshot(request.bundle.snapshot)
    return await importEvidence(request, dependencies)
  } catch (error) { return recoveryFailure(error) }
}
