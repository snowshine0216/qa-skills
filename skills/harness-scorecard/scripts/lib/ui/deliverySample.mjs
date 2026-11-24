// "Check a sample" (SPEC-feature-delivery §5.3, T7). I/O on one request:
//   POST /api/delivery/sample { release }
// Behind the refresh/answer guard (writeRefusal, like the Releases panel). 400 BAD_RELEASE, 404
// UNTRACKED_RELEASE, 409 UNANSWERED_SAMPLE while the release's latest sample still has an unanswered
// card, 422 NO_ATTRIBUTIONS when no feature of the release has one. Otherwise a fresh random 32-bit seed
// draws the sample (pure, delivery/sampleDraw.mjs) and its line, seed included, is appended to
// delivery-samples.jsonl; the next ledger read shows its cards in Needs your input.
import { randomInt } from 'node:crypto'
import { loadLedger } from '../cli/statusCommand.mjs'
import { isReleaseName } from '../delivery/releases.mjs'
import { drawSample, releaseAttributions, sampleLine } from '../delivery/sampleDraw.mjs'
import { hasUnanswered, latestSampleAt } from '../delivery/sampleRows.mjs'
import { appendSample } from '../ledger/deliverySamplesFile.mjs'
import { guardedBody, trackedNow } from './deliveryReleases.mjs'
import { send } from './http.mjs'

export const randomSeed = () => randomInt(0, 4294967296)

export const handleDeliverySample = async (req, res, { paths, port, now, newSeed = randomSeed }) => {
  const body = await guardedBody(req, res, port, 'FORBIDDEN_DELIVERY_SAMPLE')
  if (body === null) return null
  const release = body?.release
  if (!isReleaseName(release)) return send(res, 400, { error: 'BAD_RELEASE' })
  if (!trackedNow(paths).includes(release)) return send(res, 404, { error: 'UNTRACKED_RELEASE', release })
  const { rows } = loadLedger(paths)
  if (hasUnanswered(rows, release)) return send(res, 409, { error: 'UNANSWERED_SAMPLE', release, at: latestSampleAt(rows, release) })
  const seed = newSeed()
  const draw = drawSample({ attributions: releaseAttributions(rows, release), seed })
  if (!draw.features.length) return send(res, 422, { error: 'NO_ATTRIBUTIONS', release })
  const line = sampleLine({ release, seed, draw, at: now() })
  appendSample(paths.dir, line)
  return send(res, 200, { sample: line })
}
