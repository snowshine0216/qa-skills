import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { writeAtomicNoReplace } from './capture/atomicOutput.mjs'
import { readProviderEnvelope, resolveRelayRequest, validateCaptureRequest } from './capture/captureRequest.mjs'
import { renderFamily } from './capture/familyContracts.mjs'
import { readPinnedGitTree } from './capture/pinnedGitTree.mjs'
import { captureWorkerRepositoryRoot, readTrustedCapturePreparation } from './capture/trustedCaptureContract.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const outputFor = ({ outputRoot, caseId, lane, family }) => join(outputRoot, 'frozen-inputs', caseId, lane, family === 'input_lock' ? 'lane-lock.json' : `${family}.json`)
const canonicalize = value => Array.isArray(value) ? value.map(canonicalize) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalize(value[key])])) : value

export const executeCampaignCaptureWorker = async input => {
  const outputPath = input.outputPath ?? outputFor(input)
  const request = await validateCaptureRequest({ ...input, outputPath })
  const relayRequest = await resolveRelayRequest({ ...request, trustedPreparationFor: input.trustedPreparationFor ?? readTrustedCapturePreparation })
  const envelope = await readProviderEnvelope(request)
  const relay = dispatchOf(relayRequest)
  if (request.family === 'input_lock' && envelope?.payload?.as_of !== relay.args.source_contract.as_of) throw new Error('CAMPAIGN_CAPTURE: input-lock cutoff does not match the authoritative source contract')
  const rendered = await renderFamily({ family: request.family, envelope, request: {
    ...request,
    ...relay.args,
    repositoryRoot: captureWorkerRepositoryRoot,
    readPinnedGitTree,
  } })
  const bytes = Buffer.from(`${JSON.stringify(canonicalize(rendered), null, 2)}\n`)
  await writeAtomicNoReplace({ path: request.outputPath, bytes })
  return Object.freeze({ output_path: request.outputPath, output_digest: sha(bytes) })
}

const option = (argv, name) => argv[argv.indexOf(name) + 1]
const main = async () => {
  const argv = process.argv.slice(2)
  const outputRoot = option(argv, '--output-root')
  const caseId = option(argv, '--case')
  const lane = option(argv, '--lane')
  const family = option(argv, '--family')
  const manifestPath = option(argv, '--manifest')
  const outputPath = outputFor({ outputRoot, caseId, lane, family })
  const result = await executeCampaignCaptureWorker({ outputRoot, caseId, lane, family, manifestPath, outputPath, providerResponsePath: option(argv, '--provider-response') ?? `${outputPath}.provider-response.json` })
  process.stdout.write(`${JSON.stringify(result)}\n`)
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main().catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1 })
