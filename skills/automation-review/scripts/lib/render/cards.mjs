// Cases → cards (one per cluster and class; job-level cases alone) and a MultiJob
// parent's child list. Pure. Card ids c1… follow page order: profile view order,
// then job, build, contract class order, first TC id. A pending case shows its rule
// prior (rules.json pending entry) next to "pending judgment".
import { CLASS_ORDER, display, isJobLevelTcId } from '../../../../../lib/qa-review/index.mjs'

export const PENDING_NOTE = 'pending judgment'

export const isJobLevelCase = (kase) => isJobLevelTcId(kase.tcId, kase.job)
export const caseClass = (kase) => kase.decision?.class ?? 'NOT ASSESSED'
const knownRefOf = (kase) => kase.decision?.knownRef ?? null
/** "pending judgment", plus the rule prior (or the disagreeing rule ids) when rules fired. */
export const pendingNote = (entry) => {
  if (!entry || entry.rulesFired.length === 0) return PENDING_NOTE
  const ids = entry.rulesFired.join(', ')
  return entry.prior ? `${PENDING_NOTE} — rule prior: ${entry.prior} (${ids})` : `${PENDING_NOTE} — rule priors disagree (${ids})`
}

const noteOf = (kase, priors) => (kase.decision ? kase.prose?.notes ?? '' : pendingNote(priors.get(kase.caseId)))

const groupKey = (priors) => (kase) =>
  isJobLevelCase(kase)
    ? `job|${kase.caseId}`
    : [kase.cluster, caseClass(kase), knownRefOf(kase), kase.decision ? 'decided' : 'pending', noteOf(kase, priors)].join('|')

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

const cardOf = (priors) => (cases) => {
  const sorted = cases.toSorted((a, b) => byText(a.tcId, b.tcId))
  const first = sorted[0]
  return {
    view: first.source,
    job: first.job,
    build: first.build,
    class: caseClass(first),
    knownRef: knownRefOf(first),
    decided: first.decision != null,
    jobLevel: isJobLevelCase(first),
    note: noteOf(first, priors),
    cases: sorted,
  }
}

const viewRank = (views) => (view) => {
  const i = views.indexOf(view)
  return i < 0 ? views.length : i
}

const compareCards = (rank) => (a, b) =>
  rank(a.view) - rank(b.view) || byText(a.view, b.view) || byText(a.job, b.job) ||
  a.build.number - b.build.number || CLASS_ORDER[a.class] - CLASS_ORDER[b.class] || byText(a.cases[0].tcId, b.cases[0].tcId)

/**
 * @param {string[]} views profile source view names, in order
 * @param {{ caseId, prior, rulesFired }[]} pending rules.json pending entries
 */
export const buildCards = (cases, views, pending = []) => {
  const priors = new Map(pending.map((p) => [p.caseId, p]))
  return [...Map.groupBy(cases, groupKey(priors)).values()]
    .map(cardOf(priors))
    .toSorted(compareCards(viewRank(views)))
    .map((card, i) => Object.freeze({ id: `c${i + 1}`, ...card }))
}

/** Card title until judge prose exists: first TC's title (+n more); job-level: job #n — reason. */
export const cardTitle = (card) => {
  const first = card.cases[0]
  if (card.jobLevel) return `${card.job} #${card.build.number} — ${first.title.unresolved ?? display(first.title)}`
  const more = card.cases.length > 1 ? ` (+${card.cases.length - 1} more)` : ''
  return `${display(first.title)}${more}`
}

const cardFor = (cards, job, number) => cards.find((c) => c.job === job && c.build.number === number)?.id ?? null

const childState = (child) => (child.gathered ? 'gathered' : child.skipped)

const parentCardId = (cards, parentKey) => {
  const own = cards.filter((c) => `${c.job}#${c.build.number}` === parentKey)
  return (own.find((c) => c.jobLevel) ?? own[0])?.id ?? null
}

/** The run.json gather.children of `card`'s job#build (listed on one card per parent). */
export const childLines = (card, children, cards) =>
  children
    .filter((child) => parentCardId(cards, child.parent) === card.id)
    .map((child) => ({ job: child.job, number: child.number, state: childState(child), cardId: cardFor(cards, child.job, child.number) }))
