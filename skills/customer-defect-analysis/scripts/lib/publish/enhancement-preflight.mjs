import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { commentFormat } from '../draft/format-adapter.mjs'
import { issueIdentityOf, isEnhancement } from '../intake/issue-identity.mjs'

export function capturedIssue(analysisDir) {
  const path = join(analysisDir, '../ticket/jira.json')
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null
}

export function assertEnhancementReview({ analysisDir, ledger, markdown }) {
  const identity = issueIdentityOf(capturedIssue(analysisDir))
  if (!isEnhancement(identity)) return
  const safe = ['unresolved', 'no-regression-evidence'].includes(ledger?.changeStatus)
    && ['unresolved', 'unproven'].includes(ledger?.causalStatus)
    && (ledger.schemaVersion !== 2 || ledger.failureLayer === 'unresolved')
    && !(ledger.candidateChanges ?? []).some((c) => c.role === 'introducing')
  if (!safe) throw new Error('Customer enhancement review cannot claim a defect mechanism or regression')
  const body = String(markdown).replace(/<!--[\s\S]*?-->/g, '')
  const claims = body.replace(/[*_]/g, '').replace(/\bnot (?:a |an )?(?:proven|confirmed|established) (?:product )?(?:defect|regression)\b/gi, '')
  if (/\b(?:proven|confirmed|established) (?:product )?(?:defect|regression)\b/i.test(claims)) {
    throw new Error('Enhancement review cannot assert a proven defect or regression')
  }
  const view = commentFormat(body)
  const result = view.summary
  if (!result.includes(identity.issueKey) || !/\b(?:customer )?enhancement\b/i.test(result)
    || !/\bStory\b/.test(result)) {
    throw new Error('Enhancement draft must retain the original BI key, Story type and enhancement identity')
  }
  if (identity.scopeAssessment && (!result.includes(identity.scopeAssessment.verdict)
    || !result.includes(identity.scopeAssessment.reason))) {
    throw new Error('Enhancement draft must retain the supplied Scope Verdict and explanation')
  }
  if (!view.body('decision') || view.body('steps')) {
    throw new Error('Enhancement review must use the artifact-only draft structure')
  }
}
