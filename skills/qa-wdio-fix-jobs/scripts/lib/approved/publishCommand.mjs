#!/usr/bin/env node
// `run.sh publish --mode approved-draft --run-dir <dir> --worktree <fix worktree> --base <ref> --branch
// areview/<profile>/<tc> --ci <label> --job <failed job>` (ADR 0055), the point of no return, in order:
//   1. the plan's approval reference, bound to the branch (areview/<profile>/<tc> of its case) and to the plan's
//      selected cases, then automation-review's own check that the case's fix.state is approved;
//   2. the whole gate again from the files and the worktree (validate, scan of HEAD, assertion lines, the
//      local runs of that revision: approved/draftGate.mjs) → work/draft_gate.json; anything but ready stops
//      here: no push, no PR (proposal-only or failed, with the reason, proposals and evidence);
//   3. the agent's plan (work/PR.md) checked; the origin must be github.com/<owner>/web-dossier;
//   4. push HEAD to refs/heads/<branch> of origin, nothing else;
//   5. the CI rerun: the failed job on the branch with its stored parameters (no Branch parameter, or a failed
//      trigger → failed, no PR); the build link (or the queue item while it waits);
//   6. a DRAFT PR (an open draft of the branch is reused, its body replaced), then gh pr view must say draft.
// Body { ok, status: draft-pr | proposal-only | failed | refused, reason?, pr?, branch, repo, specs, ciBuild?,
// proposals, evidence?, candidateRevision?, draft? }; also written to work/publish.json.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { rerunParams } from '../ci/triggerParams.mjs'
import { parseApprovedArgs } from './args.mjs'
import { isMain, runCli } from './cli.mjs'
import { draftDecision } from './draftGate.mjs'
import { evaluateCandidate, readJsonOrNull, runFiles, writeJson } from './gateIo.mjs'
import { approvedDraftApprovalErrors } from './planMode.mjs'
import { draftPrBody, draftPrTitle, proseErrors } from './prBody.mjs'
import { defaultDeps } from './publishIo.mjs'
import { fixBranchErrors, githubRepoOf } from './refs.mjs'

export const PUBLISH_USAGE = 'publish --mode approved-draft --run-dir <dir> --worktree <path> --base <ref> --branch areview/<profile>/<tc> --ci <label> --job <job>'
const FLAGS = ['--run-dir', '--worktree', '--base', '--branch', '--ci', '--job']
export const parsePublishArgs = (argv) => {
  const options = parseApprovedArgs({ usage: PUBLISH_USAGE, values: FLAGS, required: FLAGS }, argv)
  const errors = fixBranchErrors(options.branch)
  if (errors.length > 0) throw new Error(`${errors[0]}. Usage: ${PUBLISH_USAGE}`)
  return options
}

const FIX_REPO = 'web-dossier'
const stop = (status, reason, extra = {}) => ({ ok: false, status, reason, ...extra })
const caseIdsOf = (plan) => (plan?.authorization?.selected_cases ?? []).map((c) => c?.id).filter(Boolean)
const baseBranch = (base) => base.replace(/^origin\//, '')

// The approved case binds the branch and the plan: areview/<profile>/<tc> of its caseId
// (<profile>:<date>:<adapter>:<job>:<tc>), and its TC among the plan's selected cases.
const bindingStop = (plan, branch) => {
  const parts = plan.approval.case_id.split(':')
  const [profile, tc] = [parts[0], parts.at(-1)]
  if (!caseIdsOf(plan).includes(tc)) return stop('refused', `the plan's selected_cases do not include ${tc} of ${plan.approval.case_id}`)
  const expected = `areview/${profile}/${tc}`
  return branch === expected ? null : stop('refused', `the branch must be ${expected} for ${plan.approval.case_id} (got ${branch})`)
}

const approvalStop = async (plan, deps, branch) => {
  const errors = approvedDraftApprovalErrors(plan?.approval)
  if (errors.length > 0) return stop('refused', `the plan carries no approved-draft approval: ${errors.join('; ')}`)
  const unbound = bindingStop(plan, branch)
  if (unbound) return unbound
  const checked = await deps.checkApproval({ run: plan.approval.areview_run, caseId: plan.approval.case_id })
  return checked.ok ? null : stop('refused', `${plan.approval.case_id} is not approved for an unattended fix (${checked.reason})`)
}

const originRepo = async (deps, worktree) => {
  const remote = await deps.git(worktree, ['remote', 'get-url', 'origin'])
  const repo = remote.ok ? githubRepoOf(remote.stdout) : null
  return repo?.repo === FIX_REPO ? repo : null
}

const triggerCi = async (deps, o, caseIds) => {
  const job = await deps.jenkins(o.ci, ['job', '--job', o.job])
  if (!job.ok) return { reason: `job ${o.job} unreadable (${job.reason})` }
  const rerun = rerunParams(job.json.parameters, { branch: o.branch, caseIds })
  if (rerun.reason) return rerun
  const built = await deps.jenkins(o.ci, ['build', '--job', o.job, '--params', JSON.stringify(rerun.params)])
  if (!built.ok || !built.json.queueUrl) return { reason: `trigger failed (${built.reason ?? 'no queue item'})` }
  const queued = await deps.jenkins(o.ci, ['queue-item', '--url', built.json.queueUrl])
  return { build: queued.ok && queued.json.executable?.url ? queued.json.executable.url : built.json.queueUrl }
}

const jsonOrNull = (result) => {
  try {
    return result.ok ? JSON.parse(result.stdout) : null
  } catch {
    return null
  }
}

const existingPr = async (deps, repo, branch) => {
  const listed = jsonOrNull(await deps.gh(['pr', 'list', '--repo', repo.slug, '--head', branch, '--state', 'open', '--json', 'url,isDraft']))
  return Array.isArray(listed) ? (listed[0] ?? null) : null
}

const openPr = async (deps, { repo, o, title, bodyFile }) => {
  const existing = await existingPr(deps, repo, o.branch)
  if (existing && !existing.isDraft) return { reason: `an open PR of ${o.branch} is not a draft (${existing.url})` }
  if (existing) {
    const edited = await deps.gh(['pr', 'edit', existing.url, '--body-file', bodyFile])
    return edited.ok ? { pr: existing.url } : { reason: `gh pr edit failed (${edited.reason})` }
  }
  const created = await deps.gh(['pr', 'create', '--draft', '--repo', repo.slug, '--head', o.branch, '--base', baseBranch(o.base), '--title', title, '--body-file', bodyFile])
  const pr = created.ok ? String(created.stdout).match(/https:\/\/github\.com\/\S+\/pull\/\d+/)?.[0] : null
  return pr ? { pr } : { reason: `gh pr create failed (${created.reason ?? 'no PR URL'})` }
}

const draftChecked = async (deps, pr, branch) => {
  const view = jsonOrNull(await deps.gh(['pr', 'view', pr, '--json', 'isDraft,url,headRefName']))
  return view?.isDraft === true && view.headRefName === branch
}

const gate = async (o) => {
  const evaluated = await evaluateCandidate(o)
  const decision = draftDecision({ ...evaluated, localRuns: await readJsonOrNull(runFiles(o.runDir).localRuns) })
  const candidateRevision = evaluated.scan.safetyScan?.candidateRevision ?? null
  await writeJson(runFiles(o.runDir).gate, { ...decision, candidateRevision, at: new Date().toISOString() })
  return { decision, candidateRevision, plan: evaluated.plan }
}

const release = async (o, deps, { plan, decision, candidateRevision }) => {
  const facts = { branch: o.branch, repo: FIX_REPO, specs: plan.authorization.spec_paths, proposals: decision.proposals, evidence: decision.evidence, candidateRevision }
  const prose = await readFile(runFiles(o.runDir).prose, 'utf8').catch(() => '')
  const proseProblems = proseErrors(prose)
  if (proseProblems.length > 0) return stop('failed', proseProblems.join('; '), facts)
  const repo = await originRepo(deps, o.worktree)
  if (!repo) return stop('failed', `origin of ${o.worktree} is not github.com/<owner>/${FIX_REPO}`, facts)
  const pushed = await deps.git(o.worktree, ['push', '--force', 'origin', `HEAD:refs/heads/${o.branch}`])
  if (!pushed.ok) return stop('failed', `push failed (${pushed.reason})`, facts)
  const ci = await triggerCi(deps, o, caseIdsOf(plan))
  if (!ci.build) return stop('failed', `CI rerun not triggered: ${ci.reason}`, facts)
  const bodyFile = join(o.runDir, 'work', 'PR.body.md')
  await writeFile(bodyFile, draftPrBody({ prose, approval: plan.approval, runDir: o.runDir, proposals: decision.proposals, evidence: decision.evidence, candidateRevision, ci: { job: o.job, branch: o.branch, build: ci.build } }))
  const opened = await openPr(deps, { repo, o, title: draftPrTitle({ caseIds: caseIdsOf(plan), job: o.job }), bodyFile })
  if (!opened.pr) return stop('failed', opened.reason, { ...facts, ciBuild: ci.build })
  if (!(await draftChecked(deps, opened.pr, o.branch))) return stop('failed', `${opened.pr} is not a draft of ${o.branch}; mark it draft by hand`, { ...facts, ciBuild: ci.build, pr: opened.pr })
  return { ok: true, status: 'draft-pr', pr: opened.pr, ...facts, ciBuild: ci.build, draft: true }
}

const attempt = async (o, deps) => {
  const plan = await readJsonOrNull(runFiles(o.runDir).plan)
  const refused = await approvalStop(plan, deps, o.branch)
  if (refused) return refused
  const gated = await gate(o)
  if (gated.decision.status !== 'ready') return { ok: false, ...gated.decision, candidateRevision: gated.candidateRevision }
  return release(o, deps, gated)
}

export async function publish(o, deps = defaultDeps()) {
  const body = await attempt(o, deps)
  await writeJson(join(o.runDir, 'work', 'publish.json'), { ...body, at: new Date().toISOString() })
  return body
}

if (isMain(import.meta.url)) await runCli(parsePublishArgs, (o) => publish(o))
