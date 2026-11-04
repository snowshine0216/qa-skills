import { sanitizeProviderPackage, sanitizeAcquisition } from './sanitize.mjs'
import { assertSafeContent } from '../../../../../../lib/q4-workflow/evidence/safety.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { sourcePath, sha256, verifiedBytes } from '../source.mjs'
import { admitSources } from '../index.mjs'
import { readVerificationEvidence } from '../../rtt/verification/acquire.mjs'
import { replayVerificationRequest } from '../../rtt/verification/transport.mjs'
import { sourceReceipt } from '../sync/local.mjs'
import { syncError } from '../sync/contract.mjs'
import { assertCapturedRtt, readDefinitions } from './capability.mjs'

function replayPackage(root, reference) {
  const value = sanitizeProviderPackage(JSON.parse(verifiedBytes(root, reference).toString('utf8')))
  // Only the documented pagination cursor slot is exempt from the credential-key denylist.
  const sanitized = { ...value, search: value.search?.map(entry => ({ ...entry,
    pages: entry.pages?.map(({ token, ...page }) => ({ ...page, pageCursor: token })) })) }
  assertSafeContent(sanitized)
  return value
}
function seal(root, evidence, descriptor) {
  // A local replay clock and request timings belong to the receipt, never immutable source identity.
  const { readAt, timings, ...original } = sanitizeAcquisition(evidence)
  const sealed = { ...original, acquisition: descriptor }
  assertSafeContent(sealed)
  const bytes = canonicalJson(sealed)
  const hash = sha256(bytes)
  const path = `output/qa-progress/dashboard/rtt/evidence/${hash}.json`
  const target = sourcePath(root, path)
  mkdirSync(dirname(target), { recursive: true })
  try { writeFileSync(target, bytes, { flag: 'wx' }) }
  catch (error) { if (error.code !== 'EEXIST') throw error }
  verifiedBytes(root, { path, sha256: hash })
  return { id: `jira-rtt:${hash}`, type: 'rtt-verification-evidence', path, sha256: hash }
}
const requestSummary = log => ({ count: log.length, failed: log.filter(entry => !entry.ok).length,
  slowestMs: log.reduce((slowest, entry) => Math.max(slowest, entry.durationMs), 0),
  totalMs: log.reduce((total, entry) => total + entry.durationMs, 0) })
export async function readRttSource({ root, captured, request, rtt, clock = () => new Date().toISOString(), now }) {
  assertCapturedRtt(captured, rtt)
  const descriptor = captured.descriptor
  const transport = descriptor.mode === 'replay'
    ? replayVerificationRequest(replayPackage(root, descriptor.package)) : rtt.request
  if (!transport) throw syncError('RTT_UNAVAILABLE')
  const definitions = readDefinitions(descriptor, request)
  const evidence = await readVerificationEvidence({ request: transport, clock, now, site: descriptor.site,
    mode: descriptor.mode, observedAt: descriptor.observedAt, knowledgeCutoff: descriptor.knowledgeCutoff, definitions })
  const sourceDescriptor = seal(root, evidence, descriptor)
  const admitted = await admitSources(root, [sourceDescriptor])
  if (admitted.rejected.length) throw syncError(admitted.rejected[0].code)
  const source = admitted.accepted[0]
  const failed = evidence.sources.some(entry => entry.search.status !== 'complete')
  const enrichmentIncomplete = evidence.observations.some(entry =>
    entry.comments.status !== 'complete' || entry.history.status !== 'complete')
  const rejectedMembers = evidence.sources.flatMap(entry => entry.rejectedMembers)
  const partial = failed || enrichmentIncomplete || rejectedMembers.length > 0
  return { source, partial, receipt: { ...sourceReceipt(source, request.window),
    rejectedMembers, rejectedItems: rejectedMembers.length,
    gaps: [...source.gaps, ...(rejectedMembers.length ? [{ code: 'members-quarantined',
      count: rejectedMembers.length, action: 'Inspect quarantined member ordinals in this receipt.' }] : [])],
    requestLog: evidence.timings, requestSummary: requestSummary(evidence.timings),
    adapter: descriptor.mode === 'replay' ? 'Retained Jira replay (read-only)' : 'Jira verification (read-only)',
    provenanceOrigin: descriptor.provenanceOrigin, acquisitionMode: descriptor.mode, readAt: evidence.readAt, knowledgeCutoff: evidence.knowledgeCutoff,
    ...(failed ? { reason: 'RTT_SEARCH_INCOMPLETE' } : enrichmentIncomplete ? { reason: 'RTT_ENRICHMENT_INCOMPLETE' } : {}),
    queryPolicy: definitions[0]?.queryPolicy ?? 'retained-package',
    actualScope: { site: descriptor.site, definitions, population: 'current selector membership; historical permissions unproved' },
    acquisition: evidence.sources.map(entry => ({ sourceId: entry.sourceId, search: entry.search.status,
      terminalReached: entry.search.terminalReached, rejectedMembers: entry.rejectedMembers })),
    action: 'Current selectors and terminal traversals do not prove exhaustive historical or permission coverage.' } }
}
