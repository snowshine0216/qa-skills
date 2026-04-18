// I/O orchestrator for Stage 11 — github_issues.
// Reads improvement_suggestions.md, prompts for selection (or reads env override),
// files issues via lib/github-issue-creator, writes github_issues_filed.json.

import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import { parseSuggestions } from '../../../../lib/github-issue-creator/suggestionsParser.mjs'
import { fileIssuesForSuggestions, isGhAvailable, SKIP_REASONS } from '../../../../lib/github-issue-creator/index.mjs'

function shouldSkipAutoMode() {
  if (process.env.QA_BROWSER_AUTO_FILE_ISSUES === 'true') return false
  return process.env.QA_BROWSER_SKIP_CONFIRM === 'true'
}

async function promptSelection(count) {
  if (process.env.GH_ISSUE_SELECTION_OVERRIDE !== undefined) {
    return process.env.GH_ISSUE_SELECTION_OVERRIDE
  }
  const rl = createInterface({ input, output })
  try {
    return await rl.question(`Enter numbers to file (e.g. 1,3,5 / all / none) [1..${count}]: `)
  } finally {
    rl.close()
  }
}

export async function runGithubIssuesStage({ runId, runDir, selectionInput, dryRun = false, repo, runReportRelPath }) {
  const reportRelPath = runReportRelPath ?? `output/qa-browser-test/${runId}/final_report.md`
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
    if (shouldSkipAutoMode()) {
      await writeFile(outPath, JSON.stringify({ filed: [], failed: [], skipped: SKIP_REASONS.AUTO_MODE }, null, 2) + '\n', 'utf8')
      return
    }
    // Print numbered list.
    console.log('\n=== Improvement suggestions ===')
    for (const s of suggestions) {
      console.log(`  ${s.number}. [${s.meta.severity}] ${s.title}`)
    }
    console.log('')
    resolvedSelection = await promptSelection(suggestions.length)
  }

  const result = await fileIssuesForSuggestions(suggestions, {
    runId,
    runReportRelPath: reportRelPath,
  }, { selectionInput: resolvedSelection, dryRun, repo })

  const issueResult = (result.filed.length === 0 && result.failed.length === 0)
    ? { ...result, skipped: SKIP_REASONS.USER_DECLINED }
    : result

  await writeFile(outPath, JSON.stringify(issueResult, null, 2) + '\n', 'utf8')
}
