import { assertProfileSnapshot } from './profile.mjs'
import { monthlyAuthoringManifest } from '../monthly/authoring.mjs'
import { buildDispatchRequest } from '../../../dispatchEnvelope.mjs'
import { digestValue } from '../../evidence/codec.mjs'
import { requiredFacts } from './detail.mjs'
import { materialChanges } from './bindings.mjs'

export function authoringManifest(snapshot, selector = 'weekly') {
  const profile = assertProfileSnapshot(snapshot, selector)
  if (profile.selector === 'monthly') return monthlyAuthoringManifest(snapshot)
  return { requests: [buildDispatchRequest({ args: { label: 'Weekly alignment and shared evidence', output_format: 'markdown',
    task: `Author paired FINAL Markdown: Weekly QA and AI Alignment and Outcome and Evidence Record.\n` +
      `Use only the retained projection. Preserve all six goals, complete adverse and missing census, exact links and claim limits.\n` +
      `Select up to three decision-relevant reviewed results, including negative evidence. Supply both documents and honest origin.\n` +
      `Required visible fact rows and links: ${JSON.stringify(requiredFacts(snapshot.projection))}\n` +
      `Weekly: risks/evidence/consequence/owner/action/next update; reviewed evidence; six goals; census/sources; AI resources; ` +
      `knowledge/reliability; decisions/options/recommendation; proposed priorities/tradeoff; feedback.\n` +
      `Detail: initiative/scope; people/alignment; baseline/definitions/measurement; acceptance; results/resources; ` +
      `adoption/retrieval/release; limitations; decision/next step; exact evidence links.\n` +
      `Retain event/extraction/preparation/adoption/review clocks; partial periods; zero/unknown/NA/no qualifying distinctions; ` +
      `conditional measures beside full census; all attempts/actors and owning deduplication; raw source declarations stay labeled. ` +
      `Preserve customer maturity/comparability, AI quality/critical-error/follow-up, actual ranking/reference truth/access principal paths, ` +
      `training overdue history, CI initial/eventual/exposure/deltas, negative feedback and owning prevention gates. ` +
      `No attainment, causal saving, actual bill, customer recovery, sending, acknowledgment, usefulness or action follows from a draft. ` +
      `Ten-minute review target never waives proof. Do not hide adverse census by selecting only favorable results.\n` +
      `Binding: ${JSON.stringify(snapshot.authoringBinding)}\nProjection: ${JSON.stringify(snapshot.projection)}` } })] }
}
export function checkpoint(request, period, projection, previous, selector = 'weekly') {
  assertProfileSnapshot({ projection }, selector)
  const sourceSetDigest = digestValue(projection.bindings)
  const authoringBinding = { reportId: request.id, period, asOf: request.asOf, sourceSetDigest }
  const requestDigest = digestValue({ authoringBinding, projection, preparedAt: request.preparedAt })
  return { domainVersion: 'q4-report/v1', reportId: request.id, phase: 'awaiting-authoring',
    asOf: request.asOf, preparedAt: request.preparedAt, period, projection, sourceSetDigest, requestDigest,
    authoringBinding: { ...authoringBinding, requestDigest }, documents: null, review: { state: 'pending' },
    materialChanges: materialChanges(previous?.snapshot, projection, false, selector),
    lineage: { kind: previous ? request.changeKind ?? 'correction' : 'initial', predecessorRevision: previous?.revisionId ?? null },
    preparationRequestDigest: digestValue(request),
    communication: Object.fromEntries(['send', 'acknowledgment', 'usefulness', 'action'].map(key =>
      [key, { state: 'unknown', reason: 'No independent communication evidence supplied' }])) }
}
