import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { createEvidenceReader } from '../../../../../lib/q4-workflow/review/integrity.mjs'
import { reviewFailure } from '../../../../../lib/q4-workflow/review/failure.mjs'
import { recordConcern, recordProgress, readRiskEvidence, reviewRiskEvidence, correctRiskEvidence, projectRisk } from '../../../../../lib/q4-workflow/risk/workflow.mjs'
const operations = ['concern', 'progress', 'review', 'correction', 'read', 'project']
function argumentsFor(argv) {
  const [operation, ...flags] = argv
  if (!operations.includes(operation) || flags.length % 2) throw new Error('INVALID_USAGE')
  const pairs = Array.from({ length: flags.length / 2 }, (_, index) => [flags[index * 2], flags[index * 2 + 1]])
  const allowed = ['--fixture-root', '--evidence-root', ...(['read', 'project'].includes(operation) ?
    ['--id', '--cutoff', '--revision', ...(operation === 'project' ? ['--now'] : [])] : ['--input'])]
  if (pairs.some(([key, value]) => !allowed.includes(key) || !value || value.startsWith('--')) ||
    new Set(pairs.map(([key]) => key)).size !== pairs.length) throw new Error('INVALID_USAGE')
  const options = Object.fromEntries(pairs)
  if (!options[['read', 'project'].includes(operation) ? '--id' : '--input'] || (operation === 'project' && !options['--now'])) throw new Error('INVALID_USAGE')
  return { operation, options }
}
function readInput(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')) }
  catch (error) { throw new Error(error instanceof SyntaxError ? 'INVALID_INPUT' : 'MISSING_DEPENDENCY') }
}
export async function runRiskProgressCli(argv) {
  if (argv.length === 1 && ['--help', '--self-test'].includes(argv[0])) return {
    apiVersion: 'q4-workflow/v1', exitCode: 0, operations, manual: true,
    selfTest: { status: 'passed', scope: 'Module loading and public operation availability' },
    gaps: ['No actual source, principal, calendar or operational readiness checked'] }
  try {
    const { operation, options } = argumentsFor(argv)
    const dependencies = { store: createEvidenceStore({ fixtureRoot: options['--fixture-root'] ? join(options['--fixture-root'], 'records') : undefined }),
      evidenceReader: createEvidenceReader({ root: options['--evidence-root'] }) }
    const reads = { ...dependencies, cutoff: options['--cutoff'], revision: options['--revision'] }
    if (operation === 'read') return await readRiskEvidence(options['--id'], reads)
    if (operation === 'project') return await projectRisk(options['--id'], { ...reads, now: options['--now'] })
    const input = readInput(options['--input'])
    return await ({ concern: recordConcern, progress: recordProgress, review: reviewRiskEvidence, correction: correctRiskEvidence })[operation](input, dependencies)
  } catch (error) { return reviewFailure(error) }
}
