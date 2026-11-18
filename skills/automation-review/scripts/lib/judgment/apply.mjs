// Validated judge requests → decided cases (SPEC-judgment "After validation"). Pure.
// Each case whose own result validated goes through guard + assembly. After the repair round,
// G4 is per case: a case whose own check failed (validation.cases[caseId].ok === false) gets G4
// quoting its own first error; an output with no per-case verdict (missing, not JSON, not an
// object) gives every case G4 with the request's first error. Every updated case is checked
// with validateCase; a decision the contract rejects falls back to G4 (reported).
import { validateCase } from '../../../../../lib/qa-review/index.mjs'
import { assembleInvalid, assembleJudged } from './assemble.mjs'
import { safeText } from './resultRules.mjs'

const tally = (keys) => keys.reduce((acc, k) => ({ ...acc, [k]: (acc[k] ?? 0) + 1 }), {})

const rolesOf = (input, caseId) => (input.images ?? []).filter((i) => i.caseId === caseId).map((i) => i.role)

const resultFor = (output, caseId) => (Array.isArray(output?.results) ? output.results.find((r) => r?.caseId === caseId) : undefined)

// null = the case's own result validated; else the error its G4 note quotes.
const caseError = (validation, caseId) => {
  if (validation.ok) return null
  const own = validation.cases?.[caseId]
  if (!own) return validation.errors[0]
  return own.ok ? null : (own.errors[0] ?? validation.errors[0])
}

const assembled = (c, kase, decidedAt) => {
  const common = { kase, cluster: c.input.cluster, pending: c.input.priors?.[kase.caseId], versions: c.input.versions, decidedAt }
  const error = caseError(c.validation, kase.caseId)
  if (error === null) return assembleJudged({ ...common, result: resultFor(c.output, kase.caseId), imageRoles: rolesOf(c.input, kase.caseId) })
  return assembleInvalid({ ...common, error, judgeClass: resultFor(c.output, kase.caseId)?.class ?? null })
}

const withDecision = (kase, out) => ({ ...kase, decision: out.decision, prose: out.prose })

// The contract has the last word: a rejected decision becomes G4 naming the rejection.
const decideCase = (c, kase, decidedAt) => {
  const next = withDecision(kase, assembled(c, kase, decidedAt))
  const check = validateCase(next)
  if (check.ok) return { kase: next, errors: [] }
  const error = `decision rejected by the contract: ${safeText(check.errors[0], 200)}`
  const common = { kase, cluster: c.input.cluster, pending: c.input.priors?.[kase.caseId], versions: c.input.versions, decidedAt }
  const fallback = withDecision(kase, assembleInvalid({ ...common, error }))
  const reported = `judge: decision on ${kase.caseId} rejected (${check.errors.join('; ')})`
  if (validateCase(fallback).ok) return { kase: fallback, errors: [reported] }
  return { kase: null, errors: [reported, `judge: G4 fallback on ${kase.caseId} rejected too; case left undecided`] }
}

const decideRequest = (byId, decidedAt) => (c) => c.input.cases.map((pub) => {
  const kase = byId.get(pub.caseId)
  if (!kase) return { kase: null, errors: [`judge: no case file for ${pub.caseId}`] }
  return decideCase(c, kase, decidedAt)
})

const statsOf = (checked, cases) => ({
  requests: checked.length,
  valid: checked.filter((c) => c.validation.ok).length,
  invalid: checked.filter((c) => !c.validation.ok).length,
  cases: cases.length,
  byClass: tally(cases.map((k) => k.decision.class)),
  guardrails: tally(cases.flatMap((k) => k.decision.guardrails.map((g) => g.id))),
  decidedBy: tally(cases.map((k) => k.decision.decidedBy.split(':')[0])),
})

/**
 * @param {{ cases, checked: { request, input, output, validation }[], decidedAt }} args
 *   cases = the run's full-form cases; checked = every judge request with its frozen input,
 *   parsed output (or null) and validateOutput result
 * @returns {{ cases: Case[] (the decided ones), errors: string[], stats }}
 */
export const applyJudgment = ({ cases, checked, decidedAt }) => {
  const byId = new Map(cases.map((k) => [k.caseId, k]))
  const outcomes = checked.flatMap(decideRequest(byId, decidedAt))
  const decided = outcomes.flatMap((o) => (o.kase ? [o.kase] : []))
  return { cases: decided, errors: outcomes.flatMap((o) => o.errors), stats: statsOf(checked, decided) }
}
