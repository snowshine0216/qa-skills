import { boundExcerpt } from './excerpts.mjs'

const OUTCOME_LESSON = Object.freeze({
  root_cause_identified: 'rootCause',
  workaround_identified: 'workaround',
})

const lessonItem = (observation) => ({
  evidenceId: observation.evidenceId,
  excerpt: boundExcerpt(observation.excerpt),
  authorKind: observation.authorKind ?? null,
  environment: observation.environment ?? null,
  sourceKind: observation.sourceKind ?? null,
  ...(observation.fixReference ? { fixReference: observation.fixReference } : {}),
})

const acceptedFact = (fact) => ({
  accountId: fact.accountId,
  evidenceId: fact.evidenceId,
  acceptedAt: fact.acceptedAt,
})

export const emptyLessons = () => ({
  rootCause: [],
  workaround: [],
  fix: [],
  acceptedOwnershipFacts: [],
})

export const buildLessons = ({ observations, ownerFeedback }) => {
  const lessons = emptyLessons()
  for (const observation of observations) {
    const key = OUTCOME_LESSON[observation.outcome]
    if (key) lessons[key] = [...lessons[key], lessonItem(observation)]
  }
  return {
    ...lessons,
    acceptedOwnershipFacts: (ownerFeedback?.accepted ?? []).map(acceptedFact),
  }
}

export const buildProvenance = (observations) => observations.map((observation) => ({
  evidenceId: observation.evidenceId,
  sourceKind: observation.sourceKind ?? null,
  createdAt: observation.createdAt ?? null,
  authorKind: observation.authorKind ?? null,
  environment: observation.environment ?? null,
}))
