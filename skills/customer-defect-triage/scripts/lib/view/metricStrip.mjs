import {
  AI_PROPOSED, AI_PROPOSED_DISPLAY, ALL_TICKETS, ATTENTION, ESCALATED,
  NEEDS_REVIEW, NEEDS_REVIEW_DISPLAY, NO_PROGRESS,
} from './constants.mjs'

const countOf = (summaries, key) => summaries?.[key]?.count ?? 0

const card = (key, label, count) => Object.freeze({ key, label, count })

export const metricStripOf = ({ totalCount, attentionCount, summaries } = {}) => Object.freeze([
  card(ALL_TICKETS, ALL_TICKETS, totalCount ?? 0),
  card(ESCALATED, ESCALATED, countOf(summaries, ESCALATED)),
  card(ATTENTION, ATTENTION, attentionCount ?? 0),
  card(AI_PROPOSED, AI_PROPOSED_DISPLAY, countOf(summaries, AI_PROPOSED)),
  card(NEEDS_REVIEW, NEEDS_REVIEW_DISPLAY, countOf(summaries, NEEDS_REVIEW)),
  card(NO_PROGRESS, NO_PROGRESS, countOf(summaries, NO_PROGRESS)),
])
