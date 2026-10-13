import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { createEvidenceReader } from '../../../../../lib/q4-workflow/review/integrity.mjs'
import { reviewFailure } from '../../../../../lib/q4-workflow/review/failure.mjs'
import { readCheckin, runCheckin, continueCheckin } from '../../../../../lib/q4-workflow/checkins/workflow.mjs'

function parseArguments(argv) {
  const [operation, ...flags] = argv
  if (!['start', 'continue', 'read'].includes(operation) || flags.length % 2) throw new Error('INVALID_USAGE')
  const pairs = Array.from({ length: flags.length / 2 }, (_, index) => [flags[index * 2], flags[index * 2 + 1]])
  const allowed = operation === 'read' ? ['--id', '--revision', '--fixture-root'] : ['--input', '--fixture-root', '--evidence-root', '--now']
  if (pairs.some(([key, value]) => !allowed.includes(key) || !value || value.startsWith('--')) ||
    new Set(pairs.map(([key]) => key)).size !== pairs.length) throw new Error('INVALID_USAGE')
  const options = Object.fromEntries(pairs)
  if (!Object.hasOwn(options, operation === 'read' ? '--id' : '--input')) throw new Error('INVALID_USAGE')
  return { operation, options }
}
export async function runCheckinCli(argv) {
  try {
    const { operation, options } = parseArguments(argv)
    const store = createEvidenceStore({ fixtureRoot: options['--fixture-root'] ? join(options['--fixture-root'], 'records') : undefined })
    if (operation === 'read') return await readCheckin(options['--id'], { store, revision: options['--revision'] })
    const input = JSON.parse(readFileSync(options['--input'], 'utf8'))
    const dependencies = { store, evidenceReader: createEvidenceReader({ root: options['--evidence-root'] }),
      clock: () => options['--now'] ?? new Date().toISOString() }
    return operation === 'start' ? await runCheckin(input, dependencies) : await continueCheckin(input, dependencies)
  } catch (error) { return reviewFailure(error instanceof SyntaxError ? new Error('INVALID_INPUT') : error) }
}
