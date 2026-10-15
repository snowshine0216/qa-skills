import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { runLibraryConfirmation } from './workflow.mjs'
import { failedResponse } from '../confirmation/failure.mjs'

export async function runLibraryCli(args) {
  try {
    const options = {}
    for (let index = 0; index < args.length; index += 2) {
      const flag = args[index], value = args[index + 1]
      if (!['--input', '--fixture-root', '--capture-root'].includes(flag) || !value || value.startsWith('--') || Object.hasOwn(options, flag)) throw new Error('INVALID_CONTRACT')
      options[flag] = value
    }
    if (!options['--input'] || !options['--capture-root']) throw new Error('INVALID_CONTRACT')
    const bundle = JSON.parse(readFileSync(options['--input'], 'utf8'))
    const store = createEvidenceStore({ ...(options['--fixture-root'] ? { fixtureRoot: join(options['--fixture-root'], 'records') } : {}) })
    return await runLibraryConfirmation(bundle, { store, root: options['--capture-root'] })
  } catch (error) { return failedResponse(error, { exitCode: 1 }) }
}
