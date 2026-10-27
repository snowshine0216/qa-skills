import { normalizeReviewItem } from '../review/automation.mjs'
import { JIRA_SITE } from '../sources/definitions.mjs'
import { canonicalJson } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
const timestamp = value => value ? Date.parse(value) : NaN
const semantic = item => canonicalJson(Object.fromEntries(Object.entries(item).filter(([key]) =>
  !['sourceId', 'sourceRef', 'sourceSha256', 'intakeSourceId', 'labelObservations'].includes(key))))
const commonFields = values => Object.fromEntries(Object.entries(values[0] ?? {}).filter(([key, value]) =>
  values.every(item => canonicalJson(item?.[key]) === canonicalJson(value))))
function currentRevision(revisions) {
  if (revisions.length === 1) return { ...revisions[0], revisionStatus: 'single', revisions }
  const knownOrder = revisions.every(item => Number.isFinite(timestamp(item.observedAt)))
  const latest = knownOrder ? Math.max(...revisions.map(item => timestamp(item.observedAt))) : null
  const candidates = knownOrder ? revisions.filter(item => timestamp(item.observedAt) === latest) : revisions
  if (knownOrder && new Set(candidates.map(semantic)).size === 1) {
    return { ...candidates[0], revisionStatus: 'latest-observed', revisions }
  }
  const base = revisions[0]
  return { id: base.id, stream: base.stream, kind: base.kind, key: base.key,
    title: commonFields(revisions).title ?? 'Observation order or latest facts conflict — expand revisions',
    eventTime: commonFields(revisions).eventTime ?? null, sourceRef: commonFields(revisions).sourceRef ?? null, observedAt: null,
    outcome: commonFields(revisions).outcome ?? null, reason: 'No unambiguous latest observation; all retained revisions are shown.',
    revisionStatus: 'ambiguous', metadata: { ...commonFields(revisions.map(item => item.metadata)), observationOrder: 'unknown or conflicting' }, revisions }
}
function providerOf(item) {
  if (item.metadata?.provider) return item.metadata.provider
  const knownRcaSource = item.stream === 'rca' && item.kind === 'rca-candidate' && item.sourceId === 'rca-candidates'
  const fallback = knownRcaSource ? JIRA_SITE : item.sourceRef ? 'retained-evidence' : item.sourceId ?? 'unknown-provider'
  try {
    const reference = new URL(item.sourceRef)
    const entityReference = /^https?:$/.test(reference.protocol) && /^\/(?:browse\/[^/]+|rest\/api\/[^/]+\/issue\/[^/]+)\/?$/.test(reference.pathname)
    return knownRcaSource && !entityReference ? JIRA_SITE : reference.hostname || fallback
  } catch { return fallback }
}

const familyKey = item => canonicalJson([providerOf(item), item.stream, item.kind, item.key, item.eventTime ?? null])
function identityOf(item, family) {
  const ids = [...new Set(family.map(row => row.metadata?.issueId).filter(Boolean).map(String))]
  const identity = ids.length === 1 ? `issue:${ids[0]}` : item.metadata?.issueId ? `issue:${item.metadata.issueId}` : item.metadata?.logicalId ?? item.id
  return { identity, ambiguous: ids.length > 1 }
}
export function currentItems(input) {
  const rows = input.map(normalizeReviewItem)
  const families = rows.reduce((result, item) => ({ ...result, [familyKey(item)]: [...(result[familyKey(item)] ?? []), item] }), {})
  const groups = rows.reduce((result, item) => {
    const identity = identityOf(item, families[familyKey(item)])
    const key = item.automationIdentity ? canonicalJson(['pull-request', item.automationIdentity, item.eventTime ? Date.parse(item.eventTime) : null]) :
      canonicalJson([providerOf(item), item.stream, item.kind, identity.identity, item.eventTime ?? null])
    const prior = result[key]
    return { ...result, [key]: { revisions: [...(prior?.revisions ?? []), item], ambiguous: identity.ambiguous || prior?.ambiguous, canonicalPrId: item.automationIdentity ? key : null } }
  }, {})
  return Object.values(groups).map(group => ({ ...normalizeReviewItem(currentRevision(group.revisions)),
    ...(group.canonicalPrId ? { id: group.canonicalPrId, automationIdentity: group.revisions[0].automationIdentity } : {}),
    aliases: [...new Set(group.revisions.map(item => item.id))], identityStatus: group.ambiguous ? 'ambiguous' : 'resolved' }))
}
