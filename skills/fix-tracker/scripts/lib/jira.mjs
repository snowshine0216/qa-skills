// skills/fix-tracker/scripts/lib/jira.mjs
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { parseBotComments } from './discovery.mjs'

const SKILLS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const JIRA_RUN = join(SKILLS, 'jira-cli', 'scripts', 'jira-run.sh')
const JIRA_SEARCH = join(SKILLS, 'jira-cli', 'scripts', 'search-jira.sh')

export function defaultJiraRunner(args) {
  return execFileSync('bash', [JIRA_RUN, ...args], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
}
export function defaultJqlSearch(jql) {
  return execFileSync('bash', [JIRA_SEARCH, '--jql', jql, '--plain', '--columns', 'key', '--no-headers'],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
}

// Effect: read the issue's comments, parse the bot's PR-event lines
export function botPrEvents(key, commentsN = 50, run = defaultJiraRunner) {
  const text = run(['issue', 'view', key, '--comments', String(commentsN), '--plain'])
  return parseBotComments(text)
}

// Effect (advisory): JQL keys; any failure degrades to { keys: [], error }
export function jqlIssueKeys(jql, search = defaultJqlSearch) {
  if (!jql) return { keys: [], error: null }
  try {
    const out = search(jql)
    const keys = out.split('\n').map((l) => l.trim()).filter((l) => /^[A-Z][A-Z0-9]+-\d+$/.test(l))
    return { keys, error: null }
  } catch (err) {
    return { keys: [], error: String(err.message ?? err) }
  }
}
