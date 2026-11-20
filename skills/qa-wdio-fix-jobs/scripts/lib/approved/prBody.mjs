// The approved-draft PR text (ADR 0055), pure:
//   proseErrors   the agent-written plan (work/PR.md) is non-empty, holds no written password and no local
//                 file path (the PR is on GitHub; evidence is named relative to the run folder)
//   draftPrTitle  "[areview draft] <job> <TCs>: locator / interaction-step fix"
//   draftPrBody   the plan, the proposals left for the owner, the evidence paths (relative to the
//                 automation-review run folder), the CI build link and the draft-only notice
import { isAbsolute, join, relative } from 'node:path'

const PASSWORD = /\b(?:password|passwd|pwd)\s*[:=]\s*\S/i
const LOCAL_PATH = /(?:^|[\s(`'"])\/(?:Users|home|private|tmp|var\/folders)\//

export const proseErrors = (prose) => {
  const text = String(prose ?? '')
  if (text.trim() === '') return ['work/PR.md is empty: write the plan first']
  return [
    ...(PASSWORD.test(text) ? ['work/PR.md holds a written password'] : []),
    ...(LOCAL_PATH.test(text) ? ['work/PR.md holds a local file path'] : []),
  ]
}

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
