#!/usr/bin/env node
// `run.sh publish --mode approved-draft --case <caseId>` (ADR 0055; run by the scheduler after the local runs), the
// point of no return. Branch, base, CI label and job are derived from the case (approved/context.mjs), in order:
//   1. the plan's approved-draft approval, then automation-review's own check that the case's fix state is approved;
//   2. the whole gate again from the files and the worktree (approved/draftGate.mjs) → work/draft_gate.json, first the
//      worktree's integrity (its .git pointer and node_modules, after the local run: Checkpoint F H2); anything but
//      ready stops here (proposal-only or failed): no push, no PR. Every git call from here on runs against the
//      recorded gitdir with fsmonitor and hooks off (repoIsolation.mjs); the push is --no-verify;
//   3. the agent's prose (work/PR.md) and every proposal summary (they go into the PR body): no password, local path
//      or credential; origin is github.com/<owner>/web-dossier;
//   4. the CI parameters of the failed job read BEFORE the push (no Branch / tcList parameter → failed, nothing pushed);
//   5. push HEAD to refs/heads/<branch> of origin only, --force-with-lease on the sha the previous automation push left
//      (<key>.push.json; none → the ref must not exist), then record the new sha;
//   6. the CI rerun on the branch; the build link (or the queue item while it waits);
//   7. a DRAFT PR in origin's own repository (an open draft of the branch is reused, its body replaced), checked to be
//      a draft of the branch; a PR URL of another repository is failed.
// Body { ok, status: draft-pr | proposal-only | failed | refused, reason?, pr?, branch, repo, specs, ciBuild?, proposals,
// evidence?, candidateRevision?, draft? }; also written to work/publish.json.
import { readFile, writeFile } from 'node:fs/promises'
import { tokenFindings } from '../../../../../lib/tokenFindings.mjs'
import { rerunParams } from '../ci/triggerParams.mjs'
import { isMain, runCli } from './cli.mjs'
import { parseCaseArgs, withCase } from './context.mjs'
import { draftDecision } from './draftGate.mjs'
import { evaluateCandidate, readJsonOrNull, writeJson } from './gateIo.mjs'
import { approvedDraftApprovalErrors } from './planMode.mjs'
import { draftPrBody, draftPrTitle, proposalTextErrors, proseErrors } from './prBody.mjs'
import { defaultDeps } from './publishIo.mjs'
import { githubRepoOf, isPrOfRepo } from './refs.mjs'
import { isolatedGit } from './repoIsolation.mjs'

export const parsePublishArgs = parseCaseArgs('publish')
const FIX_REPO = 'web-dossier'
const stop = (status, reason, extra = {}) => ({ ok: false, status, reason, ...extra })
const caseIdsOf = (plan) => (plan?.authorization?.selected_cases ?? []).map((s) => s?.id).filter(Boolean)

const jsonOrNull = (result) => {
  try {
    return result.ok ? JSON.parse(result.stdout) : null
  } catch {
    return null
  }
}

const approvalStop = async (c, plan, deps) => {
  const errors = approvedDraftApprovalErrors(plan?.approval)
  if (errors.length > 0) return stop('refused', `the plan carries no approved-draft approval: ${errors.join('; ')}`)
  const checked = await deps.checkApproval({ run: c.runDir, caseId: c.caseId })
  return checked.ok ? null : stop('refused', `${c.caseId} is not approved for an unattended fix (${checked.reason})`)
}

const gate = async (c, env) => {
  const evaluated = await evaluateCandidate(c, env)
  const decision = draftDecision({ ...evaluated, localRuns: await readJsonOrNull(c.files.localRuns) })
  const candidateRevision = evaluated.scan.safetyScan?.candidateRevision ?? null
  await writeJson(c.files.gate, { ...decision, candidateRevision, at: new Date().toISOString() })
  return { decision, candidateRevision, plan: evaluated.plan, isolation: evaluated.isolation }
}

// git in the worktree against the recorded gitdir, no fsmonitor, no hooks (Checkpoint F H2(c)).
const worktreeGit = (c, deps, isolation, args) => {
  const call = isolatedGit(isolation, args, {})
  return deps.git(c.worktree, call.args, call.env)
}

const ciParams = async (c, deps, plan) => {
  const job = await deps.jenkins(c.ci, ['job', '--job', c.job])
  if (!job.ok) return { reason: `job ${c.job} unreadable (${job.reason})` }
  return rerunParams(job.json.parameters, { branch: c.branch, caseIds: caseIdsOf(plan) })
}

const push = async (c, deps, { sha, isolation }) => {
  const last = await readJsonOrNull(c.pushRecord)
  const expected = last?.branch === c.branch && /^[0-9a-f]{40}$/.test(last.sha ?? '') ? last.sha : ''
  const pushed = await worktreeGit(c, deps, isolation, ['push', '--no-verify', `--force-with-lease=refs/heads/${c.branch}:${expected}`, 'origin', `HEAD:refs/heads/${c.branch}`])
  if (!pushed.ok) return `push failed (${pushed.reason})`
  await writeJson(c.pushRecord, { branch: c.branch, sha, at: new Date().toISOString() })
  return null
}

const triggerCi = async (c, deps, params) => {
  const built = await deps.jenkins(c.ci, ['build', '--job', c.job, '--params', JSON.stringify(params)])
  if (!built.ok || !built.json.queueUrl) return { reason: `trigger failed (${built.reason ?? 'no queue item'})` }
  const queued = await deps.jenkins(c.ci, ['queue-item', '--url', built.json.queueUrl])
  return { build: queued.ok && queued.json.executable?.url ? queued.json.executable.url : built.json.queueUrl }
}

const openPr = async (c, deps, { repo, title, bodyFile }) => {
  const listed = jsonOrNull(await deps.gh(['pr', 'list', '--repo', repo.slug, '--head', c.branch, '--state', 'open', '--json', 'url,isDraft']))
  const existing = Array.isArray(listed) ? listed[0] ?? null : null
  if (existing && !existing.isDraft) return { reason: `an open PR of ${c.branch} is not a draft (${existing.url})` }
  if (existing) return (await deps.gh(['pr', 'edit', existing.url, '--body-file', bodyFile])).ok ? { pr: existing.url } : { reason: 'gh pr edit failed' }
  const created = await deps.gh(['pr', 'create', '--draft', '--repo', repo.slug, '--head', c.branch, '--base', c.baseBranch, '--title', title, '--body-file', bodyFile])
  const pr = created.ok ? String(created.stdout).match(/https:\/\/github\.com\/\S+\/pull\/\d+/)?.[0] : null
  return pr ? { pr } : { reason: `gh pr create failed (${created.reason ?? 'no PR URL'})` }
}

const draftChecked = async (deps, pr, branch) => {
  const view = jsonOrNull(await deps.gh(['pr', 'view', pr, '--json', 'isDraft,url,headRefName']))
  return view?.isDraft === true && view.headRefName === branch
}

const proseStop = async (c, env, facts) => {
  const prose = await readFile(c.files.prose, 'utf8').catch(() => '')
  const problems = [...proseErrors(prose), ...tokenFindings(prose, env).map((kind) => `work/PR.md holds ${kind}`), ...proposalTextErrors(facts.proposals, env)]
  return problems.length > 0 ? { stop: stop('failed', problems.join('; '), facts) } : { prose }
}

const release = async (c, env, deps, { plan, decision, candidateRevision, isolation }) => {
  const facts = { branch: c.branch, repo: FIX_REPO, specs: plan.authorization.spec_paths, proposals: decision.proposals, evidence: decision.evidence, candidateRevision }
  const prose = await proseStop(c, env, facts)
  if (prose.stop) return prose.stop
  const remote = await worktreeGit(c, deps, isolation, ['remote', 'get-url', 'origin'])
  const repo = remote.ok ? githubRepoOf(remote.stdout) : null
  if (repo?.repo !== FIX_REPO) return stop('failed', `origin of ${c.worktree} is not github.com/<owner>/${FIX_REPO}`, facts)
  const params = await ciParams(c, deps, plan)
  if (!params.params) return stop('failed', `CI rerun not possible: ${params.reason}`, facts)
  const pushError = await push(c, deps, { sha: candidateRevision, isolation })
  if (pushError) return stop('failed', pushError, facts)
  const ci = await triggerCi(c, deps, params.params)
  if (!ci.build) return stop('failed', `CI rerun not triggered: ${ci.reason}`, facts)
  const body = draftPrBody({ prose: prose.prose, approval: { ...plan.approval, areview_run: c.runDir }, runDir: c.fixDir, proposals: decision.proposals, evidence: decision.evidence, candidateRevision, ci: { job: c.job, branch: c.branch, build: ci.build } })
  await writeFile(c.files.body, body)
  const opened = await openPr(c, deps, { repo, title: draftPrTitle({ caseIds: caseIdsOf(plan), job: c.job }), bodyFile: c.files.body })
  const withCi = { ...facts, ciBuild: ci.build }
  if (!opened.pr) return stop('failed', opened.reason, withCi)
  if (!isPrOfRepo(opened.pr, repo.slug)) return stop('failed', `${opened.pr} is not a pull request of ${repo.slug}`, withCi)
  if (!(await draftChecked(deps, opened.pr, c.branch))) return stop('failed', `${opened.pr} is not a draft of ${c.branch}; mark it draft by hand`, { ...withCi, pr: opened.pr })
  return { ok: true, status: 'draft-pr', pr: opened.pr, ...withCi, draft: true }
}

const attempt = async (c, env, deps) => {
  const plan = await readJsonOrNull(c.files.plan)
  const refused = await approvalStop(c, plan, deps)
  if (refused) return refused
  const gated = await gate(c, env)
  if (gated.decision.status !== 'ready') return { ok: false, ...gated.decision, candidateRevision: gated.candidateRevision }
  return release(c, env, deps, gated)
}

/** o: { caseId, env? }; deps: publishIo (checkApproval, git, jenkins, gh). */
export async function publish(o, deps) {
  return withCase(async (c, env) => {
    const body = await attempt(c, env, deps ?? defaultDeps(env))
    await writeJson(c.files.publish, { ...body, at: new Date().toISOString() })
    return body
  })(o)
}

if (isMain(import.meta.url)) await runCli(parsePublishArgs, (o) => publish({ caseId: o.case }))
