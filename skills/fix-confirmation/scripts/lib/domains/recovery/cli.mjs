import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { createEvidenceReader } from '../../../../../../lib/q4-workflow/review/integrity.mjs'
import { importEvidence } from '../../../../../../lib/q4-workflow/recovery/import.mjs'
import { exportEvidence } from '../../../../../../lib/q4-workflow/recovery/export.mjs'
import { reconcileEvidence } from '../../../../../../lib/q4-workflow/recovery/reconcile.mjs'
import { recoveryFailure } from '../../../../../../lib/q4-workflow/recovery/failure.mjs'
import { validateOperation } from '../../../../../../lib/q4-workflow/recovery/contract.mjs'
import { exportSuppliedInput } from './supplied.mjs'

function parseArguments(argv) {
  const [operation, ...flags] = argv
  if (!['export', 'import', 'reconcile'].includes(operation) || flags.length % 2) throw new Error('INVALID_CONTRACT')
  const pairs = Array.from({ length: flags.length / 2 }, (_, index) => [flags[index * 2], flags[index * 2 + 1]])
  if (pairs.some(([key, value]) => !['--input', '--fixture-root', '--evidence-root'].includes(key) || !value || value.startsWith('--')) ||
    new Set(pairs.map(([key]) => key)).size !== pairs.length) throw new Error('INVALID_CONTRACT')
  const options = Object.fromEntries(pairs)
  if (!options['--input']) throw new Error('INVALID_CONTRACT')
  return { operation, options }
}

export async function runRecoveryCli(argv) {
  try {
    const { operation, options } = parseArguments(argv)
    const request = JSON.parse(readFileSync(options['--input'], 'utf8'))
    validateOperation(request)
    if (operation === 'export') return request.append ? exportEvidence(request) : await exportSuppliedInput(request)
    const dependencies = { store: createEvidenceStore({ ...(options['--fixture-root'] ? { fixtureRoot: join(options['--fixture-root'], 'records') } : {}) }),
      evidenceReader: createEvidenceReader({ root: options['--evidence-root'] }) }
    return operation === 'import' ? await importEvidence(request, dependencies) : await reconcileEvidence(request, dependencies)
  } catch (error) { return recoveryFailure(error instanceof SyntaxError ? new Error('INVALID_CONTRACT') : error) }
}
