import { readFileSync } from 'node:fs'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { createEvidenceReader } from '../../../../../lib/q4-workflow/review/integrity.mjs'
import { reviewFailure } from '../../../../../lib/q4-workflow/review/failure.mjs'
import * as api from '../../../../../lib/q4-workflow/readiness/workflow/api.mjs'
import { parseOptions } from './options.mjs'

function readInput(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')) }
  catch (error) { if (error instanceof SyntaxError) throw new Error('INVALID_JSON_INPUT'); throw error }
}
export async function runReadinessCli(argv, { env = process.env } = {}) {
  try {
    const options = parseOptions(argv)
    const limits = { mode: 'offline', hypothetical: true, operationalProof: false, actualActivation: { state: 'unverified' } }
    if (options.operation === '--self-test') return { apiVersion: 'q4-workflow/v1', exitCode: 0, loaded: true, ...limits }
    if (options.operation === '--help') return { apiVersion: 'q4-workflow/v1', exitCode: 0, ...limits,
      usage: 'workflow-readiness <record|observation|event|import|read|detail|review|correct|export> --input <permitted JSON> [--main-root <primary>] [--evidence-root <retained evidence>] [--now <cutoff evaluation instant>]',
      fixturePolicy: '--fixture-root explicitly injects a temporary test store',
      limit: 'Records supplied declarations only; source access, actual start, benefits, campaigns and release require independent owning evidence' }
    const input = readInput(options['--input'])
    if (options.operation === 'export') return { ...api.exportReadiness(input), ...limits }
    const store = createEvidenceStore({ mainRoot: options['--main-root'], fixtureRoot: options['--fixture-root'], env })
    const dependencies = { store, evidenceReader: createEvidenceReader({ root: options['--evidence-root'] }),
      ...(options['--now'] ? { clock: () => options['--now'] } : {}) }
    const operation = ({ record: api.recordReadiness, observation: api.recordObservation, event: api.recordObservationEvent,
      import: api.importReadiness, read: api.readReadiness, detail: api.readReadiness, review: api.reviewReadiness, correct: api.correctReadiness })[options.operation]
    return await operation(input, dependencies)
  } catch (error) { return reviewFailure(error) }
}
