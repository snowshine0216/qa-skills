import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { assertSafeContent } from '../../../../../../lib/q4-workflow/evidence/safety.mjs'
import { readSearch } from '../../sources/search.mjs'
import { projectRead } from '../../collection/project.mjs'
import { factsDigestOf } from '../../ai-labels/sources.mjs'
import { readAnswerDocuments, acceptedAnswers } from '../../attribution/metrics/reader.mjs'
import { assertAttributionRequest } from './attribution-capability.mjs'
import { splitLedgerGaps } from '../../attribution/metrics/ledgers.mjs'
import { sourcePath, sha256, verifiedBytes } from '../source.mjs'
import { sourceReceipt } from '../sync/local.mjs'
import { admitCapturedAttributionSource } from '../index.mjs'
import { requestSummary, timedJiraRequest } from '../sync/request-log.mjs'
const verified = Symbol('acquired native attribution evidence')
export const attributionExtension = projection => projection[verified] ?? null
export async function acquireAttribution(captured, attribution, clock) {
  assertAttributionRequest(captured, attribution)
  const ledger = readAnswerDocuments(attribution.sourceRoot), reads = []
  for (const definition of captured.descriptor.definitions) reads.push({ definition, search: await readSearch(definition, attribution.request) })
  return { projectionVersion: 'issue-attribution/v1', schema: 'qa-progress-issue-attribution/v1', acquisition: captured.descriptor, observedAt: clock(), reads,
    documents: ledger.documents.map(({ originalPath, ...document }) => document), gaps: ledger.gaps }
}
export function projectAttribution(evidence) {
  assertSafeContent(evidence)
  const issues = evidence.reads.flatMap(({ definition, search }) => {
    const projected = projectRead({ definition, search, histories: [], conflicts: [], periodStart: '2026-09-30T16:00:00Z' })
    return search.issues.map(raw => {
      const member = projected.observed.find(member => member.key === raw.key)
      return { provider: evidence.acquisition.provider, issueId: typeof raw.id === 'string' ? raw.id : null,
        key: raw.key, createdAt: raw.fields?.created ?? null, labels: member?.aiLabels ?? [], rawLabels: raw.fields?.labels ?? [], sourceRef: raw.self ?? null,
        observedAt: evidence.observedAt, factsDigest: member ? factsDigestOf({ ...member, presence: 'listed' }) : null,
        missCheck: definition.sourceId === 'ai-label-candidates', status: raw.fields?.status?.name ?? null }
    })
  })
  const answers = acceptedAnswers(evidence.documents, evidence.acquisition.sourceReader.approvedReviewer)
  const ledger = splitLedgerGaps(evidence.gaps)
  const gaps = [...ledger.gaps, ...answers.gaps, ...evidence.reads.filter(read => read.search.status !== 'complete').map(read => ({ code: 'ATTRIBUTION_SOURCE_PARTIAL', sourceId: read.definition.sourceId }))]
  return { items: [], observedAt: evidence.observedAt, gaps, inputs: evidence.inputs ?? [],
    [verified]: { acquisition: evidence.acquisition, issues, confirmations: answers.confirmations.map(entry => ({ ...entry, provider: evidence.acquisition.provider })), gaps, reads: evidence.reads.map(({ definition, search }) => ({ sourceId: definition.sourceId, status: search.status, pages: search.pages, issueIds: search.issues.map(issue => typeof issue.id === 'string' ? issue.id : null) })),
      observedAt: evidence.observedAt, provenanceOrigin: 'existing-jira-read-and-native-owner-history', ledgers: ledger.ledgers,
      status: gaps.length ? 'partial' : 'complete' } }
}
export function sealAttribution(root, data) {
  assertSafeContent(data)
  const documents = data.documents.map(doc => {
    const path = `output/qa-progress/dashboard/quality/native/${doc.sha256}.json`, target = sourcePath(root, path)
    mkdirSync(dirname(target), { recursive: true })
    try { writeFileSync(target, doc.bytes, { flag: 'wx' }) } catch (error) { if (error.code !== 'EEXIST') throw error }
    verifiedBytes(root, { path, sha256: doc.sha256 }); return { path, sha256: doc.sha256 }
  })
  const evidence = { ...data, inputs: documents }, bytes = canonicalJson(evidence), hash = sha256(bytes)
  const path = `output/qa-progress/dashboard/quality/captures/${hash}.json`, target = sourcePath(root, path)
  mkdirSync(dirname(target), { recursive: true })
  try { writeFileSync(target, bytes, { flag: 'wx' }) } catch (error) { if (error.code !== 'EEXIST') throw error }
  verifiedBytes(root, { path, sha256: hash })
  return { evidence, descriptor: { id: `issue-attribution:${hash}`, type: 'collection', path, sha256: hash } }
}
export async function readAttributionSource(context) {
  const timed = timedJiraRequest(context.attribution?.request ?? null)
  const attribution = context.attribution && { ...context.attribution, request: timed.request }
  const { source } = await admitCapturedAttributionSource({ ...context, attribution })
  return { source, partial: source.gaps.length > 0, receipt: { ...sourceReceipt(source, context.request.window),
    adapter: 'Existing Jira AI-label reads and read-only native D/R histories', provenanceOrigin: 'native-read',
    units: { distinctIssueObservations: source.attributionEvidence.issues.length, acceptedAnswerRevisions: source.attributionEvidence.confirmations.length },
    actualScope: context.captured.descriptor, gaps: source.gaps,
    requestLog: timed.log(), requestSummary: requestSummary(timed.log()) } }
}
