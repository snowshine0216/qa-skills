// I/O orchestrator lifted from skills/qa-browser-test/scripts/lib/githubIssuesStage.mjs
// so multiple skills (qa-browser-test, qa-plan-orchestrator) can reuse the flow.
// Reads improvement_suggestions.md, prompts or accepts a selection, files via
// fileIssuesForSuggestions, writes github_issues_filed.json.

import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import { parseSuggestions } from './suggestionsParser.mjs'
import { fileIssuesForSuggestions, isGhAvailable, SKIP_REASONS } from './index.mjs'

function shouldSkipAutoMode(envSkipVar, envForceVar) {
  if (process.env[envForceVar] === 'true') return false
  return process.env[envSkipVar] === 'true'
}

export function selectionForInput({ override, isTTY }) {
  if (override !== undefined) return override
  return isTTY ? null : 'none'
}

async function promptSelection(count, selectionEnvVar) {
  const automatic = selectionForInput({
    override: process.env[selectionEnvVar],
    isTTY: input.isTTY === true,
  })
  if (automatic !== null) return automatic
  const rl = createInterface({ input, output })
  try {
    return await rl.question(`Enter numbers to file (e.g. 1,3,5 / all / none) [1..${count}]: `)
  } finally {
    rl.close()
  }
}

// Env vars default to qa-browser-test's names for backward compat; callers
// may override via envVars arg to use their own namespace.
const DEFAULT_ENV = Object.freeze({
  skip: 'QA_BROWSER_SKIP_CONFIRM',
  force: 'QA_BROWSER_AUTO_FILE_ISSUES',
  selection: 'GH_ISSUE_SELECTION_OVERRIDE',
})

export async function runGithubIssuesStage({
  runId, runDir, selectionInput, dryRun = false, repo,
  runReportRelPath, envVars = DEFAULT_ENV,
}) {
  if (!runReportRelPath) {
    throw new Error('runGithubIssuesStage: runReportRelPath is required')
  }
  const outPath = join(runDir, 'github_issues_filed.json')
  const suggestionsPath = join(runDir, 'improvement_suggestions.md')

  let raw
  try { raw = await readFile(suggestionsPath, 'utf8') } catch {
    await writeFile(outPath, JSON.stringify({ filed: [], failed: [], skipped: SKIP_REASONS.NO_SUGGESTIONS }, null, 2) + '\n', 'utf8')
    return
  }

  const suggestions = parseSuggestions(raw)
  if (suggestions.length === 0) {
    await writeFile(outPath, JSON.stringify({ filed: [], failed: [], skipped: SKIP_REASONS.NO_SUGGESTIONS }, null, 2) + '\n', 'utf8')
    return
  }

  if (!dryRun && !isGhAvailable()) {
    console.warn('[github-issues] `gh` CLI not found on PATH — skipping issue creation')
    await writeFile(outPath, JSON.stringify({ filed: [], failed: [], skipped: SKIP_REASONS.GH_MISSING }, null, 2) + '\n', 'utf8')
    return
  }

  let resolvedSelection = selectionInput
  if (resolvedSelection === undefined) {
    if (shouldSkipAutoMode(envVars.skip, envVars.force)) {
      await writeFile(outPath, JSON.stringify({ filed: [], failed: [], skipped: SKIP_REASONS.AUTO_MODE }, null, 2) + '\n', 'utf8')
      return
    }
    console.log('\n=== Improvement suggestions ===')
    for (const s of suggestions) {
      console.log(`  ${s.number}. [${s.meta.severity}] ${s.title}`)
    }
    console.log('')
    resolvedSelection = await promptSelection(suggestions.length, envVars.selection)
  }

  const result = await fileIssuesForSuggestions(
    suggestions,
    { runId, runReportRelPath },
    { selectionInput: resolvedSelection, dryRun, repo },
  )

  const issueResult = (result.filed.length === 0 && result.failed.length === 0)
    ? { ...result, skipped: SKIP_REASONS.USER_DECLINED }
    : result

  await writeFile(outPath, JSON.stringify(issueResult, null, 2) + '\n', 'utf8')
}
