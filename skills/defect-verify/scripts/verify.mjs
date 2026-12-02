#!/usr/bin/env node
// Entry for the defect-verify queue: real Jira and filesystem I/O bound to the core in lib/verify/.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mergeConfig, loadDotenv } from '../../../lib/env.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { resolveMainRepoRoot } from '../../../lib/run-trace/paths.mjs'
import { appendTrace, TRACE_FILENAME } from '../../../lib/run-trace/writer.mjs'
import { main as stampMain } from '../../../lib/run-receipt/stamp.mjs'
import { runVerify } from './lib/verify/cli.mjs'
import { writeEndMetrics } from './lib/verify/taskMetricsEnd.mjs'
import { postToWebhook } from '../../../lib/teams/client.mjs'
import { parseCommentResponse } from './lib/verify/comment.mjs'
import { runBounded, jiraTimeoutMs, fetchTransitions, fetchIssueWithNames, fetchComments, fetchMyself } from './lib/verify/jiraIo.mjs'
import { loadSessionUsage } from './lib/cost/sessionLogs.mjs'
import { sessionPeers } from './lib/verify/sessionPeers.mjs'
import { readEffort, writeTaskMetrics } from '../../../lib/task-metrics/index.mjs'

const JIRA_SCRIPTS = resolve(dirname(fileURLToPath(import.meta.url)), '../../jira-cli/scripts')

// Jira children run with stdin closed and a timeout (DEFECT_VERIFY_JIRA_TIMEOUT_MS); see jiraIo.mjs.
const jiraDeps = (env) => {
  const opts = { timeoutMs: jiraTimeoutMs(env), env: process.env }
  const listIssues = async (where) => {
    const stdout = await runBounded('bash', [resolve(JIRA_SCRIPTS, 'search-jira.sh'), '--jql', where, '--raw'], opts)
    const issues = JSON.parse(stdout || '[]')
    if (!Array.isArray(issues)) throw new Error('unexpected Jira search output')
    return issues
  }
  const runJira = async (args) => {
    await runBounded('bash', [resolve(JIRA_SCRIPTS, 'jira-run.sh'), ...args], opts)
  }
  const postComment = async (key, payloadPath) =>
    parseCommentResponse(await runBounded('bash', [resolve(JIRA_SCRIPTS, 'comment-jira.sh'), key, payloadPath], opts))
  return {
    listIssues, runJira, fetchTransitions, fetchIssueWithNames, postComment,
    fetchComments: (key) => fetchComments(key, env),
    fetchMyself: () => fetchMyself(env),
  }
}

const parseJsonLine = (line) => {
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}

// <RUN_DIR>/trace.jsonl as records; a missing file is an empty trace, a bad line is skipped.
const readTrace = (runDir) => {
  const path = join(runDir, TRACE_FILENAME)
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map(parseJsonLine).filter(Boolean)
}

// Run-folder I/O. The data root is always the primary checkout (or QA_SKILLS_MAIN_ROOT), never this clone.
const runFolderDeps = (env) => ({
  now: () => new Date(),
  machineTz: Intl.DateTimeFormat().resolvedOptions().timeZone,
  mainRoot: () => resolveMainRepoRoot({ env }),
  makeDir: (path) => mkdirSync(path, { recursive: true }),
  listDir: (path) => (existsSync(path) ? readdirSync(path) : []),
  isDir: (path) => existsSync(path) && statSync(path).isDirectory(),
  writeStamp: ({ runDir, phase }) => stampMain(['--skill', 'defect-verify', '--run-dir', runDir, '--phase', phase], { env }),
  appendTrace,
  writeJson: (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n'),
  readTrace,
  loadSession: (runDir) => loadSessionUsage({ runDir, env }),
  writeFile: (path, text) => writeFileSync(path, text),
  readJson: (path) => JSON.parse(readFileSync(path, 'utf8')),
  readText: (path) => readFileSync(path, 'utf8'),
  isFile: (path) => existsSync(path) && statSync(path).isFile(),
  random: Math.random,
  metrics: {
    readTrace,
    loadSession: (runDir, opts = {}) => loadSessionUsage({ runDir, env, names: opts.names }),
    readJson: (path) => JSON.parse(readFileSync(path, 'utf8')),
    readText: (path) => readFileSync(path, 'utf8'),
    isFile: (path) => existsSync(path) && statSync(path).isFile(),
    listDir: (path) => (existsSync(path) ? readdirSync(path) : []),
    sessionPeers,
    readEffort,
    writeTaskMetrics,
    now: () => new Date(),
    skillMdPath: join(dirname(fileURLToPath(import.meta.url)), '..', 'SKILL.md'),
  },
})

// notify-owners (V4.2): post through lib/teams, then rewrite the run's record so it carries owner_notified.
// accounts --save: append a commented block to the primary checkout's gitignored .env.
const dotenvDeps = (env) => ({
  appendDotenv: (lines, why) => {
    const path = join(resolveMainRepoRoot({ env }), '.env')
    appendFileSync(path, `\n# ${why} (added by defect-verify accounts --save)\n${lines.join('\n')}\n`)
  },
})

const notifyDeps = (folder) => ({
  postTeams: (url, payload) => postToWebhook(url, payload),
  refreshMetrics: (runDir) => writeEndMetrics(runDir, folder.metrics),
})

if (isMainModule(import.meta.url)) {
  const env = mergeConfig(process.env, loadDotenv())
  const folder = runFolderDeps(env)
  const res = await runVerify(process.argv.slice(2), { env, ...jiraDeps(env), ...folder, ...notifyDeps(folder), ...dotenvDeps(env) })
  process.stdout.write(res.stdout)
  process.stderr.write(res.stderr)
  process.exit(res.code)
}
