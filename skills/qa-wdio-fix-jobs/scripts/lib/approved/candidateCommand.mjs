#!/usr/bin/env node
// `run.sh candidate --mode approved-draft --case <caseId>` (ADR 0055; run by the scheduler after session D): validate
// the edits of the derived worktree in the mode (nothing is committed when that fails, incl. a worktree whose .git
// pointer or node_modules changed: Checkpoint F H2(a)), commit them (git against the recorded gitdir, no hooks, no
// fsmonitor: repoIsolation.mjs), scan the committed candidate against origin/<profile branch> and save
// work/safety_scan.json, then the candidate decision (approved/draftGate.mjs) in work/candidate.json, which local-run
// requires. ok (exit 0) only for 'candidate'; 'proposal-only' (a scan flag or an assertion line) and 'failed' (incl. a
// credential in the patch) exit 3.
import { execFile as execFileCallback } from 'node:child_process'
import { promisify } from 'node:util'
import { isMain, runCli } from './cli.mjs'
import { parseCaseArgs, withCase } from './context.mjs'
import { candidateDecision } from './draftGate.mjs'
import { evaluateCandidate, readJsonOrNull, validateCandidate, writeJson } from './gateIo.mjs'
import { isolatedGit } from './repoIsolation.mjs'

const execFile = promisify(execFileCallback)
export const parseCandidateArgs = parseCaseArgs('candidate')

const git = (cwd, args, isolation) => {
  const call = isolatedGit(isolation, args, process.env)
  return execFile('git', call.args, { cwd, env: call.env, encoding: 'utf8' })
}
const messageOf = (c) => `areview approved-draft fix: ${c.tcId} (${c.job}; locator / interaction-step changes)`

const commit = async (c, isolation) => {
  try {
    await git(c.worktree, ['add', '-A'], isolation)
    const staged = (await git(c.worktree, ['diff', '--cached', '--name-only'], isolation)).stdout.trim()
    if (staged !== '') await git(c.worktree, ['commit', '-q', '--no-verify', '-m', messageOf(c)], isolation)
    return null
  } catch (error) {
    return `commit failed: ${error.message.split('\n')[0]}`
  }
}

const record = async (c, decision, scan) => {
  if (scan?.ok) await writeJson(c.files.scan, scan)
  const candidateRevision = scan?.safetyScan?.candidateRevision ?? null
  await writeJson(c.files.candidate, { ...decision, candidateRevision })
  return { ok: decision.status === 'candidate', ...decision, candidateRevision, scan: scan?.ok ? c.files.scan : null }
}

export const candidate = withCase(async (c, env) => {
  const plan = await readJsonOrNull(c.files.plan)
  const proposals = plan?.proposals ?? []
  const before = await validateCandidate(c, plan, env)
  if (!before.report.ok) return record(c, candidateDecision({ validation: before.report, proposals }), null)
  const refused = await commit(c, before.isolation)
  if (refused) return record(c, { status: 'failed', reason: refused, proposals }, null)
  const evaluated = await evaluateCandidate(c, env)
  return record(c, candidateDecision(evaluated), evaluated.scan)
})

if (isMain(import.meta.url)) await runCli(parseCandidateArgs, (o) => candidate({ caseId: o.case }))
