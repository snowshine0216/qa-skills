// The approved-draft verbs' input (ADR 0055, security audit): `--mode approved-draft --case <caseId>` and nothing
// else. Every path, branch, base, repo, CI label and job comes from lib/qa-review/fixContextIo.mjs (the data root
// from QA_SKILLS_MAIN_ROOT only, the session case guard included); the run-local files from the fix run folder.
import { join } from 'node:path'
import { readFixContext } from '../../../../../lib/qa-review/fixContextIo.mjs'
import { parseApprovedArgs } from './args.mjs'

export const caseUsage = (verb) => `${verb} --mode approved-draft --case <caseId>`

/** argv → { case } (throws the usage on anything else). */
export const parseCaseArgs = (verb) => (argv) => parseApprovedArgs({ usage: caseUsage(verb), values: ['--case'], required: ['--case'] }, argv)

export const fixFiles = (fixDir) => ({
  plan: join(fixDir, 'work', 'fix_plan.json'),
  humanPlan: join(fixDir, 'work', 'fix_plan.md'),
  reuse: join(fixDir, 'context', 'page_object_reuse.json'),
  worktreeRecord: join(fixDir, 'work', 'worktree.json'),
  scan: join(fixDir, 'work', 'safety_scan.json'),
  candidate: join(fixDir, 'work', 'candidate.json'),
  localRuns: join(fixDir, 'work', 'local_runs.json'),
  gate: join(fixDir, 'work', 'draft_gate.json'),
  prose: join(fixDir, 'work', 'PR.md'),
  body: join(fixDir, 'work', 'PR.body.md'),
  publish: join(fixDir, 'work', 'publish.json'),
})

/** Runs `command(context, env)` for the case, or the refusal body when the context cannot be derived. */
export const withCase = (command) => async ({ caseId, env = process.env }) => {
  const read = await readFixContext({ caseId, env })
  if (!read.ok) return { ok: false, status: 'refused', reason: read.error }
  return command({ ...read.context, files: fixFiles(read.context.fixDir) }, env)
}
