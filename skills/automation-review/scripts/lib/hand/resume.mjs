// `hand-resume` (SPEC-hand-check "Validation", "Output"), I/O edge, under the profile lock.
//   awaiting-hand  read every request's output. Any missing and no --finalize: exit 1
//                  OUTPUTS_MISSING, nothing changed and the secrets KEPT (the dispatch can still
//                  run). Otherwise (--finalize turns a missing output into INCONCLUSIVE (no
//                  output)): validate (pure), audit, scrub, keep each agent output and write the
//                  final hand/<slug>.json, then finishHand (HAND-REPORT.md, outcomes, hand-done)
//                  and reRender. hand/secrets is removed in a finally: after success, after a
//                  validation or outcomes failure, and after a throw. No repair round.
//                  With hand.manifest null (a `hand` with nothing to dispatch that crashed after
//                  awaiting-hand) it finishes from run.hand.selection (finish.mjs finishFromSelection).
//                  One automatic re-dispatch (SPEC-hand-check F1, retry.mjs / retryIo.mjs): when a
//                  result is no output, invalid output or a noted browser crash and no retry ran
//                  yet, hand/manifest-retry.json is written instead of finishing (state stays
//                  awaiting-hand, secrets kept, SPAWN_MANIFEST again); the next hand-resume reads
//                  the second outputs, verifies the retry manifest's sha, and the second result
//                  stands (retryOf in the record).
//                  Batches (Clarified 2026-11-22, batch.mjs / batchIo.mjs): the requests read are
//                  those of the batch awaiting outputs, with its own one-retry round. A recorded batch
//                  with batches left (no --finalize) moves run.json hand to the next batch and prints
//                  its manifest (state awaiting-hand, secrets kept). The last batch, or --finalize,
//                  finishes with every recorded batch's results; under --finalize the checks of
//                  batches never dispatched are listed Deferred (finalized).
//   hand-done      reRender only (a re-render that failed before).
// The session start is stamped when this session has none in the run (automation-review-hand).
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { scrubHand } from './scrub.mjs'
import { HAND_SKILL } from '../io/stampIo.mjs'
import { stampStartIfNewSession } from '../runstate/stamps.mjs'
import { batchManifestFile, batchInfo, finalizedDeferred, nextBatch } from './batch.mjs'
import { startNextBatch } from './batchIo.mjs'
import { finishFromSelection, finishHand, reRender } from './finish.mjs'
import { handSecretValues, readHandOutputs, writeHandRecords } from './outputs.mjs'
import { blockedResult, handResult } from './results.mjs'
import { retryableResults } from './retry.mjs'
import { markRetried, startRetry, verifyRetry } from './retryIo.mjs'
import { removeHandSecrets } from './secrets.mjs'
import { validateHandOutput } from './validate.mjs'
import { verifyHandManifest } from './verify.mjs'

const validationOf = (read, ctx, repeats) => {
  if (read.missing) return null
  if (read.parseError) return { ok: false, errors: ['output: not JSON'] }
  return validateHandOutput(read.output, { caseId: read.request.caseId, slug: read.request.slug, runDir: ctx.runDir, repeats, files: read.files, logs: read.logs })
}

const outputOf = (read) => (read.missing ? null : read.parseError ? {} : read.output)

// The date of a result the agent did not date (blocked, no output, invalid) is the stored hand
// date, so a resume after midnight cannot add a second hand-verdict event for the same check.
const resultsOf = (ctx, run, reads, secrets) => {
  const today = run.hand.when
  const checked = reads.map((read) => handResult({ request: read.request, output: outputOf(read), validation: validationOf(read, ctx, run.hand.repeats), today }))
  const blocked = run.hand.selection.blocked.map((entry) => blockedResult(entry, today))
  return { checked: checked.map((r) => scrubHand(r, secrets)), blocked }
}

const missingBody = (missing, file) => ({
  exitCode: 1, error: 'OUTPUTS_MISSING', missing,
  message: `no output yet for ${missing.length} hand check(s): dispatch ${file} (one request at a time), then run hand-resume again; --finalize records them as INCONCLUSIVE (no output) and closes the round`,
})

const currentManifest = (hand) => batchManifestFile(batchInfo(hand).index)

// The last batch or --finalize: every recorded batch's results, the never-dispatched checks deferred (finalized).
const finishAll = (ctx, run, checked, blocked) => {
  const { recorded = [], ...hand } = run.hand
  return finishHand(ctx, { ...run, hand }, { results: [...recorded, ...checked, ...blocked], deferred: finalizedDeferred(run.hand) })
}

const checkOutputs = async (ctx, run, requests) => {
  const reads = await readHandOutputs(ctx.runDir, requests)
  const missing = reads.filter((r) => r.missing).map((r) => r.request.caseId)
  if (missing.length > 0 && !ctx.finalize) return { wait: missingBody(missing, currentManifest(run.hand)) }
  const secrets = await handSecretValues(ctx.runDir, requests.map((r) => r.caseId))
  const results = resultsOf(ctx, run, reads, secrets)
  const retry = run.hand.retry ? [] : retryableResults(results.checked)
  if (retry.length > 0) return { wait: await startRetry(ctx, run, retry) }
  const checked = markRetried(results.checked, run.hand.retry)
  const { blocked } = results
  await writeHandRecords(ctx.runDir, reads.map((read, i) => ({ read, result: checked[i] })), secrets)
  if (nextBatch(run.hand) && !ctx.finalize) return { wait: await startNextBatch(ctx, run, checked) }
  return finishAll(ctx, run, checked, blocked)
}

const readManifestText = (runDir, file) => readFile(join(runDir, file), 'utf8').catch((error) => (error.code === 'ENOENT' ? null : Promise.reject(error)))

const parseOrNull = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** The verified requests (verify.mjs), or the INVALID_RUN_FILES body. */
const loadRequests = async (ctx, run) => {
  const text = await readManifestText(ctx.runDir, currentManifest(run.hand))
  const verified = verifyHandManifest({ text, manifest: text === null ? null : parseOrNull(text), hand: run.hand })
  const retryError = verified.ok ? await verifyRetry(ctx.runDir, run.hand) : null
  if (retryError) return { error: { exitCode: 1, error: 'INVALID_RUN_FILES', errors: [retryError] } }
  return verified.ok ? verified : { error: { exitCode: 1, error: 'INVALID_RUN_FILES', errors: verified.errors } }
}

const withWarnings = (body, warnings) => (warnings.length > 0 ? { ...body, warnings: [...warnings, ...(body.warnings ?? [])] } : body)

// hand/secrets is removed on every exit but the wait for a missing output.
const fromAwaiting = async (ctx, run) => {
  let keep = false
  try {
    const loaded = await loadRequests(ctx, run)
    if (loaded.error) return loaded.error
    const out = await checkOutputs(ctx, run, loaded.requests)
    keep = Boolean(out.wait)
    if (out.wait) return out.wait
    return withWarnings(out.error ? out.error : await reRender(ctx, out.run), loaded.warnings)
  } finally {
    if (!keep) await removeHandSecrets(ctx.runDir)
  }
}

const bodyFor = (ctx, run) => {
  if (run.state === 'hand-done') return reRender(ctx, run)
  return run.hand?.manifest === null ? finishFromSelection(ctx, run) : fromAwaiting(ctx, run)
}

/**
 * @param {{ runDir, dataRoot, profile, clock, env, home, finalize, stampIo, renderRun?, afterStateSaved? }} ctx
 * @returns {Promise<object>} the command body fields
 */
export const resumeHand = async (ctx, run) => {
  const warnings = await stampStartIfNewSession(ctx.stampIo, ctx.runDir, HAND_SKILL)
  const body = await bodyFor(ctx, run)
  const all = [...warnings, ...(body.warnings ?? [])]
  return { ...body, ...(all.length > 0 ? { warnings: all } : {}) }
}
