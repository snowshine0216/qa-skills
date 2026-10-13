import { readReviewedEvidence } from '../../review/workflow.mjs'
import { recoveryFailure } from '../../recovery/failure.mjs'
import { projectCustomerCohorts } from '../projection/project.mjs'
import { validateSnapshot } from './contract.mjs'
import { readSecondaryWorks } from './secondary.mjs'

export async function readCustomerCohorts(id, dependencies = {}) {
  try {
    const read = await readReviewedEvidence(id, dependencies)
    if (read.exitCode !== 0) return read
    validateSnapshot(read.snapshot)
    const secondaryWorks = await readSecondaryWorks(read.snapshot, dependencies)
    return { ...read, projection: projectCustomerCohorts(read.snapshot, dependencies.cutoffs, read, secondaryWorks) }
  } catch (error) { return recoveryFailure(error) }
}
