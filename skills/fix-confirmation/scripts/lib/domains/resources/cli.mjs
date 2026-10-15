import { safeErrorCode } from '../../../../../../lib/q4-workflow/evidence/public-error.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { importResources, readResources } from '../../../../../../lib/q4-workflow/resources/workflow.mjs'
import { runFixConfirmationWithResources } from './workflow.mjs'

const CODES = ['INVALID_CONTRACT', 'MISSING_DEPENDENCY', 'INVALID_RESOURCES', 'UNSUPPORTED_SCHEMA', 'UNSAFE_CONTENT',
  'UNSAFE_ID', 'UNSAFE_ROOT', 'UNSAFE_SYMLINK', 'MANAGED_ROOT', 'SOURCE_CONFLICT', 'STALE_REVISION',
  'STORE_BUSY', 'READBACK_FAILURE', 'INTEGRITY_FAILURE', 'IDENTITY_CONFLICT', 'REVISION_NOT_FOUND',
  'RECORD_NOT_FOUND', 'INVALID_AS_OF_ORDER', 'RESOURCE_SOURCE_CONFLICT', 'CORRECTION_SOURCE_NOT_FOUND']

function argumentsFor(argv) {
  const [action, ...flags] = argv
  if (!['fc', 'import', 'read'].includes(action) || flags.length % 2) throw new Error('INVALID_CONTRACT')
  const entries = Array.from({ length: flags.length / 2 }, (_, index) => [flags[index * 2], flags[index * 2 + 1]])
  if (entries.some(([name, value]) => !['--input', '--fixture-root'].includes(name) || !value || value.startsWith('--')) ||
    new Set(entries.map(([name]) => name)).size !== entries.length) throw new Error('INVALID_CONTRACT')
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
  } catch (error) {
    const code = safeErrorCode(error, CODES)
    return { apiVersion: 'q4-workflow/v1', exitCode: code === 'INVALID_CONTRACT' ? 1 : code === 'MISSING_DEPENDENCY' ? 2 : 3,
    error: code, save: { status: 'not-saved' } } }
}
