import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { validateInput } from './contract.mjs'
import { runFixConfirmation } from './workflow.mjs'
import { failedResponse } from './failure.mjs'
import { recoverUnsavedIntake } from '../recovery/failure.mjs'

function parseArguments(args) {
  const allowed = ['--input', '--fixture-root']
  const options = {}
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index], value = args[index + 1]
    if (!allowed.includes(flag) || !value || value.startsWith('--') || options[flag]) throw new Error('INVALID_CONTRACT')
    options[flag] = value
  }
  if (!options['--input']) throw new Error('INVALID_CONTRACT')
  return options
}

export async function runCli(args, { storeFactory = createEvidenceStore, readInput = path => readFileSync(path, 'utf8'),
  clock = () => new Date().toISOString() } = {}) {
  let options, bundle
  try { options = parseArguments(args); bundle = JSON.parse(readInput(options['--input'])); validateInput(bundle.input) }
  catch { return failedResponse(new Error('INVALID_CONTRACT'), { exitCode: 1 }) }
  if (!bundle.observations || typeof bundle.observations !== 'object') {
    return failedResponse(new Error('Missing supplied observation adapter'), { exitCode: 2 })
  }
  try {
    const store = storeFactory({ ...(options['--fixture-root'] ? { fixtureRoot: join(options['--fixture-root'], 'records') } : {}) })
    const executor = async check => bundle.observations[check.id] ?? { status: 'not-run', target: bundle.input?.target ?? null,
      limitations: ['No supplied observation for this check'] }
    return await runFixConfirmation(bundle.input, { store, executor, clock })
  } catch (error) { return recoverUnsavedIntake(error, bundle.input, { clock, storeOperation: 'create' }) }
}
