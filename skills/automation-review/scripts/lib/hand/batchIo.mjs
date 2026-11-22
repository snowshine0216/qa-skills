// Hand-check batches (SPEC-hand-check "Clarified (2026-11-22): batches, not a cap"), I/O edge.
//   writeBatchManifests  `hand`: one manifest per batch (batch.mjs names: hand/manifest.json, then
//                        hand/manifest-batch-<n>.json), all written at once from the same selection
//                        and date; returns run.json hand.batches ({ manifest, manifestSha256, caseIds }),
//                        each sha verified by hand-resume before that batch is read.
//   startNextBatch       hand-resume, a batch recorded and batches left (no --finalize): run.json hand
//                        moves to the next batch (its results kept in hand.recorded, its retry dropped);
//                        the state stays awaiting-hand and hand/secrets is kept: the body carries
//                        spawnManifest + resume like `hand`.
import { join } from 'node:path'
import { saveRun, writeTextAtomic } from '../runstate/runFolder.mjs'
import { withFields } from '../runstate/state.mjs'
import { advancedHand, batchInfo, batchManifestFile } from './batch.mjs'
import { handResumeLine } from './manifest.mjs'
import { manifestSha } from './verify.mjs'

const manifestText = (manifest) => `${JSON.stringify(manifest, null, 2)}\n`

/** @param {object[]} manifests buildHandManifest results, in batch order */
export const writeBatchManifests = async (runDir, manifests) => {
  const entries = manifests.map((manifest, i) => ({ file: batchManifestFile(i + 1), text: manifestText(manifest), caseIds: manifest.requests.map((r) => r.caseId) }))
  await Promise.all(entries.map((e) => writeTextAtomic(join(runDir, e.file), e.text)))
  return entries.map((e) => ({ manifest: e.file, manifestSha256: manifestSha(e.text), caseIds: e.caseIds }))
}

/** @param {object[]} checked the recorded (scrubbed) results of the batch just finished */
export const startNextBatch = async (ctx, run, checked) => {
  const saved = await saveRun(ctx, withFields(run, { hand: advancedHand(run.hand, checked) }))
  return {
    exitCode: 0, state: saved.state, batch: { ...batchInfo(saved.hand), recorded: saved.hand.recorded.length },
    spawnManifest: join(ctx.runDir, saved.hand.manifest), resume: handResumeLine(ctx.runDir),
  }
}
