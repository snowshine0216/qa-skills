// `pending --run <run folder>` (#1268), read-only: the run's state, the manifest it awaits outputs
// for (judge, judge repair, synth, synth repair, the hand batch or its retry round; none in any other
// state) with when it was dispatched (dispatchedAt + dispatchedAtSource: the time run.json records,
// else the manifest's mtime), and per request label, caseId / cluster, output_file and status
// (missing | written-since-dispatch | stale; a missing or stale judge output also names its input's
// bytes and images), plus a summary { total, missing, written, stale, ready }. Orchestrators poll it
// before RESUME and to restart a hand batch without dispatching a check twice. No lock is taken and
// nothing is written. Exit 0 ok · 1 USAGE, NOT_A_RUN, INVALID_RUN_FILES (the awaited manifest unreadable).
import { join, resolve } from 'node:path'
import { readPending } from '../dispatch/pendingIo.mjs'
import { readJsonOrNull } from '../runstate/runFiles.mjs'
import { PENDING_USAGE, parsePendingArgs } from './pendingArgs.mjs'

const COMMAND = 'pending'

export const pendingCommand = async (argv) => {
  const parsed = parsePendingArgs(argv)
  if (!parsed.ok) return { exitCode: 1, command: COMMAND, error: 'USAGE', errors: parsed.errors, usage: PENDING_USAGE }
  const runDir = resolve(parsed.args.run)
  const run = await readJsonOrNull(join(runDir, 'run.json'))
  if (run?.apiVersion !== 'automation-review/v1') return { exitCode: 1, command: COMMAND, error: 'NOT_A_RUN', message: `no readable automation-review run.json in ${runDir}`, runDir }
  const at = { command: COMMAND, runDir, runId: run.runId, state: run.state }
  const out = await readPending(runDir, run)
  if (out.error) return { exitCode: 1, ...at, error: 'INVALID_RUN_FILES', errors: [out.error] }
  return { exitCode: 0, ...at, ...out }
}
