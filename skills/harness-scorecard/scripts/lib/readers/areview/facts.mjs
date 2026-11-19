// areview row facts (SPEC-scorecard-areview §1). Pure. The keys mirror the Grok rows' facts where
// the meaning is the same (triage, hand, fallbackReason, handAt, known, jiraKeys), so the existing
// pipeline metrics compute over areview rows unchanged.
import { decidedByFamily } from '../../../../../../lib/qa-review/index.mjs'
import { fallbackReason, normalizeVerdict } from '../grok/verdicts.mjs'

const TRIAGE = Object.freeze({
  'POSSIBLE PROD': 'possible-prod', SCRIPT: 'script', IMAGE: 'image', ENV: 'env', KNOWN: 'known', 'NOT ASSESSED': 'not-assessed',
})

/** The first call's class token → the scorecard triage enum, or null for an unknown token. */
export const triageOf = (cls) => TRIAGE[cls] ?? null

const NO_HAND = Object.freeze({ hand: null, fallbackReason: null, handAt: null, handVerdict: null, inherited: null, known: false, jiraKeys: [] })

/**
 * A final HandResult record (or null) → hand facts. The verdict goes through the Grok normalizer
 * (the class refines a bare FAIL); SKIPPED_KNOWN marks the call known and sets no hand verdict.
 * inherited: the record is a representative's verdict copied to this sibling call.
 */
export const handFacts = (record, inherited) => {
  if (!record) return NO_HAND
  const normalized = normalizeVerdict(record.verdict, record.class ?? record.verdict)
  const jiraKeys = typeof record.jira === 'string' ? [record.jira] : []
  const base = { handAt: record.when, handVerdict: record.verdict, inherited, jiraKeys }
  if (normalized.ok && normalized.verdict === 'known') return { ...NO_HAND, ...base, known: true }
  const hand = normalized.ok ? normalized.verdict : null
  return { ...base, hand, fallbackReason: hand === 'fallback' ? fallbackReason(record.verdict) : null, known: false }
}

const RULE_ID = /^rule:(.+)$/

const ruleOf = (decidedBy, family, decision) => {
  if (family === 'rule') return RULE_ID.exec(decidedBy)?.[1] ?? null
  return family === 'owner' ? decision?.rulesFired?.[0] ?? null : null
}

/** decidedBy family, rule id, guardrails fired and the eval versions of the first call. */
export const decisionFacts = (decidedBy, decision) => {
  const family = decidedByFamily(decidedBy)
  return {
    decidedBy: family,
    rule: ruleOf(decidedBy, family, decision),
    rulesFired: decision ? [...(decision.rulesFired ?? [])] : null,
    guardrails: decision ? (decision.guardrails ?? []).map((g) => ({ id: g.id, from: g.from, to: g.to })) : null,
    versions: decision?.versions ? { ...decision.versions } : null,
  }
}

const ROLES = ['baseline', 'test', 'diff']
const IMAGE_KIND = /^spectre-(baseline|test|diff)$/

// Spectre sets from the evidence list: a spectre-run entry opens a set, its images follow it.
const spectreSets = (evidence) => evidence.reduce((sets, e) => {
  if (e.kind === 'spectre-run') return [...sets, []]
  const m = IMAGE_KIND.exec(e.kind)
  return m && sets.length > 0 ? [...sets.slice(0, -1), [...sets.at(-1), m[1]]] : sets
}, [])

/** null for a case without a screenshot mismatch; else whether every Spectre set has all three images. */
export const visualComplete = (kase) => {
  if (!(kase.signals ?? []).some((s) => s.id === 'screenshot-mismatch')) return null
  const sets = spectreSets(kase.evidence ?? [])
  return sets.length > 0 && sets.every((roles) => ROLES.every((role) => roles.includes(role)))
}

const CLEARANCE_KEYS = ['failBuild', 'passBuild', 'failCommit', 'passCommit', 'specChanged', 'productVersion']

/** The latest clearance outcome naming `caseId` as its call, as plain facts, or null. */
export const clearanceFacts = (caseId, outcomes) => {
  const mine = outcomes.filter((o) => o.event === 'clearance' && (o.value?.call ?? o.settles) === caseId)
  const latest = mine.toSorted((a, b) => String(a.observedAt).localeCompare(String(b.observedAt))).at(-1)
  if (!latest) return null
  return {
    attribution: latest.value.attribution ?? null, observedAt: latest.observedAt,
    ...Object.fromEntries(CLEARANCE_KEYS.map((key) => [key, latest.value[key] ?? null])),
  }
}
