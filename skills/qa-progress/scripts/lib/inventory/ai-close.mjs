import { AI_CLOSE_LABEL } from '../sources/definitions.mjs'
import { utc8InstantOf } from './time.mjs'

// T13-03 (spec (b)/(d), amendment R10): one AI-close source member per issue key. The label source gives signal
// `label`, the miss check `miss-scan`; only the label's presence is kept, not the issue's other labels.

export function projectAiClose(issue, definition) {
  const fields = issue.fields ?? {}
  return { issueId: String(issue.id), key: issue.key, membership: 'member', reason: `matches-${definition.sourceId}-query`,
    signal: definition.signal, hasLabel: (fields.labels ?? []).includes(AI_CLOSE_LABEL), status: fields.status?.name ?? null,
    resolution: fields.resolution?.name ?? null, resolvedAt: utc8InstantOf(fields.resolutiondate) }
}

// R10 Q1: an issue returned twice (e.g. on two pages) is one member.
export const uniqueByKey = issues => issues.filter((issue, index) => issues.findIndex(other => other.key === issue.key) === index)
