import { adfToText } from '../../../../../lib/jira/adf.mjs'
import { extractPrsFromComments } from '../analytics/prDiscovery.mjs'

export const COMPLAINT_SCHEMA_VERSION = 'customer-defect-trends-complaint/v1'
const PLAN_RE = /https?:\/\/[^\s"'<>]+\/view\?key=[A-Z][A-Z0-9]*-?[0-9]+/g

export function planHref(link) {
  if (typeof link === 'string') return link
  return typeof link?.href === 'string' ? link.href : null
}

const listed = (value) => (Array.isArray(value) ? value : [])
const textOf = (value) => {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object') return adfToText(value) ?? ''
  return ''
}

function sourceFrom(lineage) {
  const source = lineage?.source
  if (source?.kind && source?.id) {
    return {
      sourceKind: source.kind, sourceId: source.id, sourceRelease: source.release ?? null,
    }
  }
  return { sourceKind: null, sourceId: null, sourceRelease: null }
}

function commentItems(comments) {
  if (Array.isArray(comments)) return comments
  return listed(comments?.items)
}

function planLinksFrom(items) {
  return items.flatMap((row) => {
    const matches = [...textOf(row?.body ?? row?.bodyText).matchAll(PLAN_RE)]
    return matches.map((match) => ({
      href: match[0],
      provenance: { commentId: String(row.id), locator: `comment:${row.id}` },
    }))
  })
}

function artifactReason({ prs, fixRecord }) {
  if (fixRecord) return 'fixing-artifact-is-not-affected-artifact'
  if (prs.length > 0) return 'pr-link-is-not-affected-artifact'
  return 'not-supplied'
}

export function buildComplaintContext({
  record, issue, comments, lineage, decisions, sourceRefs = {},
} = {}) {
  void decisions
  const items = commentItems(comments)
  const prs = [...extractPrsFromComments(items), ...listed(sourceRefs.prs)]
  const fixRecord = sourceRefs.fixRecord ?? sourceRefs.containment ?? null
  const observed = textOf(issue?.fields?.description)
  const digest = sourceRefs.sourceDigest ?? null
  const complete = comments?.complete === true && comments?.truncated !== true
  const source = sourceFrom(lineage)
  return Object.freeze({
    schemaVersion: COMPLAINT_SCHEMA_VERSION,
    key: record?.key ?? issue?.key ?? null,
    featureKey: source.sourceKind === 'feature' ? source.sourceId : null,
    ...source,
    reportBuild: record?.reportBuild ?? null,
    behaviorContract: observed === '' ? null : Object.freeze({
      observed, expected: null, evidenceIds: digest == null ? [] : [digest],
    }),
    planLinks: planLinksFrom(items),
    qaKeys: listed(sourceRefs.qaKeys),
    predecessors: listed(sourceRefs.predecessors),
    sharedSuites: listed(sourceRefs.sharedSuites),
    surface: issue?.fields?.surface ?? sourceRefs.surface ?? null,
    configuration: issue?.fields?.configuration ?? sourceRefs.configuration ?? null,
    affectedArtifact: null,
    introducingChange: null,
    confluence: sourceRefs.confluence ?? null,
    xmind: sourceRefs.xmind ?? null,
    codeRole: 'unknown',
    resultingFields: prs.length > 0 ? Object.freeze(['candidatePrLinks']) : Object.freeze([]),
    provenance: Object.freeze({
      sourceKind: Object.freeze({
        sourceDigest: digest, locator: 'lineage.source.kind',
      }),
      comments: Object.freeze({
        complete,
        truncated: comments?.truncated === true,
        pageCount: comments?.pageCount ?? null,
        itemCount: items.length,
      }),
      affectedArtifact: Object.freeze({ reason: artifactReason({ prs, fixRecord }) }),
    }),
  })
}

const NEXT = 'acquire-case-evidence'
function reasoned(id, status, reason, evidenceIds = []) {
  return { id, status, evidenceIds, reason, nextAction: NEXT }
}

export function acquisitionPublishNodes({ sourceKind, prEvidenceIds = [], searchIncomplete = false } = {}) {
  const hasPr = prEvidenceIds.length > 0
  const change = searchIncomplete
    ? reasoned('change', 'unknown', 'bounded-search-incomplete', prEvidenceIds)
    : hasPr
      ? reasoned('change', 'supported', 'fix-record-is-not-introducing-change', prEvidenceIds)
      : sourceKind == null
        ? reasoned('change', 'unknown', 'not-collected', [])
        : reasoned('change', 'supported', 'accepted-source-link', [])
  return [
    change,
    hasPr
      ? reasoned('artifact', 'unknown', 'pr-link-is-not-affected-artifact')
      : reasoned('artifact', 'unknown', 'not-collected'),
    reasoned('tests', 'not-attempted', 'not-attempted'),
  ]
}
