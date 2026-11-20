#!/usr/bin/env node
// `run.sh candidate --mode approved-draft --run-dir <dir> --worktree <fix worktree> --base <ref>` (ADR 0055):
// validate the edits in the mode (nothing is committed when that fails), commit them in the fix worktree,
// scan the committed candidate and save work/safety_scan.json, then the candidate decision
// (approved/draftGate.mjs) in work/candidate.json. ok (exit 0) only for status 'candidate': the local runs
// come next. 'proposal-only' (a scan flag or an assertion line) and 'failed' exit 3.
import { execFile as execFileCallback } from 'node:child_process'
import { promisify } from 'node:util'
import { parseApprovedArgs } from './args.mjs'
import { isMain, runCli } from './cli.mjs'
import { candidateDecision } from './draftGate.mjs'
import { evaluateCandidate, readJsonOrNull, runFiles, validateCandidate, writeJson } from './gateIo.mjs'

const execFile = promisify(execFileCallback)
export const CANDIDATE_USAGE = 'candidate --mode approved-draft --run-dir <dir> --worktree <path> --base <ref>'
const SPEC = { usage: CANDIDATE_USAGE, values: ['--run-dir', '--worktree', '--base'], required: ['--run-dir', '--worktree', '--base'] }
export const parseCandidateArgs = (argv) => parseApprovedArgs(SPEC, argv)

const git = (cwd, args) => execFile('git', args, { cwd, encoding: 'utf8' })

const caseIdsOf = (plan) => (plan?.authorization?.selected_cases ?? []).map((c) => c?.id).filter(Boolean)
const messageOf = (plan) => `areview approved-draft fix: ${caseIdsOf(plan).join(', ')} (locator / interaction-step changes)`

const commit = async (worktree, plan) => {
  try {
    await git(worktree, ['add', '-A'])
    const staged = (await git(worktree, ['diff', '--cached', '--name-only'])).stdout.trim()
    if (staged !== '') await git(worktree, ['commit', '-q', '-m', messageOf(plan)])
    return null
  } catch (error) {
    return `commit failed: ${error.message.split('\n')[0]}`
  }
}

const record = async (runDir, decision, scan) => {
  const files = runFiles(runDir)
  if (scan?.ok) await writeJson(files.scan, scan)
  const candidateRevision = scan?.safetyScan?.candidateRevision ?? null
  await writeJson(files.candidate, { ...decision, candidateRevision })
  return { ok: decision.status === 'candidate', ...decision, candidateRevision, scan: scan?.ok ? files.scan : null }
}

export async function candidate({ runDir, worktree, base }) {
  const plan = await readJsonOrNull(runFiles(runDir).plan)
  const before = await validateCandidate({ runDir, worktree, plan })
  if (!before.ok) return record(runDir, candidateDecision({ validation: before, proposals: plan?.proposals ?? [] }), null)
  const refused = await commit(worktree, plan)
  if (refused) return record(runDir, { status: 'failed', reason: refused, proposals: plan?.proposals ?? [] }, null)
  const evaluated = await evaluateCandidate({ runDir, worktree, base })
  return record(runDir, candidateDecision(evaluated), evaluated.scan)
}

if (isMain(import.meta.url)) await runCli(parseCandidateArgs, candidate)
