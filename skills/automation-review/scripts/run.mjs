#!/usr/bin/env node
// CLI boundary for automation-review: parse the verb, call the command, print one JSON line.
// A run that stops for judgment (or `hand`, for the hand check, or `fix`, for an approved fix) also
// prints `SPAWN_MANIFEST: <abs path>` and `RESUME: <command>` after the JSON line; the orchestrator
// dispatches the manifest (the hand manifest one request at a time), then runs the RESUME command;
// `pending --run <dir>` (read-only) shows which of the manifest's outputs are still missing or stale.
// Exit codes: 0 ok · 1 usage / validation · 2 environment (network, lock).
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { runCommand } from './lib/cli/runCommand.mjs'
import { RESUME_USAGE, RUN_USAGE } from './lib/cli/args.mjs'
import { resumeCommand } from './lib/cli/resumeCommand.mjs'
import { knownCommand } from './lib/cli/known.mjs'
import { KNOWN_USAGE } from './lib/cli/knownArgs.mjs'
import { credentialsCommand, CREDENTIALS_USAGE } from './lib/cli/credentials.mjs'
import { selfTestCommand } from './lib/cli/selfTest.mjs'
import { listCommand, statusCommand } from './lib/cli/status.mjs'
import { showCommand } from './lib/cli/show.mjs'
import { VIEW_USAGE } from './lib/cli/viewArgs.mjs'
import { approveCommand, handoffCommand } from './lib/cli/approve.mjs'
import { APPROVE_USAGE, HANDOFF_USAGE } from './lib/cli/approveArgs.mjs'
import { outcomeCommand } from './lib/cli/outcome.mjs'
import { OUTCOME_USAGE } from './lib/cli/outcomeArgs.mjs'
import { handCommand, handResumeCli } from './lib/cli/hand.mjs'
import { HAND_RESUME_USAGE, HAND_USAGE } from './lib/cli/handArgs.mjs'
import { scheduleCommand } from './lib/cli/schedule.mjs'
import { SCHEDULE_USAGE } from './lib/cli/scheduleArgs.mjs'
import { fileCommand } from './lib/cli/file.mjs'
import { FILE_USAGE } from './lib/cli/fileArgs.mjs'
import { fixRecordCommand } from './lib/cli/fixRecord.mjs'
import { FIX_RECORD_USAGE } from './lib/cli/fixRecordArgs.mjs'
import { fixCommand } from './lib/cli/fix.mjs'
import { fixResumeCommand } from './lib/cli/fixResume.mjs'
import { FIX_RESUME_USAGE, FIX_USAGE } from './lib/cli/fixArgs.mjs'
import { metricsCommand } from './lib/cli/metrics.mjs'
import { METRICS_USAGE } from './lib/cli/metrics.mjs'
import { pendingCommand } from './lib/cli/pending.mjs'
import { PENDING_USAGE } from './lib/cli/pendingArgs.mjs'

export const API_VERSION = 'automation-review/v1'

const USAGE = `${RUN_USAGE} | ${RESUME_USAGE} | ${HAND_USAGE} | ${HAND_RESUME_USAGE} | ${PENDING_USAGE} | ${KNOWN_USAGE} | ${CREDENTIALS_USAGE} | ${VIEW_USAGE} | ${APPROVE_USAGE} | ${HANDOFF_USAGE} | ${OUTCOME_USAGE} | ${FILE_USAGE} | ${FIX_USAGE} | ${FIX_RESUME_USAGE} | ${FIX_RECORD_USAGE} | ${METRICS_USAGE} | ${SCHEDULE_USAGE} | run.sh --self-test | run.sh --help`

/** Pure: the stdout lines for a command result. */
export const outputLines = (body) => [
  JSON.stringify({ apiVersion: API_VERSION, ...body }),
  ...(body.spawnManifest ? [`SPAWN_MANIFEST: ${body.spawnManifest}`, `RESUME: ${body.resume}`] : []),
]

const print = (body, write) => {
  write(outputLines(body).map((line) => `${line}\n`).join(''))
  return body.exitCode
}

const COMMANDS = Object.freeze({
  '--help': async () => ({ exitCode: 0, usage: USAGE }),
  '-h': async () => ({ exitCode: 0, usage: USAGE }),
  run: (args, deps) => runCommand(args, deps),
  resume: (args, deps) => resumeCommand(args, deps),
  known: (args, deps) => knownCommand(args, deps),
  credentials: (args, deps) => credentialsCommand(args, deps),
  '--self-test': (args, deps) => selfTestCommand(args, deps),
  status: (args, deps) => statusCommand(args, deps),
  list: (args, deps) => listCommand(args, deps),
  show: (args, deps) => showCommand(args, deps),
  approve: (args, deps) => approveCommand(args, deps),
  handoff: (args, deps) => handoffCommand(args, deps),
  outcome: (args, deps) => outcomeCommand(args, deps),
  hand: (args, deps) => handCommand(args, deps),
  'hand-resume': (args, deps) => handResumeCli(args, deps),
  pending: (args) => pendingCommand(args),
  metrics: (args, deps) => metricsCommand(args, deps),
  schedule: (args, deps) => scheduleCommand(args, deps),
  file: (args, deps) => fileCommand(args, deps),
  fix: (args, deps) => fixCommand(args, deps),
  'fix-resume': (args, deps) => fixResumeCommand(args, deps),
  'fix-record': (args, deps) => fixRecordCommand(args, deps),
})

export const main = async (argv, deps = {}, write = (s) => process.stdout.write(s)) => {
  const [verb, ...rest] = argv
  const command = COMMANDS[verb]
  if (!command) return print({ exitCode: 1, error: 'UNKNOWN_COMMAND', usage: USAGE }, write)
  try {
    return print(await command(rest, deps), write)
  } catch (error) {
    return print({ exitCode: 2, error: 'ENVIRONMENT', message: error.message }, write)
  }
}

if (isMainModule(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2))
}
