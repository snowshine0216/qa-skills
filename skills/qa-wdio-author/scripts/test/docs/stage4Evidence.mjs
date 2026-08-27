import { buildLocalRunCommand } from '../../lib/local-run/buildLocalRunCommand.mjs'
import { prIdentity } from '../../lib/pr/prIdentity.mjs'
import { ciGreenIdentity, mustMatchIdentity } from '../../lib/ci/ciIdentity.mjs'
import { buildTriggerParams } from '../../lib/ci/triggerParams.mjs'
import { QUEUE_URL, THIS_BUILD } from '../ci/fixtures/canned.mjs'
import { localRunSuites } from '../local-run/fixtures/suites.mjs'

export const EVIDENCE_WORKTREE = '/tmp/qa-wdio-author-s4-evidence/wt'

export function formatEvidenceJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`
}

function receiptBody(receiptText) {
  return String(receiptText).endsWith('\n') ? receiptText : `${receiptText}\n`
}

export function expectedLocalRunCommand() {
  const { sqlView } = localRunSuites()
  const { receiptText } = buildLocalRunCommand({
    worktreePath: EVIDENCE_WORKTREE,
    configPath: sqlView.configPath,
    baseUrl: sqlView.baseUrl,
    username: sqlView.username,
  })
  return receiptBody(receiptText)
}

export function expectedExecutionIdentity() {
  const { sqlView } = localRunSuites()
  const pr = prIdentity(sqlView.contract)
  const mustMatch = mustMatchIdentity(sqlView.contract)
  const green = ciGreenIdentity(sqlView.contract)
  return {
    pr: {
      repository: pr.repository,
      base: pr.base,
      head: pr.head,
      title: pr.title,
      assignee: null,
    },
    ci: {
      must_match: {
        configFile: mustMatch.configFile,
        storedBranch: mustMatch.storedBranch,
        scriptPath: mustMatch.scriptPath,
        tcList: '',
      },
      trigger: buildTriggerParams({
        branch: sqlView.contract.ci.head,
        tester: sqlView.username,
        testUrl: sqlView.baseUrl,
      }),
      completed_build: {
        queueUrl: QUEUE_URL,
        buildNumber: THIS_BUILD,
        configFile: green.configFile,
        head: green.head,
        tcList: '',
      },
    },
  }
}

export function expectedExecutionIdentityText() {
  return formatEvidenceJson(expectedExecutionIdentity())
}
