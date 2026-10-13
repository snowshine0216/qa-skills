import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { createEvidenceReader } from '../../../../../../lib/q4-workflow/review/integrity.mjs'
import { recoveryFailure } from '../../../../../../lib/q4-workflow/recovery/failure.mjs'
import { importCustomerCohorts } from '../../../../../../lib/q4-workflow/customer-cohorts/workflow/import.mjs'
import { readCustomerCohorts } from '../../../../../../lib/q4-workflow/customer-cohorts/workflow/read.mjs'
import { reviewCustomerCohorts } from '../../../../../../lib/q4-workflow/customer-cohorts/workflow/review.mjs'
import { correctCustomerCohorts } from '../../../../../../lib/q4-workflow/customer-cohorts/workflow/correction.mjs'
import { parseArguments } from './arguments.mjs'
import { readInput } from './input.mjs'
import { runSelfTest } from './selftest.mjs'

export async function runCustomerCohortsCli(argv) {
  try {
    const { operation, options } = parseArguments(argv)
    if (operation === 'self-test') return await runSelfTest()
    const input = options['--input'] ? readInput(options['--input']) : null
    const dependencies = { store: createEvidenceStore(options['--fixture-root'] ? { fixtureRoot: join(options['--fixture-root'], 'records') } : {}),
      evidenceReader: createEvidenceReader({ root: options['--evidence-root'] }),
      ...(options['--revision'] ? { revision: options['--revision'] } : {}),
      ...(options['--cutoff'] ? { cutoff: options['--cutoff'] } : {}),
      cutoffs: { ...(options['--q3-cutoff'] ? { Q3: options['--q3-cutoff'] } : {}),
        ...(options['--q4-cutoff'] ? { Q4: options['--q4-cutoff'] } : {}) } }
    if (operation === 'import') return await importCustomerCohorts(input, dependencies)
    if (operation === 'review') return await reviewCustomerCohorts(input, dependencies)
    if (operation === 'correction') return await correctCustomerCohorts(input, dependencies)
    return await readCustomerCohorts(options['--id'], dependencies)
  } catch (error) {
    return error.message === 'INPUT_UNAVAILABLE' ? { ...recoveryFailure(new Error('MISSING_DEPENDENCY')), error: 'INPUT_UNAVAILABLE' } : recoveryFailure(error)
  }
}
