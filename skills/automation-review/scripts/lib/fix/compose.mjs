// What `run.sh fix-record` checks and records (SPEC-actions F5), pure:
//   prUrlErrors     the PR is https://github.com/<owner>/web-dossier/pull/<n> (no other host, repo or page)
//   fixBranchOf     the only branch session D pushes for a case: areview/<profile>/<tc>
//   planFacts       the spec paths and the proposals of the qa-wdio-fix-jobs fix plan (work/fix_plan.json)
//   fixOpenedEvent  the fix-opened Outcome: settles the case acted on (Clarified in F3), draft: true
//   fixSessionRef   source.ref: the agent session that ran the verb, else 'run.sh fix-record'
import { API_VERSION } from '../../../../../lib/qa-review/index.mjs'
import { FIX_REPO } from '../../../../../lib/qa-review/actionOutcome.mjs'
import { runtimeOf } from '../../../../../lib/run-receipt/session.mjs'

const WEB_DOSSIER_PR = /^https:\/\/github\.com\/[\w.-]+\/web-dossier\/pull\/\d+$/
const text = (v) => typeof v === 'string' && v.trim() !== ''

export const prUrlErrors = (url) => (WEB_DOSSIER_PR.test(String(url ?? ''))
  ? []
  : [`--pr must be a draft pull request URL https://github.com/<owner>/web-dossier/pull/<n> (got ${JSON.stringify(url)})`])

export const fixBranchOf = (profileId, kase) => `areview/${profileId}/${kase.tcId}`

const isProposal = (p) => p !== null && typeof p === 'object' && text(p.kind) && text(p.summary) && (p.flag === undefined || text(p.flag))

/** @returns {{ specs: string[], proposals: object[] } | { error: string }} */
export const planFacts = (plan) => {
  const specs = plan?.authorization?.spec_paths
  if (!Array.isArray(specs) || specs.length === 0 || !specs.every(text)) return { error: 'the fix plan has no authorization.spec_paths' }
  const proposals = plan.proposals ?? []
  if (!Array.isArray(proposals) || !proposals.every(isProposal)) return { error: 'the fix plan proposals must be [{ kind, flag?, summary }]' }
  return { specs: [...specs], proposals: proposals.map((p) => ({ kind: p.kind, ...(p.flag ? { flag: p.flag } : {}), summary: p.summary })) }
}

export const fixOpenedEvent = ({ kase, pr, branch, specs, ciBuild, proposals, observedAt, ref }) => ({
  apiVersion: API_VERSION, kind: 'Outcome', caseKey: kase.caseKey, settles: kase.caseId, event: 'fix-opened',
  value: { pr, branch, repo: FIX_REPO, specs, ...(ciBuild ? { ciBuild } : {}), proposals, draft: true },
  observedAt, source: { kind: 'areview-fix', ref },
})

export const fixSessionRef = (env) => {
  const { runtime, sessionId } = runtimeOf(env)
  return sessionId ? `${runtime}:${sessionId}` : 'run.sh fix-record'
}
