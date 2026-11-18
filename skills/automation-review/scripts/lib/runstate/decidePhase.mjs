// Rules phase: extracted → decided-by-rules. Pure decide over the extracted Cases,
// then the write edge: each Case file is rewritten with its decision and prose, and
// rules.json records the pack version and the pending Cases (prior, rulesFired).
import { join } from 'node:path'
import { slug, validateCase } from '../../../../../lib/qa-review/index.mjs'
import { decide } from '../rules/decide.mjs'
import { addErrors, addPhase, transition } from './state.mjs'
import { writeJsonAtomic } from './runFolder.mjs'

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

export const rulesRecord = (rules, out) => ({
  apiVersion: 'automation-review/v1',
  kind: 'RulesResult',
  pack: { path: rules.path, sha: rules.sha },
  decided: out.decided.map((d) => ({ caseId: d.caseId, rule: d.decision.rulesFired[0], class: d.decision.class })),
  pending: out.pending,
  errors: out.errors,
})

const writeCases = (runDir, cases) =>
  Promise.all(cases.map((c) => writeJsonAtomic(join(runDir, 'cases', `${slug(c.caseId)}.json`), c)))

/**
 * @param ctx { runDir, clock, rules: { pack, compiled, sha, path }, builtins? }
 * @returns {Promise<{ run, cases, pending }>}
 */
export const decidePhase = async (ctx, run, { snapshots, cases }) => {
  const startedAt = isoNow(ctx.clock)
  const jobStates = jobStatesOf(snapshots, run.gather?.childBuilds ?? [])
  const out = decide(cases, ctx.rules, { decidedAt: startedAt, jobStates, builtins: ctx.builtins })
  const applied = applyDecisions(cases, out.decided)
  await writeCases(ctx.runDir, applied.cases.filter((c) => c.decision !== null))
  await writeJsonAtomic(join(ctx.runDir, 'rules.json'), rulesRecord(ctx.rules, out))
  const errors = [...out.errors.map((e) => `rules: ${e}`), ...applied.errors]
  const done = addErrors(addPhase(run, { name: 'rules', startedAt, endedAt: isoNow(ctx.clock) }), errors)
  const next = transition(done, 'decided-by-rules', isoNow(ctx.clock))
  if (!next.ok) throw new Error(next.error)
  return { run: next.run, cases: applied.cases, pending: out.pending }
}
