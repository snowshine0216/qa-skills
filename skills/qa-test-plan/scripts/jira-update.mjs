// Upload the feature folder to its Jira issue at a plan gate (see SKILL.md "Jira handoff").
//   frozen   — at the skeleton stop: attach the package and comment, mentioning the QA owner.
//   approved — at Status: approved: attach the approved package and comment.
// Prints one JSON result. Exit 0 uploaded / unchanged / dry run, 1 a Jira or package failure, 2 usage or closed gate.
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createJiraCli } from '../../../lib/jira-handoff/jiraCli.mjs'
import { DEFAULT_QA_OWNER_FIELD } from '../../../lib/jira-handoff/owner.mjs'
import { runPlanHandoff } from './lib/jira/planHandoff.mjs'

const USAGE = 'Usage: node skills/qa-test-plan/scripts/jira-update.mjs <feature-dir> --event frozen|approved [--dry-run]'

function parseArgs(args) {
  const [featureDir, ...rest] = args
  const eventAt = rest.indexOf('--event')
  const event = eventAt >= 0 ? rest[eventAt + 1] : undefined
  const known = rest.every((arg, i) => arg === '--dry-run' || arg === '--event' || i === eventAt + 1)
  if (!featureDir || featureDir.startsWith('--') || !event || !known) return null
  return { featureDir: resolve(featureDir), event, dryRun: rest.includes('--dry-run') }
}

async function main(args) {
  const parsed = parseArgs(args)
  if (!parsed) return { code: 2, stderr: USAGE }
  const ownerField = process.env.JIRA_QA_OWNER_FIELD || DEFAULT_QA_OWNER_FIELD
  return runPlanHandoff({ ...parsed, jira: createJiraCli(), ownerField })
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
