import { readFileSync } from 'node:fs'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { createEvidenceReader } from '../../../../../lib/q4-workflow/review/integrity.mjs'
import { reviewFailure } from '../../../../../lib/q4-workflow/review/failure.mjs'
import * as operations from '../../../../../lib/q4-workflow/communication/workflow.mjs'
import { runSelfTest } from './selftest.mjs'

const commands = { draft: 'draftRiskCommunication', review: 'reviewCommunication', correct: 'correctCommunication',
  event: 'importCommunicationEvent', decision: 'recordConcernDecision', 'review-decision': 'reviewConcernDecision',
  reopen: 'reopenConcern', import: 'importCommunicationBundle', summary: 'summarizeConcernScope' }
function argumentsFor(argv) {
  const [operation, ...flags] = argv
  if (!['read', 'concern', 'timing', ...Object.keys(commands)].includes(operation) || flags.length % 2) throw new Error('INVALID_USAGE')
  const pairs = Array.from({ length: flags.length / 2 }, (_, i) => [flags[i * 2], flags[i * 2 + 1]])
  const allowed = ['--fixture-root', '--evidence-root',
    ...(['read', 'concern'].includes(operation) ? ['--id', '--revision', '--cutoff'] : operation === 'timing' ? ['--id', '--input', '--now'] : ['--input'])]
  if (pairs.some(([key, value]) => !allowed.includes(key) || !value || value.startsWith('--')) ||
    new Set(pairs.map(([key]) => key)).size !== pairs.length) throw new Error('INVALID_USAGE')
  const options = Object.fromEntries(pairs)
  if (!options[['read', 'concern'].includes(operation) ? '--id' : '--input'] ||
    (operation === 'timing' && !options['--id'])) throw new Error('INVALID_USAGE')
  return { operation, options }
}
function inputAt(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')) }
  catch (error) { throw new Error(error instanceof SyntaxError ? 'INVALID_INPUT' : 'INPUT_UNAVAILABLE') }
}
export async function runCommunicationCli(argv) {
  try {
    if (argv[0] === 'self-test') {
      if (argv.length !== 1) throw new Error('INVALID_USAGE')
      return await runSelfTest()
    }
    const { operation, options } = argumentsFor(argv)
    const dependencies = { store: createEvidenceStore({ fixtureRoot: options['--fixture-root'] }),
      evidenceReader: createEvidenceReader({ root: options['--evidence-root'] }),
      revision: options['--revision'], cutoff: options['--cutoff'], now: options['--now'] }
    if (operation === 'read') return await operations.readCommunication(options['--id'], dependencies)
    if (operation === 'concern') return await operations.readConcern(options['--id'], dependencies)
    const input = inputAt(options['--input'])
    if (operation === 'timing') {
      const result = await operations.assessCommunicationTiming(options['--id'], input, dependencies)
      return { apiVersion: 'q4-workflow/v1', exitCode: result.exitCode ?? 0, ...result }
    }
    return await operations[commands[operation]](input, dependencies)
  } catch (error) { return { ...reviewFailure(error), ...(error.message === 'INPUT_UNAVAILABLE' ? { exitCode: 2 } : {}) } }
}
