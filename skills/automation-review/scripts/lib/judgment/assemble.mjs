// Decision assembly (SPEC-judgment "After validation", SPEC-review-contract "Decision"). Pure.
// A validated judge result → guard (rules/guard.mjs) → the case's Decision + Prose:
//   decidedBy  llm:<cluster>, or guardrail:<id> of the last guardrail that fired
//   versions   { pack, judge, model } from the frozen input; synth null (synthesis runs after the
//              decision and never changes it; its sha8 is run.json versions.synth)
//   rulesFired / prior from the rules.json pending entry
//   handTo     qa-test for POSSIBLE PROD, fix for SCRIPT, else null
//   doubt      the guardrail reasons and the rationale, when a guardrail fired or confidence is low
//   prose      the judge's prose with {{login}} kept (the renderer fills it), notes + guard notes
// assembleInvalid is G4: the request's output is still invalid after the repair round.
import { guard, invalidOutputGuard } from '../rules/guard.mjs'

const HAND_TO = Object.freeze({ 'POSSIBLE PROD': 'qa-test', SCRIPT: 'fix' })

const versionsOf = (v) => ({ pack: v.pack, judge: v.judge ?? null, synth: null, model: v.model ?? null })

const doubtOf = (ruling, result) => {
  if (ruling.guardrails.length === 0 && result.confidence !== 'low') return null
  return [...ruling.guardrails.map((g) => `${g.id}: ${g.reason}`), result.rationale].join(' — ')
}

const llmOf = (r) => ({
  class: r.class, confidence: r.confidence, rationale: r.rationale,
  productCorrect: typeof r.productCorrect === 'boolean' ? r.productCorrect : null, scriptReason: r.scriptReason ?? null,
})

const base = ({ cls, pending, versions, decidedAt }) => ({
  class: cls, knownRef: null, prior: pending?.prior ?? null, rulesFired: pending?.rulesFired ?? [],
  handTo: HAND_TO[cls] ?? null, versions: versionsOf(versions), decidedAt,
})

const decidedByOf = (guardrails, cluster) => (guardrails.length > 0 ? `guardrail:${guardrails.at(-1).id}` : `llm:${cluster}`)

const proseOf = (p, notes, cluster) => ({
  title: p.title, notes: [p.notes, ...notes].filter((s) => s !== '').join('\n'),
  steps: [...p.steps], expect: p.expect, actual: p.actual, authoredBy: `llm:${cluster}`,
})

/**
 * @param {{ kase, result, cluster, pending: { prior, rulesFired }|undefined, versions, imageRoles: string[], decidedAt }} args
 * @returns {{ decision, prose }}
 */
export const assembleJudged = ({ kase, result, cluster, pending, versions, imageRoles = [], decidedAt }) => {
  const ruling = guard({ result, prior: pending?.prior ?? null, signals: (kase.signals ?? []).map((s) => s.id), imageRoles })
  const { class: cls, guardrails, couldBeProduct } = ruling
  const b = base({ cls, pending, versions, decidedAt })
  const decision = {
    class: b.class, knownRef: null, decidedBy: decidedByOf(guardrails, cluster), prior: b.prior, rulesFired: b.rulesFired,
    llm: llmOf(result), guardrails, handTo: b.handTo, couldBeProduct, doubt: doubtOf(ruling, result), versions: b.versions, decidedAt,
  }
  return { decision, prose: proseOf(result.prose, ruling.notes, cluster) }
}

/**
 * G4: NOT ASSESSED, note "judge output invalid: <first error>".
 * @param {{ kase, cluster, pending, versions, error: string, judgeClass?: string|null, decidedAt }} args
 */
export const assembleInvalid = ({ pending, versions, error, judgeClass = null, decidedAt }) => {
  const ruling = invalidOutputGuard({ judgeClass, prior: pending?.prior ?? null, error })
  const b = base({ cls: ruling.class, pending, versions, decidedAt })
  const decision = {
    class: b.class, knownRef: null, decidedBy: 'guardrail:G4', prior: b.prior, rulesFired: b.rulesFired, llm: null,
    guardrails: ruling.guardrails, handTo: null, couldBeProduct: ruling.couldBeProduct, doubt: null, versions: b.versions, decidedAt,
  }
  const note = ruling.guardrails[0].reason
  return { decision, prose: { notes: note, steps: [], expect: '', actual: '', authoredBy: 'rule:G4' } }
}
