import { createHash } from 'node:crypto'
import { validateTestEvidence } from '../evidence/testEvidenceSchema.mjs'
import { validateSource } from '../introduction/source.mjs'
import { consumeCdaProof } from './cda.mjs'
import { PROOF_STATUSES } from './schema.mjs'

export const CASE_SCHEMA_VERSION = 'customer-defect-trends-case/v1'
export const NODE_IDS = Object.freeze([
  'customer', 'change', 'artifact', 'tests', 'investigation', 'action',
])
const NODE_STATUSES = Object.freeze([
  'supported', 'unknown', 'not-attempted', 'not-applicable', 'conflict',
])
const RELATIONS = Object.freeze([
  'accepted-source-link', 'candidate-pr-link', 'introducing-change', 'fixing-change',
  'exposing-change', 'artifact-inclusion', 'customer-deployment', 'configuration-activation',
  'predecessor',
])
const CONTEXT_KEYS = Object.freeze([
  'snapshotId', 'reviewRevision', 'lineageRevision', 'featureRelease',
  'bundleVersion', 'caseRevision', 'definitionVersion',
])
const HEX64 = /^[a-f0-9]{64}$/
const KEY = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/
const EXHAUST = /exhaust|searched|no-tests?-found|not-found-in-scope|search-complete/i
const DEFINITION = 'customer-origins/v1'
const AVAILABILITY = Object.freeze(['captured', 'not-collected'])
const NEEDS_REASON = new Set(['unknown', 'not-attempted', 'conflict'])

const isObject = (value) => value != null && typeof value === 'object' && !Array.isArray(value)
const fail = (message) => { throw new Error(message) }
const listed = (value) => (Array.isArray(value) ? value : [])
const text = (value) => typeof value === 'string'

function stable(value) {
  if (Array.isArray(value)) return value.map(stable)
  if (isObject(value)) {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]))
  }
  return value
}

export function caseSemanticDigest(packet) {
  const context = isObject(packet?.context) ? packet.context : {}
  const { caseRevision: _ignored, ...rest } = context
  return createHash('sha256').update(JSON.stringify(stable({ ...packet, context: rest }))).digest('hex')
}

function defaultNode(id) {
  const untouched = id === 'tests' || id === 'action'
  return {
    id, status: untouched ? 'not-attempted' : 'unknown', evidenceIds: [],
    reason: untouched ? 'not-attempted' : 'not-collected', nextAction: 'acquire-case-evidence',
  }
}

function nodeOf(row, id) {
  const fallback = defaultNode(id)
  if (row == null) return fallback
  return {
    id, status: row.status ?? fallback.status, evidenceIds: [...listed(row.evidenceIds)],
    reason: row.reason ?? fallback.reason, nextAction: row.nextAction ?? fallback.nextAction,
  }
}

function contextOf(context = {}) {
  return {
    snapshotId: context.snapshotId ?? null, reviewRevision: context.reviewRevision ?? null,
    lineageRevision: context.lineageRevision ?? null, featureRelease: null, bundleVersion: null,
    caseRevision: context.caseRevision ?? null, definitionVersion: context.definitionVersion ?? DEFINITION,
  }
}

function sourceOf(source, ledger) {
  if (source == null) return null
  const base = validateSource({ kind: source.kind, id: source.id, release: source.release ?? null })
  return {
    kind: base.kind, id: base.id, release: base.release, decisionState: source.decisionState ?? null,
    proofStatus: consumeCdaProof(ledger ?? null).proofStatus, evidenceIds: [...listed(source.evidenceIds)],
  }
}

function complaintOf(complaint = {}, limitations) {
  const behaviorContract = complaint.behaviorContract ?? null
  const missing = behaviorContract == null ? [{
    code: 'behavior-contract-missing', message: 'behavior contract is unknown',
    nodeId: 'customer', receiptIds: [], nextAction: 'acquire-case-evidence',
  }] : []
  return {
    complaint: { summary: text(complaint.summary) ? complaint.summary : '', reportBuild: complaint.reportBuild ?? null, behaviorContract },
    limitations: [...listed(limitations), ...missing],
  }
}

function evidenceIdsOf(packet) {
  return new Set(listed(packet.evidence).map((row) => row?.id).filter((id) => text(id) && id !== ''))
}

function assertReasoned(row, label) {
  if (!NEEDS_REASON.has(row.status)) return
  if (!text(row.reason) || row.reason === '' || !text(row.nextAction) || row.nextAction === '') {
    fail(`${label} ${row.status} requires reason and nextAction`)
  }
}

function validateNodes(nodes) {
  if (!Array.isArray(nodes) || nodes.length !== NODE_IDS.length) fail('case must have exactly six nodes')
  if (nodes.some((node, index) => node?.id !== NODE_IDS[index])) fail('nodes must be customer/change/artifact/tests/investigation/action')
  for (const node of nodes) {
    if (!NODE_STATUSES.includes(node.status) || !Array.isArray(node.evidenceIds)) fail(`invalid node ${node.id}`)
    assertReasoned(node, node.id)
    if ((node.id === 'tests' || node.id === 'action') && (node.status === 'unknown' || node.status === 'not-attempted')
      && EXHAUST.test(`${node.reason ?? ''}\n${node.nextAction ?? ''}`)) {
      fail(`${node.id} must not claim searched exhaustion`)
    }
  }
}

function validateSourceShape(source) {
  if (source == null) return
  if (!text(source.id) || source.id === '') fail('source id must be non-empty')
  validateSource({ kind: source.kind, id: source.id, release: source.release ?? null })
  if (!PROOF_STATUSES.includes(source.proofStatus)) fail('invalid proofStatus')
  if (!Array.isArray(source.evidenceIds)) fail('source evidenceIds must be an array')
}

function validateEvidenceRefs(refs) {
  if (refs == null) return
  for (const key of ['lookupDigest', 'requirementDigest', 'attemptDigest', 'cellDigest']) {
    if (!HEX64.test(refs[key])) fail(`invalid ${key}`)
  }
}

function validateOptionalEvidence(packet) {
  if (packet.testEvidence) {
    const result = validateTestEvidence(packet.testEvidence)
    if (!result.ok) fail(`invalid testEvidence: ${result.errors[0]?.type ?? 'invalid'}`)
  }
  validateEvidenceRefs(packet.evidenceRevisionRefs)
}

function validateEdges(edges, packet) {
  const known = evidenceIdsOf(packet)
  const nodeIds = new Set(NODE_IDS)
  for (const edge of listed(edges)) {
    if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to) || !RELATIONS.includes(edge.relation)) fail('invalid edge')
    if (!NODE_STATUSES.includes(edge.status) || !Array.isArray(edge.evidenceIds)) fail('invalid edge status')
    assertReasoned(edge, 'edge')
    if (edge.status === 'supported' && edge.evidenceIds.length === 0) fail('supported edge requires evidence')
    if (edge.evidenceIds.some((id) => !known.has(id))) fail('edge evidence must resolve in the packet')
  }
}

export function validateCasePacket(packet) {
  if (!isObject(packet) || packet.schemaVersion !== CASE_SCHEMA_VERSION) fail('invalid case schema')
  if (!text(packet.caseKey) || !KEY.test(packet.caseKey)) fail('invalid caseKey')
  const context = packet.context
  if (!isObject(context) || CONTEXT_KEYS.some((key) => !Object.hasOwn(context, key))) fail('invalid context')
  if (context.featureRelease != null || context.bundleVersion != null) fail('case context must not pin a Feature bundle')
  if (context.definitionVersion !== DEFINITION) fail('definitionVersion must be customer-origins/v1')
  if (context.caseRevision != null && !HEX64.test(context.caseRevision)) fail('invalid caseRevision')
  if (!AVAILABILITY.includes(packet.availability) || !isObject(packet.complaint)) fail('invalid packet fields')
  validateSourceShape(packet.source)
  validateNodes(packet.nodes)
  validateEdges(packet.edges, packet)
  if (!Array.isArray(packet.evidence) || !Array.isArray(packet.acquisitionReceiptIds) || !Array.isArray(packet.limitations)) {
    fail('invalid packet lists')
  }
  validateOptionalEvidence(packet)
  return packet
}

export function buildCasePacket(input = {}) {
  const byId = new Map(listed(input.nodes).map((row) => [row.id, row]))
  const { complaint, limitations } = complaintOf(input.complaint, input.limitations)
  return validateCasePacket({
    schemaVersion: CASE_SCHEMA_VERSION, caseKey: input.caseKey, context: contextOf(input.context),
    availability: input.availability ?? 'not-collected', complaint, source: sourceOf(input.source, input.ledger),
    nodes: NODE_IDS.map((id) => nodeOf(byId.get(id), id)),
    edges: listed(input.edges).map((edge) => ({ ...edge, evidenceIds: [...listed(edge.evidenceIds)] })),
    evidence: listed(input.evidence).map((row) => ({ ...row })),
    acquisitionReceiptIds: [...listed(input.acquisitionReceiptIds)], limitations,
    ...(input.testEvidence ? { testEvidence: input.testEvidence } : {}),
    ...(input.evidenceRevisionRefs ? { evidenceRevisionRefs: input.evidenceRevisionRefs } : {}),
  })
}
