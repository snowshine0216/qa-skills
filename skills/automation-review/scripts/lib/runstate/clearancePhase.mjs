// After-extract half of clearance (SPEC-outcomes), run before the rules so the rule engine's
// history sees the new events: plan (open calls seen passing with no clearance yet), answer each
// spec-change question with READ-ONLY git (hasCommit / log; one `fetch` of the profile branch at
// most when a commit is missing locally, as the spec-source gather does; never checkout), build
// the clearance Outcomes and append them to outcomes.jsonl (deduplicated: re-running or resuming
// adds nothing). For an areview IMAGE call the event also carries value.baseline, the Spectre
// baseline records of its shots (baselineLookup, T22b). run.json gets `clearance` with the counts. Never fails the run: an invalid
// outcomes.jsonl (normally stopped before the run) writes nothing and is a warning.
import { join } from 'node:path'
import { clearanceEvent, planClearance, specChangedOf } from '../outcomes/clearance.mjs'
import { metricsForSettled } from '../metrics/endStep.mjs'
import { appendOutcomes, readOutcomes } from '../outcomes/events.mjs'
import { passesFor } from '../outcomes/passes.mjs'
import { lookupBaseline, wantsBaseline } from './baselineLookup.mjs'
import { addErrors, withFields } from './state.mjs'
import { dataRootOf as envDataRoot } from './dataRoot.mjs'

const isoNow = (clock) => clock().toISOString().replace(/\.\d{3}Z$/, 'Z')
const mapSeries = (items, fn) => items.reduce(async (acc, item) => [...(await acc), await fn(item)], Promise.resolve([]))

// The data root comes with the context (run / resume), else from the env: never from the run path.
const dataRootOf = (ctx) => ctx.dataRoot ?? envDataRoot(ctx.env)

const present = async (git, shas) => (await Promise.all(shas.map((s) => git.hasCommit(s).catch(() => false)))).every(Boolean)

/** The changed paths for one query: undefined (nothing to ask), a list, or null (unknown: git unavailable, refused or failed; never read as "unchanged"). */
const askGit = async (git, query, branch) => {
  if (!query || query.from === query.to) return undefined
  if (typeof git?.logPaths !== 'function') return null
  if (typeof git.hasCommit === 'function' && !(await present(git, [query.from, query.to])) && typeof git.fetchBranch === 'function') await git.fetchBranch(branch)
  return git.logPaths(query.from, query.to, query.paths).catch(() => null)
}

const tally = (items) => items.reduce((acc, k) => ({ ...acc, [k]: (acc[k] ?? 0) + 1 }), {})

/** Pure: the run.json `clearance` record. */
export const clearanceRecord = ({ input, passesSeen, events, appended, thisRun, error = null }) => ({
  openCalls: input.openCalls.length,
  grokOpenCalls: input.openCalls.filter((c) => c.origin === 'grok').length,
  grokUnavailable: input.grok?.available === false, grokReason: input.grok?.reason ?? null,
  passesSeen, planned: events.length, eventsWritten: appended, eventsThisRun: thisRun,
  byAttribution: tally(events.map((e) => e.value.attribution ?? 'unknown')),
  byBaseline: tally(events.filter((e) => e.value.baseline).map((e) => String(e.value.baseline.updated))),
  consolesFetched: input.consoles?.length ?? 0, notes: input.notes ?? [], ...(error ? { error } : {}),
})

const NO_BASELINE = Object.freeze({ baseline: undefined, warnings: [] })

const appendPlanned = async (ctx, runId, plan) => {
  const answers = await mapSeries(plan, (p) => askGit(ctx.io?.git, p.query, ctx.profile.testRepo.branch))
  const baselines = await mapSeries(plan, (p) => (wantsBaseline(p.call) ? lookupBaseline(p.call, ctx.io?.spectre) : NO_BASELINE))
  const observedAt = isoNow(ctx.clock)
  const events = plan.map((p, i) => clearanceEvent({
    call: p.call, pass: p.pass, specChanged: specChangedOf(p.query, answers[i]), runId, observedAt, baseline: baselines[i].baseline,
  }))
  return { events, appended: await appendOutcomes(dataRootOf(ctx), events), warnings: baselines.flatMap((b) => b.warnings) }
}

const countThisRun = async (dataRoot, runId) => {
  const after = await readOutcomes(dataRoot)
  return after.ok ? after.outcomes.filter((o) => o.event === 'clearance' && o.value.passRun === runId).length : 0
}

/** @returns {Promise<{ run, report }>} run with `clearance`; report = the same record (or null when there is no input). */
export const clearancePhase = async (ctx, run, input) => {
  if (!input) return { run, report: null }
  const runId = ctx.runId ?? run.runId
  const passesSeen = passesFor(input.openCalls, input.observations).length
  const current = await readOutcomes(dataRootOf(ctx))
  if (!current.ok) {
    const record = clearanceRecord({ input, passesSeen, events: [], appended: 0, thisRun: 0, error: 'outcomes.jsonl invalid: nothing written' })
    return { run: addErrors(withFields(run, { clearance: record }), [`clearance: outcomes.jsonl invalid (${current.errors[0]}); nothing written`]), report: record }
  }
  const plan = planClearance({ openCalls: input.openCalls, observations: input.observations, outcomes: current.outcomes })
  const { events, appended, warnings: lookups } = await appendPlanned(ctx, runId, plan)
  const record = clearanceRecord({ input, passesSeen, events, appended: appended.ok ? appended.appended : 0, thisRun: await countThisRun(dataRootOf(ctx), runId) })
  const metrics = appended.ok && appended.appended > 0
    ? await metricsForSettled({ dataRoot: dataRootOf(ctx), env: ctx.env, now: ctx.clock }, events.map((e) => e.settles ?? e.value?.call))
    : []
  const warnings = [...(input.warnings ?? []), ...lookups, ...(appended.ok ? [] : [`clearance: append failed (${appended.errors[0]})`]), ...metrics]
  return { run: addErrors(withFields(run, { clearance: record }), warnings), report: record }
}
