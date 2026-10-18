import { readFileSync } from 'node:fs'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { liveRequest, packageRequest } from '../sources/adapters.mjs'
import { collect } from '../operations/collect.mjs'
import { status } from '../operations/status.mjs'
import { operationFailure } from './failure.mjs'
import { OPERATIONS, parseOptions } from './options.mjs'

const USAGE = 'qa-progress <collect|status> --input <JSON> [--fixture-root <temp store> | --main-root <primary checkout>] [--source-package <retained JSON>]'

function readJson(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch { throw new Error('INVALID_JSON_INPUT') }
}

const informational = operation => (operation === '--help'
  ? { apiVersion: 'qa-progress/v1', exitCode: 0, usage: USAGE,
    limit: 'Collection records source reads only; it never runs repairs, FC, CI, RCA, labels or deliveries.' }
  : { apiVersion: 'qa-progress/v1', exitCode: 0, loaded: true, operations: OPERATIONS, operationalProof: false })

function readRequest(options) {
  if (options.operation !== 'collect') return null
  return options['--source-package'] ? packageRequest(readJson(options['--source-package'])) : liveRequest()
}

export async function runQaProgressCli(argv, { env = process.env } = {}) {
  try {
    const options = parseOptions(argv)
    if (options.operation.startsWith('--')) return informational(options.operation)
    const input = readJson(options['--input'])
    const request = readRequest(options)
    const store = createEvidenceStore({ mainRoot: options['--main-root'], fixtureRoot: options['--fixture-root'], env,
      collection: 'progress' })
    return options.operation === 'collect' ? await collect(input, { store, request }) : await status(input, { store })
  } catch (error) { return operationFailure(error) }
}
