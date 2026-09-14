import { validateLineageEdge } from '../introduction/history.mjs'
import { validateSource } from '../introduction/source.mjs'

const TERMINAL = new Set(['accepted', 'unknown'])

const copySource = (source) => (source == null ? null : { ...source })
const copyRefs = (value) => [...(value ?? [])]
const copyEdge = (edge) => (edge == null ? null : {
  ...edge,
  source: copySource(edge.source),
  evidenceRefs: copyRefs(edge.evidenceRefs),
  provenance: edge.provenance == null ? null : { ...edge.provenance },
})

function walkChain({ key, pointer = null, edges = [] }) {
  if (pointer?.revision == null) return []
  const byRevision = new Map((edges ?? []).filter((edge) => edge?.revision).map((edge) => [edge.revision, edge]))
  const chain = []
  const seen = new Set()
  let revision = pointer.revision
  while (revision) {
    if (seen.has(revision)) throw new Error('lineage cycle')
    seen.add(revision)
    const edge = byRevision.get(revision)
    if (edge == null) throw new Error(`missing lineage revision: ${revision}`)
    if (edge.key !== key) throw new Error('lineage key mismatch')
    validateLineageEdge(edge)
    chain.push(edge)
    revision = edge.supersedes
  }
  return chain
}

function uniqueProposals(rows) {
  const seen = new Set()
  return (rows ?? []).filter((row) => {
    if (row == null || row.decision !== 'proposed') return false
    const id = row.revision ?? `${row.key}:${JSON.stringify(row.source)}`
    if (seen.has(id)) return false
    seen.add(id)
    return true
  }).map(copyEdge)
}

function result({ decisionState, source, edge = null, proposals = [], evidence = [] }) {
  return {
    decisionState,
    source: copySource(source),
    evidenceRefs: copyRefs(edge?.evidenceRefs),
    acceptedAt: edge?.acceptedAt ?? null,
    reviewer: edge?.reviewer ?? null,
    provenance: edge?.provenance == null ? null : { ...edge.provenance },
    proposals: uniqueProposals(proposals),
    evidence: (evidence ?? []).map((item) => (item?.revision ? copyEdge(item) : { ...item, source: copySource(item?.source) })),
    reviewed: decisionState === 'accepted' || decisionState === 'reviewed-unknown',
    knownOrigin: decisionState === 'accepted' && source != null,
  }
}

function fromTerminal(edge, proposals) {
  if (edge.decision === 'unknown' || edge.source == null) {
    return result({ decisionState: 'reviewed-unknown', source: null, edge, proposals, evidence: [edge] })
  }
  return result({ decisionState: 'accepted', source: edge.source, edge, proposals, evidence: [edge] })
}

function stampKey(source) {
  return source == null ? 'null' : `${source.kind}\0${source.id}\0${source.release ?? ''}`
}

function notInCohortOnly(stamp, scope) {
  if (stamp?.decision !== 'not-in-cohort' || stamp.source != null) return false
  return scope?.reportBuild != null && scope.reportBuildState !== 'unknown' && stamp.release === scope.reportBuild
}

function fromStamps({ key, stamps = [], scope = {}, proposals = [] }) {
  const rows = (stamps ?? []).filter((stamp) => stamp?.key === key && stamp?.draft !== true)
  if (rows.length === 0) return result({ decisionState: 'pending', source: null, proposals })
  const identities = [...new Set(rows.map((stamp) => stampKey(stamp.source)))]
  if (identities.length > 1) {
    return result({ decisionState: 'conflict', source: null, proposals, evidence: rows })
  }
  const stamp = rows[0]
  if (stamp.source != null) {
    return result({ decisionState: 'accepted', source: stamp.source, proposals, evidence: rows })
  }
  if (rows.every((row) => row.decision === 'unresolved')) {
    return result({ decisionState: 'reviewed-unknown', source: null, proposals, evidence: rows })
  }
  if (rows.every((row) => row.decision === 'not-in-cohort')) {
    const decisionState = notInCohortOnly(stamp, scope) ? 'reviewed-unknown' : 'pending'
    return result({ decisionState, source: null, proposals, evidence: rows })
  }
  return result({ decisionState: 'conflict', source: null, proposals, evidence: rows })
}

export function orderOf(token) {
  if (typeof token !== 'string' || !/^\d{2}\.\d{2}$/.test(token)) return null
  return Number(token.slice(0, 2)) * 12 + Number(token.slice(3, 5))
}

export function classifyOriginState(source, reportBuild) {
  if (source == null) return 'unknown'
  const sourceOrder = orderOf(source.release)
  const reportOrder = orderOf(reportBuild)
  if (sourceOrder == null || reportOrder == null) return 'source-release-unknown'
  if (sourceOrder < reportOrder) return 'earlier-release'
  if (sourceOrder > reportOrder) return 'later-label'
  return 'same-release'
}

export function selectAcceptedOrigin({
  key, pointer = null, edges = [], legacy = null, stamps = [], proposals = [], scope = {},
} = {}) {
  const chain = walkChain({ key, pointer, edges })
  const terminal = chain.find((edge) => TERMINAL.has(edge.decision)) ?? null
  const newer = [...chain.slice(0, terminal == null ? chain.length : chain.indexOf(terminal)), ...(proposals ?? [])]
  if (terminal) return fromTerminal(terminal, newer)
  if (legacy?.source != null) {
    return result({
      decisionState: 'accepted', source: validateSource(legacy.source), proposals: newer, evidence: [legacy],
    })
  }
  return fromStamps({ key, stamps, scope, proposals: newer })
}
