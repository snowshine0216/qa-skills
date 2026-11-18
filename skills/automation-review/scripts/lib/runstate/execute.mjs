// The run phases: created → gathered → extracted → decided-by-rules, then either
// awaiting-judgment (cases pending: judge inputs + manifest written, the run stops for
// orchestrator dispatch and `resume`) or rendered (`--no-judge`, or nothing pending).
// Each state is written atomically to run.json before the next phase starts. I/O goes
// through the adapter `io` (Jenkins, console files) and the run-folder writers.
import { join } from 'node:path'
import { slug, validateCase } from '../../../../../lib/qa-review/index.mjs'
import { coveredByOthers, extract, gatherRun, snapshotViews, withSignals } from '../adapters/wdio-jenkins/index.mjs'
import { decidePhase } from './decidePhase.mjs'
import { judgePhase, shouldJudge } from './judgePhase.mjs'
import { addErrors, addPhase, newRun, transition, withFields } from './state.mjs'
import { gatherRecord, rulesReport, runReport, spectreWarnings } from './report.mjs'
import { renderPhase } from './renderPhase.mjs'
import { writeJsonAtomic } from './runFolder.mjs'

const isoNow = (clock) => clock().toISOString().replace(/\.\d{3}Z$/, 'Z')

const advance = (run, to, at) => {
  const next = transition(run, to, at)
  if (!next.ok) throw new Error(next.error)
  return next.run
}

const gatherPhase = async (ctx, run) => {
  const startedAt = isoNow(ctx.clock)
  const snapshots = await snapshotViews(ctx.profile, ctx.io).catch((error) => ({ error }))
  if (snapshots.error) return { envError: snapshots.error.message, run: addErrors(run, [`gather: ${snapshots.error.message}`]) }
  await writeJsonAtomic(join(ctx.runDir, 'snapshot.json'), snapshots)
  const others = ctx.others ?? { profiles: [], warnings: [] }
  const { covered, warnings } = await coveredByOthers(ctx.profile, others.profiles, ctx.io)
  const gathered = await gatherRun(snapshots, ctx.profile, ctx.io, ctx.runDir, covered, { runId: ctx.runId })
  const base = gatherRecord(gathered)
  const record = { ...base, warnings: [...others.warnings, ...warnings, ...spectreWarnings(base.spectre)] }
  const done = withFields(addPhase(run, { name: 'gather', startedAt, endedAt: isoNow(ctx.clock) }), { gather: record })
  return { snapshots, gathered, run: advance(done, 'gathered', isoNow(ctx.clock)) }
}

const writeCases = (runDir, cases) =>
  Promise.all(cases.map((c) => writeJsonAtomic(join(runDir, 'cases', `${slug(c.caseId)}.json`), c)))

const extractPhase = async (ctx, run, gathered) => {
  const startedAt = isoNow(ctx.clock)
  const all = gathered.raws.flatMap((raw) => withSignals(extract(raw, { runId: ctx.runId, profile: ctx.profile }), raw.consoleText))
  const checked = all.map((c) => ({ c, result: validateCase(c) }))
  const valid = checked.filter((x) => x.result.ok).map((x) => x.c)
  const invalid = checked.filter((x) => !x.result.ok).map((x) => `invalid case ${x.c.caseId}: ${x.result.errors.join('; ')}`)
  await writeCases(ctx.runDir, valid)
  const done = addErrors(addPhase(run, { name: 'extract', startedAt, endedAt: isoNow(ctx.clock) }), invalid)
  return { cases: valid, invalid, run: advance(done, 'extracted', isoNow(ctx.clock)) }
}

/**
 * @param {{ profile, runDir, runId, reviewDate, io, clock, lock, rules, registry?, dataRoot?, qe?, renderRun?, noJudge?, judgeAgentPath?, dryRun? }} ctx
 *   dryRun: recorded in run.json, so a later publish (here or from resume) skips the copy
 *   noJudge: render with the pending cases as NOT ASSESSED "pending judgment" (no judge manifest)
 *   dataRoot: where earlier runs and the registry live (history; defaults from runDir)
 *   registry = a valid loadRegistry result (the caller stops on an invalid one; none = empty)
 *   rules = a valid loadPack result plus its `path` (the caller stops on an invalid pack)
 * @returns {{ run, report } | { run, report, judgment, spawnManifest, resume } | { run, report, renderErrors } | { run, envError }}
 */
export const executeRun = async (ctx) => {
  const save = async (run) => { await writeJsonAtomic(join(ctx.runDir, 'run.json'), run); return run }
  const fresh = newRun({ runId: ctx.runId, profile: ctx.profile.id, reviewDate: ctx.reviewDate, timeZone: ctx.profile.timeZone, at: isoNow(ctx.clock) })
  const created = await save(withFields(fresh, { lock: ctx.lock, ...(ctx.dryRun ? { dryRun: true } : {}) }))
  const g = await gatherPhase(ctx, created)
  if (g.envError) return { run: await save(g.run), envError: g.envError }
  const gatheredRun = await save(g.run)
  const x = await extractPhase(ctx, gatheredRun, g.gathered)
  const extracted = await save(x.run)
  const d = await decidePhase(ctx, extracted, { snapshots: g.snapshots, cases: x.cases })
  const decided = await save(d.run)
  const counts = runReport({ snapshots: g.snapshots, gathered: g.gathered, cases: d.cases, invalid: x.invalid })
  const report = { ...counts, rules: rulesReport(d.cases, d.pending), history: d.history, known: d.known, ...(ctx.noJudge ? { noJudge: true } : {}) }
  if (shouldJudge(ctx, d.pending)) {
    const j = await judgePhase(ctx, decided, { cases: d.cases, pending: d.pending })
    return { run: await save(j.run), report, judgment: j.report, spawnManifest: j.spawnManifest, resume: j.resume }
  }
  const r = await renderPhase(ctx, decided, { snapshots: g.snapshots, cases: d.cases, pending: d.pending, expiredKnown: d.known.expired })
  const run = await save(r.run)
  return r.renderErrors ? { run, report, renderErrors: r.renderErrors } : { run, report: { ...report, render: r.render } }
}
