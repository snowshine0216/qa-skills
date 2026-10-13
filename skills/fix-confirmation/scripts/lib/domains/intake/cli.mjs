import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { failedResponse } from '../confirmation/failure.mjs'
import { validateRequest } from './contract.mjs'
import { runJiraFixConfirmation } from './workflow.mjs'

function optionsFrom(argv) {
  const options = {}
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index], value = argv[index + 1]
    if (!['--input', '--fixture-root'].includes(flag) || !value || value.startsWith('--') || options[flag]) throw new Error('INVALID_CONTRACT')
    options[flag] = value
  }
  if (!options['--input']) throw new Error('INVALID_CONTRACT')
  return options
}

export async function runIntakeCli(argv) {
  let options, bundle
  try {
    options = optionsFrom(argv)
    bundle = JSON.parse(readFileSync(options['--input'], 'utf8'))
    validateRequest(bundle.request)
  } catch { return failedResponse(new Error('INVALID_CONTRACT'), { exitCode: 1 }) }
  try {
    const store = createEvidenceStore(options['--fixture-root'] ? { fixtureRoot: join(options['--fixture-root'], 'records') } : {})
    const executor = bundle.observations ? async check => bundle.observations[check.id] ??
      { status: 'not-run', target: bundle.request.input.target ?? null, limitations: ['No supplied observation'] } : undefined
    return await runJiraFixConfirmation(bundle.request, { store, executor })
  } catch (error) { return failedResponse(error) }
}
