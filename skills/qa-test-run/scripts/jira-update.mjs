// The qa-test-run Jira handoff (see SKILL.md "Jira handoff").
//   start  <runDir> — move the feature issue to Validation In Progress and comment, mentioning the QA owner.
//   upload <runDir> — attach the run folder as one zip. Run it only after the owner says yes.
// Prints one JSON result. Exit 0 done / unchanged / dry run, 1 a Jira failure, 2 usage or closed gate.
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createJiraCli } from '../../../lib/jira-handoff/jiraCli.mjs'
import { DEFAULT_QA_OWNER_FIELD } from '../../../lib/jira-handoff/owner.mjs'
import { runStart, runUpload } from './lib/jira/runHandoff.mjs'

const USAGE = 'Usage: node skills/qa-test-run/scripts/jira-update.mjs start|upload <runDir> [--dry-run]'
const VERBS = { start: runStart, upload: runUpload }

function parseArgs(args) {
  const [verb, runDir, ...rest] = args
  if (!VERBS[verb] || !runDir || runDir.startsWith('--')) return null
  if (!rest.every((arg) => arg === '--dry-run')) return null
  return { verb, runDir: resolve(runDir), dryRun: rest.includes('--dry-run') }
}

async function main(args) {
  const parsed = parseArgs(args)
  if (!parsed) return { code: 2, stderr: USAGE }
  const ownerField = process.env.JIRA_QA_OWNER_FIELD || DEFAULT_QA_OWNER_FIELD
  return VERBS[parsed.verb]({ runDir: parsed.runDir, dryRun: parsed.dryRun, jira: createJiraCli(), ownerField })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2))
    .then(({ code, result, stderr }) => {
      if (result) process.stdout.write(`${JSON.stringify(result)}\n`)
      if (stderr) process.stderr.write(`${stderr}\n`)
      process.exitCode = code
    })
    .catch((error) => {
      process.stderr.write(`${error.message}\n`)
      process.exitCode = 1
    })
}
