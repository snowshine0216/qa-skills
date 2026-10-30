import { existsSync } from 'node:fs'
import { resolveAuthoritativeOutputPath } from '../../../../../../lib/output.mjs'
import { loadDotenv } from '../../../../../../lib/env.mjs'
import { definitionsFor } from '../../sources/definitions.mjs'
import { liveSearchPage } from '../../sources/github-adapters.mjs'
import { approvedReviewerOf } from '../../confirm/reviewer.mjs'
import { REPOSITORY, IN_SCOPE_FROM } from '../../pr/suggest.mjs'
import { digest, sourceKey, syncError } from '../sync/contract.mjs'
export const PR_CAPABILITY_ID = 'github-automation-prs'
export function defaultGithub(root) {
  const sourceRoot = resolveAuthoritativeOutputPath(root, 'q4-workflow-evidence/2026-q4/records/progress')
  if (!existsSync(sourceRoot)) return null
  return { mode: 'live', readerId: 'existing-progress-ledger/v1', searchPage: liveSearchPage(),
    sourceRoot,
    approvedReviewer: approvedReviewerOf({ env: process.env, localConfig: loadDotenv }) }
}
export function captureGithub(github) {
  if (!github) return null
  const descriptor = { id: PR_CAPABILITY_ID, type: 'github-pr-capability', contract: 'github-automation-prs/v1',
    mode: github.mode, repository: REPOSITORY, trackingStart: IN_SCOPE_FROM,
    definitions: definitionsFor([{ sourceId: 'automation-prs' }]),
    sourceReader: { id: github.readerId, root: github.sourceRoot, approvedReviewer: github.approvedReviewer ?? null } }
  return { sourceKey: sourceKey(PR_CAPABILITY_ID), adapter: 'github-automation-prs/v1', fingerprint: digest(descriptor), descriptor }
}
export function assertCapturedGithub(captured, github) {
  const current = captureGithub(github)
  if (!current || current.fingerprint !== captured.fingerprint || digest(captured.descriptor) !== current.fingerprint) throw syncError('GITHUB_SCOPE_CHANGED')
}
