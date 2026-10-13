import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { importResources, readResources } from '../../../../../../lib/q4-workflow/resources/workflow.mjs'
import { runFixConfirmationWithResources } from './workflow.mjs'

function argumentsFor(argv) {
  const [action, ...flags] = argv
  if (!['fc', 'import', 'read'].includes(action) || flags.length % 2) throw new Error('INVALID_CONTRACT')
  const entries = []
  for (let index = 0; index < flags.length; index += 2) {
    const name = flags[index], value = flags[index + 1]
    if (!['--input', '--fixture-root'].includes(name) || !value || value.startsWith('--') || entries.some(([key]) => key === name)) throw new Error('INVALID_CONTRACT')
    entries.push([name, value])
  }
  const options = Object.fromEntries(entries)
  if (!Object.hasOwn(options, '--input')) throw new Error('INVALID_CONTRACT')
  return { action, options }
}
export async function runResourcesCli(argv, { readInput = path => readFileSync(path, 'utf8'), storeFactory = createEvidenceStore,
  clock = () => new Date().toISOString() } = {}) {
  let parsed, bundle
  try { parsed = argumentsFor(argv); bundle = JSON.parse(readInput(parsed.options['--input'])) }
  catch { return { apiVersion: 'q4-workflow/v1', exitCode: 1, error: 'INVALID_CONTRACT' } }
  try {
    const fixtureRoot = parsed.options['--fixture-root']
    const store = storeFactory(fixtureRoot ? { fixtureRoot: join(fixtureRoot, 'records') } : {})
    if (parsed.action === 'import') return await importResources(bundle, { store })
    if (parsed.action === 'read') {
      if (bundle.permitted !== true) throw new Error('INVALID_CONTRACT')
      return await readResources(bundle.id, { store, revision: bundle.revision, cutoff: bundle.cutoff, viewId: bundle.viewId })
    }
    if (!bundle.observations || typeof bundle.observations !== 'object') throw new Error('MISSING_DEPENDENCY')
    const executor = async check => (Object.hasOwn(bundle.observations, check.id) ? bundle.observations[check.id] : null) ?? { status: 'not-run', target: bundle.input.target,
      limitations: ['No supplied observation for this check'] }
    return await runFixConfirmationWithResources(bundle.input, { store, executor, clock })
  } catch (error) { return { apiVersion: 'q4-workflow/v1', exitCode: error.message === 'INVALID_CONTRACT' ? 1 : error.message === 'MISSING_DEPENDENCY' ? 2 : 3,
    error: error.message, save: { status: 'not-saved' } } }
}
