import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { createEvidenceReader } from '../../../../../../lib/q4-workflow/review/integrity.mjs'
import { readReviewedEvidence, reviewExactRevision } from '../../../../../../lib/q4-workflow/review/workflow.mjs'
import { appendEvidenceCorrection } from '../../../../../../lib/q4-workflow/review/correction.mjs'
import { reviewFailure } from '../../../../../../lib/q4-workflow/review/failure.mjs'
import { normalizeFcCorrection, hasConfirmedProof } from './correction.mjs'

function parseArguments(argv) {
  const [operation, ...flags] = argv
  if (!['read', 'review', 'correction'].includes(operation) || flags.length % 2) throw new Error('INVALID_USAGE')
  const pairs = Array.from({ length: flags.length / 2 }, (_, index) => [flags[index * 2], flags[index * 2 + 1]])
  const allowed = operation === 'read' ? ['--id', '--revision', '--cutoff', '--fixture-root', '--evidence-root'] :
    ['--input', '--fixture-root', '--evidence-root']
  if (pairs.some(([key, value]) => !allowed.includes(key) || !value || value.startsWith('--')) ||
    new Set(pairs.map(([key]) => key)).size !== pairs.length) throw new Error('INVALID_USAGE')
  const options = Object.fromEntries(pairs)
  if (!options[operation === 'read' ? '--id' : '--input']) throw new Error('INVALID_USAGE')
  return { operation, options }
}

function readInput(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')) }
  catch (error) { throw new Error(error instanceof SyntaxError ? 'INVALID_INPUT' : 'INPUT_UNAVAILABLE') }
}

export async function runReviewCli(argv) {
  try {
    const { operation, options } = parseArguments(argv)
    const input = operation === 'read' ? null : readInput(options['--input'])
    const dependencies = { store: createEvidenceStore({ fixtureRoot: options['--fixture-root'] ? join(options['--fixture-root'], 'records') : undefined }),
      evidenceReader: createEvidenceReader({ root: options['--evidence-root'] }), normalizeCorrection: normalizeFcCorrection, confirmationPolicy: hasConfirmedProof }
    if (operation === 'read') return await readReviewedEvidence(options['--id'], { ...dependencies, revision: options['--revision'], cutoff: options['--cutoff'] })
    if (operation === 'review') return await reviewExactRevision(input, dependencies)
    return await appendEvidenceCorrection(input, dependencies)
  } catch (error) {
    return { ...reviewFailure(error), ...(error.message === 'INPUT_UNAVAILABLE' ? { exitCode: 2 } : {}) }
  }
}
