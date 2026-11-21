#!/usr/bin/env node
// Entry for the defect-verify queue: real Jira I/O bound to the pure core in lib/verify/.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mergeConfig, loadDotenv } from '../../../lib/env.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { runVerify } from './lib/verify/cli.mjs'

const run = promisify(execFile)
const JIRA_SCRIPTS = resolve(dirname(fileURLToPath(import.meta.url)), '../../jira-cli/scripts')
const MAX_BUFFER = 64 * 1024 * 1024

const listIssues = async (where) => {
  const { stdout } = await run(
    'bash',
    [resolve(JIRA_SCRIPTS, 'search-jira.sh'), '--jql', where, '--raw'],
    { maxBuffer: MAX_BUFFER },
  )
  const issues = JSON.parse(stdout || '[]')
  if (!Array.isArray(issues)) throw new Error('unexpected Jira search output')
  return issues
}

const runJira = async (args) => {
  await run('bash', [resolve(JIRA_SCRIPTS, 'jira-run.sh'), ...args], { maxBuffer: MAX_BUFFER })
}

if (isMainModule(import.meta.url)) {
  const env = mergeConfig(process.env, loadDotenv())
  const res = await runVerify(process.argv.slice(2), { env, listIssues, runJira })
  process.stdout.write(res.stdout)
  process.stderr.write(res.stderr)
  process.exit(res.code)
}
