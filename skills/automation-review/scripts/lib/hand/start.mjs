// `hand` (SPEC-hand-check "Selection", "Dispatch", "Credentials"), I/O edge, under the profile lock,
// for a handed-off run: check outcomes.jsonl first (invalid → exit 1 INVALID_OUTCOMES, nothing
// changed, so a run never sticks at awaiting-hand with nothing dispatched), stamp the hand session start (automation-review-hand), read the inputs,
// select (pure), open the traced `hand` phase, then
//   - checks to dispatch (every runnable check: batches, not a cap, 2026-11-22): hand/secrets/<slug>.json
//     (0600) per selected check, up front, and one manifest per batch of handCheck.maxCases (alias
//     batchSize; batchIo.mjs): hand/manifest.json is batch 1, the body's spawnManifest; each sha256 is
//     kept in run.json hand.batches (batch 1's also as hand.manifestSha256) for hand-resume to verify.
//     handed-off → awaiting-hand; the body carries spawnManifest + resume + batch. Any failure after
//     the secrets were written (manifests, run.json) removes them again.
//   - a check whose open URL comes from the script's REST setup (SPEC-hand-check F1 shape (b)) gets
//     hand/<slug>/setup.json (setupFile.mjs; no credential) for hand-setup.sh, pinned in its secrets file (sha256 + trusted fields, security audit H1).
//   - checks dispatched with an unresolved open URL or step (owner decision B) are named in the
//     body's warnings and in run.json hand.selection (public form).
//   - carried open calls are re-resolved (F1e); the spec files they used are saved into this run's
//     evidence and listed in run.json hand.sources ({ file, sha256, from }).
//   - earlier calls a CI pass cleared (owner decision A, #1263) are not dispatched: listed in run.json
//     hand.selection.cleared, the body's `cleared` and selection.cleared count, and HAND-REPORT.
//     ctx.includeCleared (`hand --include-cleared`) checks one whose spec did not change (select.mjs).
//   - nothing to dispatch (every cluster BLOCKED, or none): handed-off → awaiting-hand → hand-done
//     → re-rendered in this one call, so the report shows the BLOCKED reasons at once.
import { join } from 'node:path'
import { HAND_SKILL } from '../io/stampIo.mjs'
import { readOutcomes } from '../outcomes/events.mjs'
import { phaseTracer } from '../runstate/measure.mjs'
import { reviewDateIn } from '../runstate/runId.mjs'
import { writeTextAtomic } from '../runstate/runFolder.mjs'
import { handBatchSize, handMaxAttempts } from '../runstate/profile.mjs'
import { stampStart } from '../runstate/stamps.mjs'
import { batchInfo, splitBatches } from './batch.mjs'
import { writeBatchManifests } from './batchIo.mjs'
import { awaitHand, finishFromSelection, isoNow } from './finish.mjs'
import { loadHandInputs } from './inputs.mjs'
import { HAND_MANIFEST_FILE, buildHandManifest, handPaths, handResumeLine } from './manifest.mjs'
import { credentialPaths } from '../credentials/saveRun.mjs'
import { refsOfGroup } from '../credentials/resolveRef.mjs'
import { removeHandSecrets, writeHandSecrets } from './secrets.mjs'
import { publicSelection, selectHandChecks } from './select.mjs'
import { handSetupFile, setupPin, setupText } from './setupFile.mjs'

const counts = (s, size) => ({ selected: s.selected.length, blocked: s.blocked.length, batches: splitBatches(s.selected, size).length, cleared: s.cleared.length })

// #1263: the cleared calls in the JSON line (public form, as run.json keeps them), when there are any.
const clearedBody = (s) => (s.cleared.length > 0 ? { cleared: publicSelection(s).cleared } : {})

// Owner decision B: each check dispatched without an input is named in the command's warnings.
const selectionWarnings = (s) => s.selected.flatMap((g) => g.warnings.map((w) => `${g.caseId}: ${w}`))

const handRecord = ({ startedAt, when, profile, selection, inputs }) => ({
  startedAt, when, maxAttempts: handMaxAttempts(profile), batchSize: handBatchSize(profile),
  manifest: selection.selected.length > 0 ? HAND_MANIFEST_FILE : null,
  selection: publicSelection(selection), warnings: inputs.warnings, notes: inputs.notes,
  ...(inputs.sources?.length > 0 ? { sources: inputs.sources } : {}),
})

// Pure: slug → setup file content (or null) of each selected check.
const setupFilesOf = (ctx, groups) => new Map(groups.map((group) => [group.slug, handSetupFile({ group, profile: ctx.profile, home: ctx.home })]))

const writeSetupFiles = (runDir, files) => Promise.all([...files].map(([slug, file]) => (file ? writeTextAtomic(join(runDir, handPaths(slug).setup), setupText(file)) : null)))

// Pure: one manifest per batch of the selection, in dispatch order.
const batchManifests = (run, runDir, { selection, inputs, hand }) => {
  const batches = splitBatches(selection.selected, hand.batchSize)
  return batches.map((groups, i) => buildHandManifest({
    runId: run.runId, runDir, groups, maxAttempts: hand.maxAttempts, when: hand.when, approvals: inputs.approvals, batch: { index: i + 1, of: batches.length },
  }))
}

// Any failure after the secrets are written (manifest, run.json save) removes them again. The secrets
// carry each setup file's pin (security audit H1), so they are written from the same content.
const dispatch = async (ctx, run, { selection, inputs, hand }) => {
  try {
    const setups = setupFilesOf(ctx, selection.selected)
    await writeHandSecrets(ctx.runDir, selection.selected, (g) => setupPin(setups.get(g.slug) ?? null),
      (g) => refsOfGroup(g, credentialPaths(ctx.dataRoot).envPath))
    await writeSetupFiles(ctx.runDir, setups)
    const batches = await writeBatchManifests(ctx.runDir, batchManifests(run, ctx.runDir, { selection, inputs, hand }))
    const saved = await awaitHand(ctx, run, { ...hand, batch: 1, batches, manifestSha256: batches[0].manifestSha256 })
    return { exitCode: 0, state: saved.state, batch: batchInfo(saved.hand), spawnManifest: join(ctx.runDir, HAND_MANIFEST_FILE), resume: handResumeLine(ctx.runDir) }
  } catch (error) {
    await removeHandSecrets(ctx.runDir)
    throw error
  }
}

const closeAtOnce = async (ctx, run, hand) => finishFromSelection(ctx, await awaitHand(ctx, run, hand))

// The `hand` phase opens here; a throw records a fail (the close is finishHand's).
const traced = async (ctx, run, startedAt, step) => {
  const trace = phaseTracer(ctx.runDir, run.runId)
  trace('hand', 'open', startedAt)
  try {
    return await step()
  } catch (error) {
    trace('hand', 'fail', isoNow(ctx.clock), String(error?.message ?? error).slice(0, 200))
    throw error
  }
}

/**
 * @param {{ runDir, run, dataRoot, profile, patterns, clock, env, home, stampIo, includeCleared?, renderRun?, afterStateSaved? }} ctx
 * @returns {Promise<object>} the command body fields
 */
export const startHand = async (ctx, run) => {
  const outcomes = await readOutcomes(ctx.dataRoot)
  if (!outcomes.ok) return { exitCode: 1, error: 'INVALID_OUTCOMES', path: outcomes.path, errors: outcomes.errors }
  const warnings = await stampStart(ctx.stampIo, ctx.runDir, HAND_SKILL)
  const startedAt = isoNow(ctx.clock)
  const git = ctx.deps?.makeGitIo?.(ctx.profile, ctx.env) ?? null
  const inputs = await loadHandInputs({
    runDir: ctx.runDir, run, dataRoot: ctx.dataRoot, profile: ctx.profile, patterns: ctx.patterns, createdAt: startedAt, git,
    outcomes: outcomes.outcomes, includeCleared: ctx.includeCleared === true,
  })
  if (inputs.error) return inputs.error
  const selection = selectHandChecks({ current: inputs.current, earlier: inputs.earlier, cleared: inputs.cleared })
  const hand = handRecord({ startedAt, when: reviewDateIn(ctx.clock(), ctx.profile.timeZone), profile: ctx.profile, selection, inputs })
  const body = await traced(ctx, run, startedAt, () => (selection.selected.length > 0 ? dispatch(ctx, run, { selection, inputs, hand }) : closeAtOnce(ctx, run, hand)))
  const all = [...warnings, ...(body.warnings ?? []), ...inputs.warnings, ...selectionWarnings(selection)]
  return { ...body, selection: counts(selection, hand.batchSize), ...clearedBody(selection), ...(all.length > 0 ? { warnings: all } : {}) }
}
