import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { approvedPathAllowlist } from '../../lib/author/approvedPaths.mjs'
import { buildAuthorManifest } from '../../lib/author/buildAuthorManifest.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'

export const EVIDENCE_WORKTREE = '/tmp/qa-wdio-author-s3-evidence/wt'
export const EVIDENCE_RUN_DIR = '/tmp/qa-wdio-author-s3-evidence/run'
export const EVIDENCE_FEATURE = 'BCIN-9122'
export const EVIDENCE_QA_PLAN = '/tmp/qa_plan_final.md'

const SQL_VIEW_SPEC =
  'tests/wdio/specs/regression/reportEditor/reportSqlView/ReportEditor_sqlView_1.spec.js'

export function formatEvidenceJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`
}

export function expectedSpawnManifest() {
  return buildAuthorManifest({
    worktreePath: EVIDENCE_WORKTREE,
    runDir: EVIDENCE_RUN_DIR,
    feature: EVIDENCE_FEATURE,
    contract: loadContractFixture('tc-shape'),
    qaPlanPath: EVIDENCE_QA_PLAN,
  })
}

export function expectedAuthorPrompt() {
  return dispatchOf(expectedSpawnManifest().requests[0]).args.task
}

export function expectedAuthorValidation() {
  return {
    ok: true,
    errors: [],
    changed_paths: [SQL_VIEW_SPEC],
    allowlist: approvedPathAllowlist(loadContractFixture('tc-shape')),
  }
}

export function expectedAuthorDiff() {
  return `${expectedAuthorValidation().changed_paths.join('\n')}\n`
}
