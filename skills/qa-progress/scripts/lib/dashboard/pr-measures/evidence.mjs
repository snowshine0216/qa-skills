import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { assertSafeContent } from '../../../../../../lib/q4-workflow/evidence/safety.mjs'
import { sourcePath, sha256, verifiedBytes } from '../source.mjs'
import { admitSources } from '../index.mjs'
import { sourceReceipt } from '../sync/local.mjs'
import { assertCapturedGithub } from './capability.mjs'
import { readCalendarEvidence } from '../record-store.mjs'
import { acquirePrs } from './acquire.mjs'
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
  assertCapturedGithub(captured, github)
  const evidence = await acquirePrs(github, captured.descriptor, dbPath ? readCalendarEvidence({ dbPath }) : undefined)
  const descriptor = seal(root, evidence), admitted = await admitSources(root, [descriptor])
  if (admitted.rejected.length) throw new Error(admitted.rejected[0].code)
  const source = admitted.accepted[0]
  const partial = evidence.search.status !== 'complete' || evidence.gaps.length > 0 || evidence.rejectedMembers.length > 0
  return { source, partial, receipt: { ...sourceReceipt(source, request.window), adapter: 'GitHub automation PRs (read-only GET)', provenanceOrigin: 'existing-progress-source-ledger-and-GitHub-GET',
    rejectedMembers: evidence.rejectedMembers, rejectedItems: evidence.rejectedMembers.length,
    acquisition: evidence.search, gaps: evidence.gaps, actualScope: captured.descriptor,
    action: 'Only existing owner confirmations qualify; retained PR coverage is separate from job coverage.' } }
}
