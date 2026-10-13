import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { validateInput } from '../confirmation/contract.mjs'
import { failedResponse } from '../confirmation/failure.mjs'
import { runContainmentConfirmation } from './workflow.mjs'

function optionsOf(args) {
  const options = {}
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index], value = args[index + 1]
    if (!['--input', '--fixture-root'].includes(flag) || !value || value.startsWith('--') || options[flag]) throw new Error('INVALID_CONTRACT')
    options[flag] = value
  }
  if (!options['--input']) throw new Error('INVALID_CONTRACT')
  return options
}

export async function runContainmentCli(args, { storeFactory = createEvidenceStore, clock = () => new Date().toISOString() } = {}) {
  let options, bundle
  try { options = optionsOf(args); bundle = JSON.parse(readFileSync(options['--input'], 'utf8')); validateInput(bundle.input) }
  catch { return failedResponse(new Error('INVALID_CONTRACT'), { exitCode: 1 }) }
  if (!bundle.observations || typeof bundle.observations !== 'object' || Array.isArray(bundle.observations)) {
    return failedResponse(new Error('Missing supplied observation adapter'), { exitCode: 2 })
  }
  try {
    const store = storeFactory(options['--fixture-root'] ? { fixtureRoot: join(options['--fixture-root'], 'records') } : {})
    const executor = async check => (Object.hasOwn(bundle.observations, check.id) ? bundle.observations[check.id] : null) ??
      { status: 'not-run', limitations: ['No supplied observation'] }
    return await runContainmentConfirmation(bundle.input, { store, executor, clock,
      containmentSource: bundle.containment ? { read: async () => bundle.containment } : undefined })
  } catch (error) { return failedResponse(error) }
}
