// Session D's deterministic part, run by scheduled.sh (SPEC-actions "Clarified in F5": the agent writes, the
// scheduler acts), I/O edge. Every argument is derived in code from the caseId (lib/qa-review/fixLayout.mjs and
// fixContextIo.mjs inside the verbs); the qa-wdio-fix-jobs verbs run as subprocesses (skills share code only
// through lib/), each bounded (fix/chain.mjs) and with AUTOMATION_REVIEW_SESSION_CASE set to the case:
//   prepareFix  before the session: `worktree --mode approved-draft --case`, and the case's public view
//               (work/case.public.json) for the prompt, its `hand` the newest hand result of the TC
//               (fix/handEvidenceIo.mjs; the case file's is the decide-time one); a failed worktree records the case failed
//   finishFix   after the session: a session that did not exit 0 records failed ("session ended without a result");
//               else validate → candidate → local-run → publish, then `fix-record` with the ending (draft PR, or
//               proposal-only / failed with the reason); a step that leaves no result is recorded failed too
//   settleFix   after a chain the scheduler had to kill: failed, when no result is newer than the session start
// Each returns { exitCode: 0 when the case has a fresh result from its own work, 1 when it had to be settled, status }.
import { spawnSync } from 'node:child_process'
import { access } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runFolderOf } from '../../../../../lib/qa-review/dataRoot.mjs'
import { fixDirOf } from '../../../../../lib/qa-review/fixLayout.mjs'
import { runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { testSeamsOn } from '../../../../../lib/qa-review/testSeams.mjs'
import { readResult } from '../actions/resultsIo.mjs'
import { readCaseFile } from '../cli/knownCase.mjs'
import { fixRecordCommand } from '../cli/fixRecord.mjs'
import { publicCase } from '../cli/show.mjs'
import { writeJsonAtomic } from '../runstate/runFolder.mjs'
import { CHAIN, VERB_TIMEOUT_MS, endingOfSession, nextStep } from './chain.mjs'
import { withNewestHand } from './handEvidence.mjs'
import { readHandEvidence } from './handEvidenceIo.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const FIX_RUN_SH = resolve(HERE, '..', '..', '..', '..', 'qa-wdio-fix-jobs', 'scripts', 'run.sh')
const fixRunSh = (env) => (testSeamsOn(env) && env.AUTOMATION_REVIEW_TEST_FIX_RUN_SH) || FIX_RUN_SH

const lastJson = (stdout) => {
  const line = String(stdout ?? '').trim().split('\n').filter((l) => l.startsWith('{')).at(-1)
  try {
    return line ? JSON.parse(line) : null
  } catch {
    return null
  }
}

/** One approved-draft verb for the case, bounded; { exitCode, body, stderr, timedOut }. */
export const runFixVerb = (verb, caseId, env) => {
  const r = spawnSync('bash', [fixRunSh(env), verb, '--mode', 'approved-draft', '--case', caseId], {
    encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: VERB_TIMEOUT_MS[verb], killSignal: 'SIGKILL', env: { ...env, AUTOMATION_REVIEW_SESSION_CASE: caseId },
  })
  return { exitCode: r.status, body: lastJson(r.stdout), stderr: r.stderr, timedOut: r.error?.code === 'ETIMEDOUT' || r.signal === 'SIGKILL' }
}

const runDirOf = (dataRoot, caseId) => runFolderOf(dataRoot, runIdOfCaseId(caseId))
const exists = (path) => access(path).then(() => true, () => false)

const record = async (ctx, caseId, ending) => {
  const plan = join(fixDirOf(runDirOf(ctx.dataRoot, caseId), caseId), 'work', 'fix_plan.json')
  const planArgs = (await exists(plan)) ? ['--plan', plan] : []
  const base = ['--run', runDirOf(ctx.dataRoot, caseId), '--case', caseId]
  const argv = ending.pr
    ? [...base, '--pr', ending.pr, '--plan', plan, ...(ending.ciBuild ? ['--ci-build', ending.ciBuild] : [])]
    : [...base, '--status', ending.status, '--reason', ending.reason, ...planArgs]
  const out = await fixRecordCommand(argv, ctx.deps)
  if (out.exitCode === 0 || !ending.pr || out.status === 'draft-pr') return out
  return fixRecordCommand([...base, '--status', 'failed', '--reason', `fix-record refused the draft PR ${ending.pr} (${out.error})`, ...planArgs], ctx.deps)
}

const freshSince = async (ctx, caseId, since) => {
  const result = await readResult(runDirOf(ctx.dataRoot, caseId), 'fix', caseId)
  return result?.at != null && String(result.at) >= String(since)
}

/** ctx: { dataRoot, env, deps (runDeps for fix-record) }. */
export const prepareFix = async (ctx, caseId) => {
  const worktree = runFixVerb('worktree', caseId, ctx.env)
  const step = worktree.exitCode === 0 && worktree.body?.ok ? { next: true } : { record: { status: 'failed', reason: `worktree: ${worktree.body?.reason ?? `exit ${worktree.exitCode}`}` } }
  if (step.record) return { exitCode: 1, status: 'failed', recorded: await record(ctx, caseId, step.record) }
  const found = await readCaseFile(ctx.dataRoot, caseId)
  if (!found.ok) return { exitCode: 0, status: 'ready' }
  const kase = withNewestHand(found.kase, await readHandEvidence(ctx.dataRoot, caseId))
  await writeJsonAtomic(join(fixDirOf(runDirOf(ctx.dataRoot, caseId), caseId), 'work', 'case.public.json'), publicCase(kase))
  return { exitCode: 0, status: 'ready' }
}

const runChain = async (ctx, caseId) => {
  for (const verb of CHAIN) {
    const step = nextStep(verb, runFixVerb(verb, caseId, ctx.env))
    if (!step.next) return step.record ?? step
  }
  return { status: 'failed', reason: 'the chain ended without a publish result' }
}

export const finishFix = async (ctx, caseId, { sessionExit, since }) => {
  const ending = endingOfSession(sessionExit) ?? (await runChain(ctx, caseId))
  const recorded = await record(ctx, caseId, ending)
  if (await freshSince(ctx, caseId, since)) return { exitCode: endingOfSession(sessionExit) ? 1 : 0, status: recorded.status ?? ending.status, recorded }
  return settleFix(ctx, caseId, { since, reason: `fix chain ended without a result (${recorded.error ?? 'no result file'})` })
}

export const settleFix = async (ctx, caseId, { since, reason }) => {
  if (await freshSince(ctx, caseId, since)) return { exitCode: 0, status: 'settled-already' }
  const recorded = await record(ctx, caseId, { status: 'failed', reason })
  return { exitCode: 1, status: 'failed', recorded }
}
