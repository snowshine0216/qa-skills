import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { assertSafeContent } from '../../../../../../lib/q4-workflow/evidence/safety.mjs'
import { sourcePath, sha256, verifiedBytes } from '../source.mjs'
import { admitCapturedPrSource } from '../index.mjs'
import { sourceReceipt } from '../sync/local.mjs'
import { readCalendarEvidence } from '../record-store.mjs'
import { requestSummary, timedGithub } from '../sync/request-log.mjs'
function confirmationQualification(evidence) {
  const unavailable = evidence.entries.some(entry => entry.confirmation.readGap) || evidence.gaps.some(gap => ['PR_SOURCE_LEDGER_UNAVAILABLE','PR_CONFIRMATION_RECORD_MISSING'].includes(gap.code))
  const policy = 'Only existing owner confirmations qualify; retained PR coverage is separate from job coverage.'
  if (!unavailable) return policy
  const ages = [...new Set(evidence.entries.filter(entry => entry.confirmation.readGap).map(entry => entry.confirmation.recordedAt ?? 'unknown'))]
  return `Confirmation source unavailable. Retained answer timestamps: ${ages.join(', ') || 'none'}. Original answer revisions/history remain unchanged; successful PR facts have an independent observation time. ${policy}`
}
function seal(root, evidence) {
  assertSafeContent(evidence)
  const bytes = canonicalJson(evidence), hash = sha256(bytes)
  const path = `output/qa-progress/dashboard/pr/evidence/${hash}.json`, target = sourcePath(root, path)
  mkdirSync(dirname(target), { recursive: true })
  try { writeFileSync(target, bytes, { flag: 'wx' }) } catch (error) { if (error.code !== 'EEXIST') throw error }
  verifiedBytes(root, { path, sha256: hash })
  return { id: `github-pr:${hash}`, type: 'github-pr-evidence', path, sha256: hash }
}
export async function readPrSource({ root, captured, request, github, dbPath }) {
  const timed = timedGithub(github?.searchPage ?? null)
  const timedGithubContext = github && { ...github, searchPage: timed.searchPage }
  const { evidence, source } = await admitCapturedPrSource({ root, captured, github: timedGithubContext, seal,
    retained: dbPath ? readCalendarEvidence({ dbPath }) : undefined })
  const partial = evidence.search.status !== 'complete' || evidence.gaps.length > 0 || evidence.rejectedMembers.length > 0
  return { source, partial, receipt: { ...sourceReceipt(source, request.window), adapter: 'GitHub automation PRs (read-only GET)', provenanceOrigin: 'existing-progress-source-ledger-and-GitHub-GET',
    rejectedMembers: evidence.rejectedMembers, rejectedItems: evidence.rejectedMembers.length,
    acquisition: evidence.search, gaps: evidence.gaps, actualScope: captured.descriptor,
    requestLog: timed.log(), requestSummary: requestSummary(timed.log()),
    action: confirmationQualification(evidence) } }
}
