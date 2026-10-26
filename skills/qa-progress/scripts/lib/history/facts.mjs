import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
export const factRevision = fact => fact.revisionKind === 'immutable-event' ? 'merge' : fact.revision
export const factKey = fact => digestValue([fact.identity, factRevision(fact)])
const pick = (value, keys) => Object.fromEntries(keys.filter(key => value[key] !== undefined).map(key => [key, value[key]]))
const rows = items => (items ?? []).map(row => pick(row, ['id', 'verdict', 'jira', 'kind']))
function payloadOf(member) {
  const payload = pick(member, ['issueId', 'key', 'kind', 'time', 'number', 'outcome', 'code', 'aiLabels', 'hasLabel',
    'reporterIsOwner', 'q4Tracked', 'feature', 'run', 'startedAt', 'runState', 'inProgress', 'sourceBytesHash'])
  return member.summary ? { ...payload, summary: { tc: member.summary.tc,
    ...Object.fromEntries(['trueFails', 'falseFails', 'awaiting', 'blocked'].map(key => [key, rows(member.summary[key])])) } } : payload
}
export function observationOf(member, definition, observedAt) {
  const payload = payloadOf(member)
  const transport = definition.transport ?? 'jira'
  const scope = { jira: 'strategyagile.atlassian.net', github: 'mstr-kiai/web-dossier', 'qa-plans': 'qa-plans' }[transport]
  const entity = member.number ?? member.issueId ?? member.key
  const identity = `${transport}:${scope}:${entity}:${member.kind}`
  const immutable = member.kind === 'pull-request'
  const hash = digestValue(payload)
  return { identity, entity: `${transport}:${scope}:${entity}`, factType: member.kind,
    revision: immutable ? 'merge' : hash, revisionKind: immutable ? 'immutable-event' : 'current-snapshot',
    hash, eventAt: member.time, observedAt, payload }
}
