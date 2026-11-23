// Rules phase: extracted → decided-by-rules. buildHistory first (its I/O, history.json),
// then pure decide over the extracted Cases with the known/hand/carry/duplicate built-ins (the
// registry arrives loaded and validated in ctx.registry; none = empty), then the write
// edge: each Case file with a decision or an attached hand result (the recent one, or a duplicate's earlier one)
// is rewritten, and
// rules.json records the pack version, the pending Cases (prior, rulesFired) and the
// registry's matched and expired entries.
import { join } from 'node:path'
import { slug, validateCase } from '../../../../../lib/qa-review/index.mjs'
import { decide } from '../rules/decide.mjs'
import { attachRecentHand, handRule } from '../rules/hand.mjs'
import { carryRule } from '../rules/carry.mjs'
import { attachDuplicateHand, duplicateRule, duplicatesOf } from '../rules/duplicate.mjs'
import { knownRecord, knownRule } from '../rules/known.mjs'
import { buildHistory, historyRecord } from './history.mjs'
import { addErrors, addPhase, transition } from './state.mjs'
import { writeJsonAtomic } from './runFolder.mjs'
import { phaseTracer } from './measure.mjs'

const isoNow = (clock) => clock().toISOString().replace(/\.\d{3}Z$/, 'Z')

const CHILD_STATES = Object.freeze({ FAILURE: 'failed', UNSTABLE: 'unstable', ABORTED: 'aborted', SUCCESS: 'passed' })

/** job → snapshot state (first view wins); gathered MultiJob children from their build result. */
export const jobStatesOf = (snapshots, childBuilds = []) => {
  const children = childBuilds.map((c) => [c.job, CHILD_STATES[c.build?.result] ?? 'failed'])
  const views = snapshots.map((s) => [s.job, s.state])
  // fromEntries keeps the last entry: reversed, the first view (then the first child) wins.
  return Object.fromEntries([...views, ...children].reverse())
}

/** Cases with the decided ones' decision and prose set; a decision the contract rejects is dropped and reported. */
export const applyDecisions = (cases, decided) => {
  const byId = new Map(decided.map((d) => [d.caseId, d]))
  return cases.reduce((acc, kase) => {
    const d = byId.get(kase.caseId)
    if (!d) return { ...acc, cases: [...acc.cases, kase] }
    const next = { ...kase, decision: d.decision, prose: d.prose }
    const check = validateCase(next)
    if (check.ok) return { ...acc, cases: [...acc.cases, next] }
    return { cases: [...acc.cases, kase], errors: [...acc.errors, `rules: decision on ${kase.caseId} rejected: ${check.errors.join('; ')}`] }
  }, { cases: [], errors: [] })
}

export const rulesRecord = (rules, out, known = null) => ({
  apiVersion: 'automation-review/v1',
  kind: 'RulesResult',
  pack: { path: rules.path, sha: rules.sha },
  decided: out.decided.map((d) => ({ caseId: d.caseId, rule: d.decision.rulesFired[0], class: d.decision.class })),
  pending: out.pending,
  errors: out.errors,
  known,
})

const writeCases = (runDir, cases) =>
  Promise.all(cases.map((c) => writeJsonAtomic(join(runDir, 'cases', `${slug(c.caseId)}.json`), c)))

const DEFAULT_PARAMS = Object.freeze({ handWindowDays: 3, carryForwardMaxDays: 14, duplicateWindowDays: 7 })

// The run folder is <dataRoot>/output/automation-review/<profile>/<folder>.
const dataRootOf = (ctx) => ctx.dataRoot ?? join(ctx.runDir, '..', '..', '..', '..')

// History I/O (earlier runs, outcomes, git) happens here, before the pure decide.
// windowDays: R-DUP sees every call in its window, not only the shown five.
const historyFor = async (ctx, run, cases, windowDays) => {
  const build = ctx.buildHistory ?? buildHistory
  const history = await build({ cases, dataRoot: dataRootOf(ctx), profile: ctx.profile, runId: ctx.runId ?? run.runId, io: { git: ctx.io?.git }, windowDays })
  const record = historyRecord(ctx.runId ?? run.runId, history)
  await writeJsonAtomic(join(ctx.runDir, 'history.json'), record)
  return { entries: history.entries, report: { runsRead: history.runsRead.length, stats: record.stats, warnings: history.warnings } }
}

/** The family 2–4b built-ins: registry, then history (injected `ctx.builtins` override them). */
export const historyBuiltins = (entries, asOf, params, overrides = {}, registry = null) => {
  const ctx = { history: entries, asOf, params: { ...DEFAULT_PARAMS, ...params } }
  return { known: knownRule({ loaded: registry, asOf }), hand: handRule(ctx), carry: carryRule(ctx), duplicate: duplicateRule(ctx), ...overrides }
}

/**
 * @param ctx { runDir, runId?, dataRoot?, profile, io?, clock, rules: { pack, compiled, sha, path },
 *   registry?: loadRegistry(...) result, builtins?, buildHistory? }
 * @returns {Promise<{ run, cases, pending, history, known, duplicates }>}
 */
export const decidePhase = async (ctx, run, { snapshots, cases }) => {
  const trace = phaseTracer(ctx.runDir, ctx.runId ?? run.runId)
  const startedAt = isoNow(ctx.clock)
  trace('rules', 'open', startedAt)
  const params = { ...DEFAULT_PARAMS, ...ctx.rules.pack.params }
  const history = await historyFor(ctx, run, cases, params.duplicateWindowDays)
  const withHand = attachRecentHand(cases, history.entries, run.reviewDate, params.handWindowDays)
  const jobStates = jobStatesOf(snapshots, run.gather?.childBuilds ?? [])
  const registry = ctx.registry ?? null
  const builtins = historyBuiltins(history.entries, run.reviewDate, params, ctx.builtins, registry)
  const out = decide(withHand, ctx.rules, { decidedAt: startedAt, jobStates, builtins })
  const applied = applyDecisions(withHand, out.decided)
  const finalCases = attachDuplicateHand(applied.cases, history.entries, run.reviewDate, params)
  const known = knownRecord(registry, finalCases, run.reviewDate)
  await writeCases(ctx.runDir, finalCases.filter((c) => c.decision !== null || c.hand !== null))
  await writeJsonAtomic(join(ctx.runDir, 'rules.json'), rulesRecord(ctx.rules, out, known))
  const errors = [...out.errors.map((e) => `rules: ${e}`), ...applied.errors]
  const endedAt = isoNow(ctx.clock)
  trace('rules', 'close', endedAt)
  const done = addErrors(addPhase(run, { name: 'rules', startedAt, endedAt }), errors)
  const next = transition(done, 'decided-by-rules', isoNow(ctx.clock))
  if (!next.ok) throw new Error(next.error)
  const duplicates = duplicatesOf(finalCases, history.entries, run.reviewDate, params)
  return { run: next.run, cases: finalCases, pending: out.pending, history: history.report, known, duplicates }
}
