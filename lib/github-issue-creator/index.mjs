// I/O boundary: wraps `gh issue create` for one or many suggestions.
// The bulk-selection interactive prompt is handled here; wiring into stdin
// or an env-var override keeps the function testable.

import { spawnSync } from 'node:child_process'
import { parseUserSelection } from './bulkSelector.mjs'
import { buildIssueBody } from './issueBodyBuilder.mjs'

// Canonical `skipped` values written to github_issues_filed.json by callers
// (e.g. runGithubIssuesStage). Kept here so shared consumers like
// qa-plan-orchestrator can reference the same names without drift.
export const SKIP_REASONS = Object.freeze({
  NO_SUGGESTIONS: 'no-suggestions',
  GH_MISSING: 'gh-missing',
  AUTO_MODE: 'auto-mode',
  USER_DECLINED: 'user-declined',
})

const SHELL_SAFE = /^[A-Za-z0-9_\-./+=:@,]+$/

function shellSingleQuote(arg) {
  if (SHELL_SAFE.test(arg)) return arg
  return `'${arg.replace(/'/g, `'\\''`)}'`
}

function createIssueViaGh({ title, body, labels, repo }, { dryRun }) {
  const args = ['issue', 'create', '--title', title, '--body', body]
  for (const l of labels) args.push('--label', l)
  if (repo) args.push('--repo', repo)

  if (dryRun) {
    const shellQuoted = args.map(shellSingleQuote).join(' ')
    return { dryRunCommand: `gh ${shellQuoted}`, url: null, number: null }
  }
  const { status, stdout, stderr } = spawnSync('gh', args, { encoding: 'utf8' })
  if (status !== 0) {
    throw new Error(`gh issue create failed (exit ${status}): ${stderr.trim() || stdout.trim()}`)
  }
  const url = stdout.trim()
  const number = Number(url.match(/\/issues\/(\d+)$/)?.[1]) || null
  return { url, number, dryRunCommand: null }
}

export async function fileIssuesForSuggestions(suggestions, runContext, opts = {}) {
  const { selectionInput, dryRun = false, repo } = opts
  const indices = parseUserSelection(selectionInput, suggestions.length)

  const filed = []
  const failed = []
  for (const n of indices) {
    const suggestion = suggestions[n - 1]
    if (!suggestion) continue
    const { title, body, labels } = buildIssueBody(suggestion, runContext)
    try {
      const result = createIssueViaGh({ title, body, labels, repo }, { dryRun })
      filed.push({ number: n, title, ...result })
    } catch (err) {
      failed.push({ number: n, title, reason: err.message })
    }
  }
  return { filed, failed }
}

export function isGhAvailable() {
  const { status } = spawnSync('gh', ['--version'], { encoding: 'utf8' })
  return status === 0
}
