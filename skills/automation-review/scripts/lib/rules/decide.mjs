// L2 decide (SPEC-rule-engine "Evaluation order"). Pure.
//   1 not-assessed (pack) → 2 known → 3 hand → 4 carry-forward (built-ins, injected;
//   default "no match") → 5 env (pack) → 6 priors (pack, non-terminal).
// The first terminal match wins. Disagreeing priors → prior null with every id fired.
// A job-level case may only be NOT ASSESSED or ENV (contract JOB_LEVEL_CLASSES): a terminal
// rule of any other class still decides it as NOT ASSESSED, its class kept as a note prefix.
import { isJobLevelTcId, JOB_LEVEL_CLASSES } from '../../../../../lib/qa-review/index.mjs'
import { caseFacts } from './caseFacts.mjs'
import { fillNote } from './notes.mjs'
import { matchesWhen } from './predicates.mjs'

const NO_MATCH = () => null
const BUILTIN_ORDER = Object.freeze(['known', 'hand', 'carry'])

const byCaseId = (a, b) => (a.caseId < b.caseId ? -1 : a.caseId > b.caseId ? 1 : 0)

// The signal a note's {signal.*} refers to: the first case signal the rule named.
const signalFor = (rule, facts) => {
  const named = [...(rule.when.signalsAny ?? []), ...(rule.when.signalsAll ?? [])]
  return facts.signals.find((s) => named.includes(s.id)) ?? facts.signals.find((s) => !s.id.startsWith('retry-')) ?? null
}

const noteVars = (rule, facts) => {
  const signal = signalFor(rule, facts)
  return {
    job: facts.job, build: facts.build, tcId: facts.tcId, jobState: facts.jobState, retry: facts.retry,
    'signal.id': signal?.id, 'signal.evidence': signal?.evidence,
    'unresolved.console': facts.unresolved.console, children: facts.children,
  }
}

const decision = ({ cls, knownRef = null, ruleId, decidedBy, sha, decidedAt }) => ({
  class: cls, knownRef, decidedBy: decidedBy ?? `rule:${ruleId}`, prior: null, rulesFired: [ruleId], llm: null,
  guardrails: [], handTo: null, couldBeProduct: cls === 'POSSIBLE PROD', doubt: null,
  versions: { pack: sha, judge: null, synth: null, model: null }, decidedAt,
})

const prose = (notes, ruleId) => ({ notes, steps: [], expect: '', actual: '', authoredBy: `rule:${ruleId}` })

// Contract: a job-level case is NOT ASSESSED or ENV; another class survives as a note prefix.
const forCase = (kase, hit) => {
  if (!isJobLevelTcId(kase.tcId, kase.job) || JOB_LEVEL_CLASSES.includes(hit.cls)) return hit
  return { ...hit, cls: 'NOT ASSESSED', knownRef: null, note: `${hit.cls}: ${hit.note}` }
}

const decided = (kase, hit, ctx) => {
  const h = forCase(kase, hit)
  return { caseId: kase.caseId, decision: decision({ ...h, sha: ctx.sha, decidedAt: ctx.decidedAt }), prose: prose(h.note, h.ruleId) }
}

// First matching pack rule of `family` whose note fills; unfillable notes become errors.
const firstPackHit = (family, facts, ctx) =>
  ctx.pack.rules
    .filter((r) => r.family === family && matchesWhen(r.when, ctx.compiled[r.id], facts))
    .reduce((acc, r) => {
      if (acc.hit) return acc
      const note = fillNote(r.then.note, noteVars(r, facts))
      if (!note.ok) return { ...acc, errors: [...acc.errors, `rule ${r.id} on ${facts.caseId}: ${note.error}`] }
      return { ...acc, hit: { cls: r.then.class, ruleId: r.id, note: note.text } }
    }, { hit: null, errors: [] })

const builtinHit = (kase, facts, ctx) => {
  for (const name of BUILTIN_ORDER) {
    const out = (ctx.builtins[name] ?? NO_MATCH)(kase, facts, ctx)
    if (out) return { cls: out.class, knownRef: out.knownRef ?? null, ruleId: out.ruleId, note: out.note, decidedBy: out.decidedBy }
  }
  return null
}

const pendingOf = (kase, facts, ctx) => {
  const fired = ctx.pack.rules.filter((r) => r.family === 'prior' && matchesWhen(r.when, ctx.compiled[r.id], facts))
  const priors = [...new Set(fired.map((r) => r.then.prior))]
  return { caseId: kase.caseId, prior: priors.length === 1 ? priors[0] : null, rulesFired: fired.map((r) => r.id) }
}

const decideOne = (kase, ctx) => {
  const facts = { ...caseFacts(kase, ctx.jobStates[kase.job] ?? 'failed'), caseId: kase.caseId }
  const na = firstPackHit('not-assessed', facts, ctx)
  if (na.hit) return { decided: decided(kase, na.hit, ctx), errors: na.errors }
  const builtin = builtinHit(kase, facts, ctx)
  if (builtin) return { decided: decided(kase, builtin, ctx), errors: na.errors }
  const env = firstPackHit('env', facts, ctx)
  const errors = [...na.errors, ...env.errors]
  if (env.hit) return { decided: decided(kase, env.hit, ctx), errors }
  return { pending: pendingOf(kase, facts, ctx), errors }
}

/**
 * @param cases Cases with signals
 * @param loaded loadPack(...) result: { pack, sha, compiled }
 * @param opts { decidedAt, jobStates?: { [job]: state }, builtins?: { known, hand, carry } }
 * @returns {{ decided: { caseId, decision, prose }[], pending: { caseId, prior, rulesFired }[], errors: string[] }}
 */
export const decide = (cases, loaded, opts) => {
  const ctx = { pack: loaded.pack, compiled: loaded.compiled, sha: loaded.sha, decidedAt: opts.decidedAt,
    jobStates: opts.jobStates ?? {}, builtins: opts.builtins ?? {} }
  const results = cases.toSorted(byCaseId).map((kase) => decideOne(kase, ctx))
  return {
    decided: results.flatMap((r) => (r.decided ? [r.decided] : [])),
    pending: results.flatMap((r) => (r.pending ? [r.pending] : [])),
    errors: results.flatMap((r) => r.errors),
  }
}
