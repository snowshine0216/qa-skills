#!/usr/bin/env node
// Entry for the defect-verify queue: real Jira and filesystem I/O bound to the core in lib/verify/.
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { promisify } from 'node:util'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mergeConfig, loadDotenv } from '../../../lib/env.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { resolveMainRepoRoot } from '../../../lib/run-trace/paths.mjs'
import { appendTrace } from '../../../lib/run-trace/writer.mjs'
import { main as stampMain } from '../../../lib/run-receipt/stamp.mjs'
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

// Run-folder I/O. The data root is always the primary checkout (or QA_SKILLS_MAIN_ROOT), never this clone.
const runFolderDeps = (env) => ({
  now: () => new Date(),
  mainRoot: () => resolveMainRepoRoot({ env }),
  makeDir: (path) => mkdirSync(path, { recursive: true }),
  isDir: (path) => existsSync(path) && statSync(path).isDirectory(),
  writeStamp: ({ runDir, phase }) => stampMain(['--skill', 'defect-verify', '--run-dir', runDir, '--phase', phase], { env }),
  appendTrace,
})

if (isMainModule(import.meta.url)) {
  const env = mergeConfig(process.env, loadDotenv())
  const res = await runVerify(process.argv.slice(2), { env, listIssues, runJira, ...runFolderDeps(env) })
  process.stdout.write(res.stdout)
  process.stderr.write(res.stderr)
  process.exit(res.code)
}
