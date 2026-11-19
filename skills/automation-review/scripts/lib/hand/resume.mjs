// `hand-resume` (SPEC-hand-check "Validation", "Output"), I/O edge, under the profile lock.
//   awaiting-hand  read every request's output. Any missing and no --finalize: exit 1
//                  OUTPUTS_MISSING, nothing changed and the secrets KEPT (the dispatch can still
//                  run). Otherwise (--finalize turns a missing output into INCONCLUSIVE (no
//                  output)): validate (pure), audit, scrub, keep each agent output and write the
//                  final hand/<slug>.json, then finishHand (HAND-REPORT.md, outcomes, hand-done)
//                  and reRender. hand/secrets is removed in a finally: after success, after a
//                  validation or outcomes failure, and after a throw. No repair round.
//   hand-done      reRender only (a re-render that failed before).
// The session start is stamped when this session has none in the run (automation-review-hand).
import { join } from 'node:path'
import { scrubStrings } from '../judgment/scrub.mjs'
import { HAND_SKILL } from '../io/stampIo.mjs'
import { reviewDateIn } from '../runstate/runId.mjs'
import { readJsonOrNull } from '../runstate/runFiles.mjs'
import { stampStartIfNewSession } from '../runstate/stamps.mjs'
import { finishHand, reRender } from './finish.mjs'
import { HAND_MANIFEST_FILE } from './manifest.mjs'
import { handSecretValues, readHandOutputs, writeHandRecords } from './outputs.mjs'
import { blockedResult, handResult } from './results.mjs'
import { removeHandSecrets } from './secrets.mjs'
import { validateHandOutput } from './validate.mjs'

const validationOf = (read, ctx, repeats) => {
  if (read.missing) return null
  if (read.parseError) return { ok: false, errors: ['output: not JSON'] }
  return validateHandOutput(read.output, { caseId: read.request.caseId, slug: read.request.slug, runDir: ctx.runDir, repeats, files: read.files })
}

const outputOf = (read) => (read.missing ? null : read.parseError ? {} : read.output)

const resultsOf = (ctx, run, manifest, reads, secrets) => {
  const today = reviewDateIn(ctx.clock(), ctx.profile.timeZone)
  const checked = reads.map((read) => handResult({ request: read.request, output: outputOf(read), validation: validationOf(read, ctx, manifest.repeats), today }))
  const blocked = run.hand.selection.blocked.map((entry) => blockedResult(entry, today))
  return { checked: checked.map((r) => scrubStrings(r, secrets)), blocked }
}

const missingBody = (missing) => ({
  exitCode: 1, error: 'OUTPUTS_MISSING', missing,
  message: `no output yet for ${missing.length} hand check(s): dispatch hand/manifest.json (one request at a time), then run hand-resume again; --finalize records them as INCONCLUSIVE (no output)`,
})

const checkOutputs = async (ctx, run, manifest) => {
  const reads = await readHandOutputs(ctx.runDir, manifest.requests)
  const missing = reads.filter((r) => r.missing).map((r) => r.request.caseId)
  if (missing.length > 0 && !ctx.finalize) return { wait: missingBody(missing) }
  const secrets = await handSecretValues(ctx.runDir, manifest.requests.map((r) => r.caseId))
  const { checked, blocked } = resultsOf(ctx, run, manifest, reads, secrets)
  await writeHandRecords(ctx.runDir, reads.map((read, i) => ({ read, result: checked[i] })), secrets)
  return finishHand(ctx, run, { results: [...checked, ...blocked], deferred: run.hand.selection.deferred })
}

const fromAwaiting = async (ctx, run) => {
  const manifest = await readJsonOrNull(join(ctx.runDir, HAND_MANIFEST_FILE))
  if (manifest?.kind !== 'HandManifest') return { exitCode: 1, error: 'INVALID_RUN_FILES', errors: [`${HAND_MANIFEST_FILE} is missing or not a HandManifest`] }
  let keep = false
  try {
    const out = await checkOutputs(ctx, run, manifest)
    keep = Boolean(out.wait)
    if (out.wait) return out.wait
    return out.error ? out.error : reRender(ctx, out.run)
  } finally {
    if (!keep) await removeHandSecrets(ctx.runDir)
  }
}

/**
 * @param {{ runDir, dataRoot, profile, clock, env, home, finalize, stampIo, renderRun?, afterStateSaved? }} ctx
 * @returns {Promise<object>} the command body fields
 */
export const resumeHand = async (ctx, run) => {
  const warnings = await stampStartIfNewSession(ctx.stampIo, ctx.runDir, HAND_SKILL)
  const body = run.state === 'hand-done' ? await reRender(ctx, run) : await fromAwaiting(ctx, run)
  const all = [...warnings, ...(body.warnings ?? [])]
  return { ...body, ...(all.length > 0 ? { warnings: all } : {}) }
}
