#!/usr/bin/env node
import { pathToFileURL } from 'node:url'
import { prepareReviewReplay, dispatchReviewDraft } from './lib/reviewReplay/prepare.mjs'
import { verifyReviewReplay } from './lib/reviewReplay/verify.mjs'
import { applySupplementManifest, nextSpineReviewAction, prepareSpineReviewPacket } from './lib/reviewReplay/spinePreparation.mjs'

const USAGE = `Usage:
  plan-review-replay.mjs spine-prepare --source-run-dir DIR --output-dir DIR
  plan-review-replay.mjs spine-next --output-dir DIR [--supplement-manifest FILE]
  plan-review-replay.mjs prepare --source-run-dir DIR --spine-packet-root DIR --spine-file FILE --spine-receipt FILE --output-dir DIR
  plan-review-replay.mjs draft --output-dir DIR
  plan-review-replay.mjs verify --output-dir DIR`

function options(argv) {
  const values = {}
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index]
    const value = argv[index + 1]
    if (!key?.startsWith('--') || value === undefined) throw new Error(USAGE)
    values[key.slice(2).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = value
  }
  return values
}

function requireOptions(value, names) {
  const missing = names.filter((name) => !value[name])
  if (missing.length) throw new Error(`${USAGE}\nMissing: ${missing.join(', ')}`)
  return value
}

function emit(result) {
  if (result?.manifestPath) process.stdout.write(`SPAWN_MANIFEST: ${result.manifestPath}\n`)
  else if (result?.receiptPath) process.stdout.write(`SPINE_PACKET_ACCEPTED: ${result.receiptPath}\n`)
  else if (result?.status) process.stdout.write(`${result.status}\n`)
}

export async function runReviewReplayCli(argv = process.argv.slice(2)) {
  const [command, ...rest] = argv
  const args = options(rest)
  if (command === 'spine-prepare') return prepareSpineReviewPacket(requireOptions(args, ['sourceRunDir', 'outputDir']))
  if (command === 'spine-next') {
    requireOptions(args, ['outputDir'])
    return args.supplementManifest ? applySupplementManifest(args) : nextSpineReviewAction(args)
  }
  if (command === 'prepare') return prepareReviewReplay(requireOptions(args, ['sourceRunDir', 'spinePacketRoot', 'spineFile', 'spineReceipt', 'outputDir']))
  if (command === 'draft') return dispatchReviewDraft(requireOptions(args, ['outputDir']))
  if (command === 'verify') return verifyReviewReplay(requireOptions(args, ['outputDir']))
  throw new Error(USAGE)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  runReviewReplayCli().then(emit).catch((error) => {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  })
}
