// The run phases: created → gathered → extracted → decided-by-rules, then either
// awaiting-judgment (cases pending: judge inputs + manifest written, the run stops for
// orchestrator dispatch and `resume`) or rendered (`--no-judge`, or nothing pending).
// Each state is written atomically to run.json (saveRun) before the next phase starts, and
// each phase is traced (measure.mjs). The continueFrom* steps are also what `resume` runs
// for a run that stopped at gathered, extracted or decided-by-rules (resumeStored.mjs reads
// their inputs back from the run folder). I/O goes through the adapter `io` and the
// run-folder writers. Clearance (T16): gather also collects the open calls and the consoles a pass
// needs (clearanceGather, stored in gathered.json); after extract and before the rules the
// clearance events are appended to outcomes.jsonl (clearancePhase), so history sees them.
import { join } from 'node:path'
import { slug, validateCase } from '../../../../../lib/qa-review/index.mjs'
import { extractWithConsole, gatherRun, withSignals } from '../adapters/wdio-jenkins/index.mjs'
import { roundBuilds } from '../adapters/wdio-jenkins/roundGather.mjs'
import { reviewRefs, roundRecord, roundSnapshots } from '../adapters/wdio-jenkins/roundJobs.mjs'
import { clearancePhase } from './clearancePhase.mjs'
import { credentialsPhase } from './credentialsPhase.mjs'
import { gatherClearance } from './clearanceGather.mjs'
import { decidePhase } from './decidePhase.mjs'
import { GATHERED_FILE, storedGather } from './gatherStore.mjs'
import { judgePhase, shouldJudge } from './judgePhase.mjs'
import { phaseTracer } from './measure.mjs'
import { addErrors, addPhase, newRun, transition, withFields } from './state.mjs'
import { gatherRecord, rulesReport, runReport, spectreWarnings } from './report.mjs'
import { renderPhase } from './renderPhase.mjs'
import { saveRun, writeJsonAtomic, writeTextAtomic } from './runFolder.mjs'
import { loadShotRecovery } from './savedSpectre.mjs'
import { preselectRound } from './roundPreselect.mjs'
import { roundCounts } from './roundCounts.mjs'

const isoNow = (clock) => clock().toISOString().replace(/\.\d{3}Z$/, 'Z')

const advance = (run, to, at) => {
  const next = transition(run, to, at)
  if (!next.ok) throw new Error(next.error)
  return next.run
}

// The round (round.mjs) is selected by `run` before the run folder exists (cli/runCommand.mjs); a caller without it
// selects here. Only the round's failing builds are gathered; the snapshot kept is the round's jobs at their round build.
const roundOf = async (ctx) =>
  ctx.preselected ?? preselectRound({ profile: ctx.profile, io: ctx.io, profileDir: join(ctx.runDir, '..') })

const gatherPhase = async (ctx, run) => {
  const trace = phaseTracer(ctx.runDir, ctx.runId)
  const startedAt = isoNow(ctx.clock)
  trace('gather', 'open', startedAt)
  const pre = await roundOf(ctx)
  if (pre.error) {
    trace('gather', 'fail', isoNow(ctx.clock), pre.error.message)
    return { envError: pre.error.message, run: addErrors(run, [`gather: ${pre.error.message}`]) }
  }
  const { round } = pre
  const { byJob, warnings: buildWarnings } = await roundBuilds(round, pre.snapshots, ctx.io)
  const snapshots = roundSnapshots(round, pre.snapshots, byJob)
  await writeJsonAtomic(join(ctx.runDir, 'snapshot.json'), snapshots)
  const recoverShot = ctx.dataRoot ? loadShotRecovery(ctx) : undefined // F1i: an earlier run's Spectre images
  const raw = await gatherRun(reviewRefs(round, byJob), ctx.profile, ctx.io, ctx.runDir, { runId: ctx.runId, recoverShot })
  const gathered = { ...raw, clearance: await (ctx.gatherClearance ?? gatherClearance)(ctx, { snapshots, gathered: raw }) }
  await writeJsonAtomic(join(ctx.runDir, GATHERED_FILE), storedGather(gathered))
  const base = gatherRecord(gathered)
  const record = { ...base, warnings: [...(round.warnings ?? []), ...buildWarnings, ...spectreWarnings(base.spectre)] }
  const endedAt = isoNow(ctx.clock)
  trace('gather', 'close', endedAt)
  const done = withFields(addPhase(run, { name: 'gather', startedAt, endedAt }), { gather: record, round: roundRecord(round) })
  return { snapshots, gathered, run: advance(done, 'gathered', isoNow(ctx.clock)) }
}

const writeCases = (runDir, cases) =>
  Promise.all(cases.map((c) => writeJsonAtomic(join(runDir, 'cases', `${slug(c.caseId)}.json`), c)))

const extractPhase = async (ctx, run, gathered) => {
  const trace = phaseTracer(ctx.runDir, ctx.runId)
  const startedAt = isoNow(ctx.clock)
  trace('extract', 'open', startedAt)
  const extracted = gathered.raws.map((raw) => ({ raw, ...extractWithConsole(raw, { runId: ctx.runId, profile: ctx.profile }) }))
  // The redacted console copies the cases reference are saved before the cases (judges read only those).
  await Promise.all(extracted.filter((x) => x.console).map((x) => writeTextAtomic(join(ctx.runDir, x.console.path), x.console.text)))
  const all = extracted.flatMap((x) => withSignals(x.cases, x.raw.consoleText))
  const checked = all.map((c) => ({ c, result: validateCase(c) }))
  const valid = checked.filter((x) => x.result.ok).map((x) => x.c)
  const invalid = checked.filter((x) => !x.result.ok).map((x) => `invalid case ${x.c.caseId}: ${x.result.errors.join('; ')}`)
  await writeCases(ctx.runDir, valid)
  const endedAt = isoNow(ctx.clock)
  trace('extract', 'close', endedAt)
  const done = addErrors(addPhase(run, { name: 'extract', startedAt, endedAt }), invalid)
  const next = advance(done, 'extracted', isoNow(ctx.clock))
  return { cases: valid, invalid, run: await credentialsPhase(ctx, next, valid) }
}

/** decided-by-rules → awaiting-judgment (cases pending) or rendered. */
export const continueFromDecided = async (ctx, run, { snapshots, cases, pending, expiredKnown, report }) => {
  if (shouldJudge(ctx, pending)) {
    const j = await judgePhase(ctx, run, { cases, pending })
    return { run: await saveRun(ctx, j.run), report, judgment: j.report, spawnManifest: j.spawnManifest, resume: j.resume }
  }
  const r = await renderPhase(ctx, run, { snapshots, cases, pending, expiredKnown })
  const saved = await saveRun(ctx, r.run)
  return r.renderErrors ? { run: saved, report, renderErrors: r.renderErrors } : { run: saved, report: { ...report, render: r.render } }
}

/** extracted → decided-by-rules → …; `gathered` (live or the stored form) only feeds the counts. */
export const continueFromExtracted = async (ctx, run, { snapshots, gathered, cases, invalid }) => {
  const c = await clearancePhase(ctx, run, gathered?.clearance ?? null)
  const d = await decidePhase(ctx, c.run, { snapshots, cases })
  const decided = await saveRun(ctx, d.run)
  const counts = gathered ? runReport({ snapshots, gathered, cases: d.cases, invalid }) : {}
  const report = {
    ...counts, ...(run.round ? { round: roundCounts(run.round) } : {}), ...(c.report ? { clearance: c.report } : {}), rules: rulesReport(d.cases, d.pending), history: d.history, known: d.known,
    duplicates: d.duplicates,
    ...(ctx.noJudge ? { noJudge: true } : {}),
  }
  return continueFromDecided(ctx, decided, { snapshots, cases: d.cases, pending: d.pending, expiredKnown: d.known.expired, report })
}

/** gathered → extracted → …. */
export const continueFromGathered = async (ctx, run, { snapshots, gathered }) => {
  const x = await extractPhase(ctx, run, gathered)
  const extracted = await saveRun(ctx, x.run)
  return continueFromExtracted(ctx, extracted, { snapshots, gathered, cases: x.cases, invalid: x.invalid })
}

/**
 * @param {{ profile, runDir, runId, reviewDate, io, clock, lock, rules, registry?, dataRoot?, qe?, renderRun?, noJudge?,
 *   judgeAgentPath?, dryRun?, warnings?, afterStateSaved? }} ctx
 *   dryRun / noJudge: recorded in run.json, so a later publish skips the copy and a resumed run keeps --no-judge
 *   rules.sha: recorded as run.json versions.pack (a resume from an early state refuses another pack)
 *   warnings: run warnings known before the run starts (a failed session stamp)
 *   dataRoot: where earlier runs and the registry live (history; defaults from runDir)
 *   registry = a valid loadRegistry result (the caller stops on an invalid one; none = empty)
 *   rules = a valid loadPack result plus its `path` (the caller stops on an invalid pack)
 * @returns {{ run, report } | { run, report, judgment, spawnManifest, resume } | { run, report, renderErrors } | { run, envError }}
 */
export const executeRun = async (ctx) => {
  const fresh = newRun({ runId: ctx.runId, profile: ctx.profile.id, reviewDate: ctx.reviewDate, timeZone: ctx.profile.timeZone, at: isoNow(ctx.clock) })
  const versions = { ...fresh.versions, ...(ctx.rules?.sha ? { pack: ctx.rules.sha } : {}) }
  const flags = { lock: ctx.lock, versions, ...(ctx.dryRun ? { dryRun: true } : {}), ...(ctx.noJudge ? { noJudge: true } : {}) }
  const created = await saveRun(ctx, addErrors(withFields(fresh, flags), ctx.warnings ?? []))
  const g = await gatherPhase(ctx, created)
  if (g.envError) return { run: await saveRun(ctx, g.run), envError: g.envError }
  const gathered = await saveRun(ctx, g.run)
  return continueFromGathered(ctx, gathered, { snapshots: g.snapshots, gathered: g.gathered })
}
