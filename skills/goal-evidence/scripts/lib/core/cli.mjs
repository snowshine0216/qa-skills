import { readFileSync } from 'node:fs'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { createEvidenceReader } from '../../../../../lib/q4-workflow/review/integrity.mjs'
import { exportEvidence } from '../../../../../lib/q4-workflow/recovery/export.mjs'
import { reviewFailure } from '../../../../../lib/q4-workflow/review/failure.mjs'
import { importGoalEvidence, readGoalEvidence, reviewGoalEvidence, correctGoalEvidence } from '../../../../../lib/q4-workflow/goals/api.mjs'
import { validateImport } from '../../../../../lib/q4-workflow/goals/contract.mjs'
import { GOALS } from '../../../../../lib/q4-workflow/goals/catalog.mjs'
import { parseOptions } from './options.mjs'

function readInput(path) {
  const bytes = readFileSync(path, 'utf8')
  try { return JSON.parse(bytes) } catch { throw new Error('INVALID_JSON_INPUT') }
}
export async function runGoalEvidenceCli(argv, { env = process.env } = {}) {
  try {
    const options = parseOptions(argv)
    if (options.operation === '--self-test') return { apiVersion: 'q4-workflow/v1', exitCode: 0, loaded: true,
      goals: GOALS.map(([, name]) => name), operationalProof: false }
    if (options.operation === '--help') return { apiVersion: 'q4-workflow/v1', exitCode: 0,
      usage: 'goal-evidence <import|read|detail|review|correct|export> --input <JSON> [--main-root <primary>] [--evidence-root <permitted retained source root>]',
      fixturePolicy: '--fixture-root is an explicitly injected temporary test store',
      limit: 'Source declarations and exact reviews do not establish attainment, live access or campaign benefit' }
    const input = readInput(options['--input'])
    if (options.operation === 'export') { validateImport(input); return exportEvidence(input) }
    const store = createEvidenceStore({ mainRoot: options['--main-root'], fixtureRoot: options['--fixture-root'], env })
    const evidenceReader = createEvidenceReader({ root: options['--evidence-root'] })
    const dependencies = { store, evidenceReader }
    if (options.operation === 'import') return importGoalEvidence(input, dependencies)
    if (['read', 'detail'].includes(options.operation)) return readGoalEvidence(input, dependencies)
    if (options.operation === 'review') return reviewGoalEvidence(input, dependencies)
    return correctGoalEvidence(input, dependencies)
  } catch (error) { return reviewFailure(error) }
}
