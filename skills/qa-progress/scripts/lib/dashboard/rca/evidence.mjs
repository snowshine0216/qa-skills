import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { canonicalJson, digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { assertCandidateSnapshot } from '../../rca-candidates/schema.mjs'
import { candidateRequest } from '../../rca-candidates/request.mjs'
import { confinedPath, verifiedJson } from '../../rca-candidates/storage.mjs'
import { readSource, sha256 } from '../source.mjs'
const verifiedCandidate = Symbol('verified candidate projection')
export const candidateExtension = projection => projection[verifiedCandidate] ?? null
const same = (a, b) => canonicalJson(a) === canonicalJson(b)
const fail = () => { throw new Error('RCA_CAPTURE_INVALID') }
function captureNode(root, reference) {
  const snapshot = assertCandidateSnapshot(verifiedJson(root, reference))
  if (snapshot.sourceRef !== reference.path) fail()
  const directory = dirname(dirname(reference.path))
  const receiptRef = { path: `${directory}/receipt.json` }
  receiptRef.sha256 = sha256(readFileSync(confinedPath(root, receiptRef.path)))
  const receipt = verifiedJson(root, receiptRef)
  if (receipt.schema !== 'qa-progress-rca-capture/v1' || !same(receipt.snapshot, reference) ||
    receipt.observedAt !== snapshot.observedAt || receipt.status !== snapshot.coverage.status ||
    !same(receipt.pages, snapshot.coverage.pages) || receipt.terminalReached !== snapshot.coverage.terminalReached) fail()
  const bound = verifiedJson(root, receipt.request), parsed = candidateRequest(bound.request)
  if (bound.schema !== 'qa-progress-rca-request/v1' || bound.requestFingerprint !== digestValue(parsed.request) ||
    receipt.captureId !== parsed.request.captureId || receipt.request.path !== `${directory}/context/request.json` ||
    reference.path !== `output/qa-progress/rca-candidates/runs/${receipt.captureId}/source/snapshot.json` ||
    snapshot.source.queryFingerprint !== parsed.definition.queryFingerprint || !same(snapshot.coverage.selectionWindow, parsed.window) ||
    snapshot.source.query !== parsed.definition.query || snapshot.source.parameterVersion !== parsed.definition.parameterVersion) fail()
  return { snapshot, receipt, request: parsed.request, reference, refs: [reference, receipt.request, receiptRef] }
}
function captureProof(root, reference) {
  const nodes = [], seen = new Set()
  let next = reference
  while (next) {
    if (seen.has(next.path)) fail()
    seen.add(next.path)
    const node = captureNode(root, next)
    nodes.push(node); next = node.request.priorSnapshot ?? null
  }
  for (const [index, node] of nodes.entries()) {
    const prior = nodes[index + 1]?.snapshot
    const comparable = prior?.source.queryFingerprint === node.snapshot.source.queryFingerprint
    const lastGood = comparable ? prior.coverage.status === 'complete' ? node.request.priorSnapshot : prior.lastGoodSnapshot : null
    if (!same(node.snapshot.lastGoodSnapshot, lastGood ?? null)) fail()
  }
  return { ...nodes[0], refs: nodes.flatMap(node => node.refs), priorSnapshots: nodes.slice(1).map(node => ({
    reference: node.reference, observedAt: node.snapshot.observedAt, fingerprint: node.snapshot.source.queryFingerprint,
    selector: node.snapshot.source.selector, window: node.snapshot.coverage.selectionWindow,
    coverage: node.snapshot.coverage, items: node.snapshot.items })) }
}
export function projectCandidateEvidence(data, descriptor, root) {
  const proof = captureProof(root, { path: descriptor.path, sha256: descriptor.sha256 })
  if (!same(data, proof.snapshot)) fail()
  const snapshot = proof.snapshot
  return { ...snapshot, inputs: proof.refs, window: snapshot.coverage.selectionWindow,
    [verifiedCandidate]: { kind: 'candidate-snapshot', selector: snapshot.source.selector,
      queryFingerprint: snapshot.source.queryFingerprint, parameterVersion: snapshot.source.parameterVersion,
      window: snapshot.coverage.selectionWindow, coverage: snapshot.coverage,
      snapshot: { path: descriptor.path, sha256: descriptor.sha256 }, lastGoodSnapshot: snapshot.lastGoodSnapshot,
      priorSnapshots: proof.priorSnapshots, request: proof.receipt.request, receipt: proof.refs[2], captureId: proof.receipt.captureId } }
}
export const isCandidateSource = (root, descriptor) => descriptor.type === 'item-snapshot' && readSource(root, descriptor).sourceId === 'rca-candidates'
