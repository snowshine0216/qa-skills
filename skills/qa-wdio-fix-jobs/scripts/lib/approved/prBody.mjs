// The approved-draft PR text (ADR 0055), pure:
//   proseErrors   the agent-written plan (work/PR.md) is non-empty, holds no written password and no local
//                 file path (the PR is on GitHub; evidence is named relative to the run folder)
//   proposalTextErrors  the same checks plus the token checks on every proposal summary (they go into the body;
//                 Checkpoint F M5)
//   draftPrTitle  "[areview draft] <job> <TCs>: locator / interaction-step fix"
//   draftPrBody   the plan, the proposals left for the owner, the evidence paths (relative to the
//                 automation-review run folder), the CI build link and the draft-only notice
import { isAbsolute, join, relative } from 'node:path'
import { tokenFindings } from '../../../../../lib/tokenFindings.mjs'

const PASSWORD = /\b(?:password|passwd|pwd)\s*[:=]\s*\S/i
const LOCAL_PATH = /(?:^|[\s(`'"])\/(?:Users|home|private|tmp|var\/folders)\//

const textErrors = (label, text) => [
  ...(PASSWORD.test(text) ? [`${label} holds a written password`] : []),
  ...(LOCAL_PATH.test(text) ? [`${label} holds a local file path`] : []),
]

export const proseErrors = (prose) => {
  const text = String(prose ?? '')
  if (text.trim() === '') return ['work/PR.md is empty: write the plan first']
  return textErrors('work/PR.md', text)
}

/** The password, local-path and token (lib/tokenFindings.mjs) errors of each proposal summary; never the value. */
export const proposalTextErrors = (proposals, env = {}) => (Array.isArray(proposals) ? proposals : []).flatMap((p, i) => {
  const label = `proposals[${i}].summary`
  const text = String(p?.summary ?? '')
  return [...textErrors(label, text), ...tokenFindings(text, env).map((kind) => `${label} holds ${kind}`)]
})

export const draftPrTitle = ({ caseIds, job }) => `[areview draft] ${job} ${caseIds.join(', ')}: locator / interaction-step fix`

// A path of the fix run folder as the PR names it: relative to the automation-review run folder when inside
// it, else relative to the fix run folder.
const named = (approval, runDir) => (rel) => {
  const abs = join(runDir, rel)
  const fromRun = relative(approval.areview_run, abs)
  return fromRun.startsWith('..') || isAbsolute(fromRun) ? rel : fromRun
}

const proposalLine = (p) => `- ${p.kind}${p.flag ? ` (${p.flag})` : ''}: ${p.summary}`
const proposalLines = (proposals) => (proposals.length === 0 ? ['None.'] : proposals.map(proposalLine))

const ciLine = (ci) => (ci.build
  ? `- CI rerun: ${ci.build} (job ${ci.job}, Branch=${ci.branch})`
  : `- CI rerun: not triggered (${ci.reason})`)

export const draftPrBody = ({ prose, approval, runDir, proposals, evidence, candidateRevision, ci }) => {
  const path = named(approval, runDir)
  return [
    String(prose).trimEnd(),
    '',
    "## Proposals (not implemented; each needs the owner's approval)",
    '',
    ...proposalLines(proposals),
    '',
    '## Evidence (automation-review run folder)',
    '',
    `- automation-review case ${approval.case_id}, owner approval (fix) ${approval.approved_at}`,
    `- Fix plan: ${path('work/fix_plan.md')}, ${path('work/fix_plan.json')}`,
    `- Local headless runs, ${evidence.length} of ${evidence.length} green on ${candidateRevision.slice(0, 12)}: ${evidence.map(path).join(', ')}`,
    `- Safety scan (no flags): ${path('work/safety_scan.json')}`,
    ciLine(ci),
    '',
    '---',
    'Opened unattended by automation-review session D (qa-wdio-fix-jobs approved-draft mode, ADR 0055). Draft only: automation never merges this PR or marks it ready for review.',
    '',
  ].join('\n')
}
