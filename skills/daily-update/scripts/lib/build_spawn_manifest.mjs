import { readFileSync, writeFileSync, existsSync, realpathSync } from 'fs'
import { join, resolve } from 'path'
import { fileURLToPath } from 'url'
import { buildDispatchRequest } from '../../../../lib/dispatchEnvelope.mjs'

export function buildTaskPrompt(context, materialsText) {
  const materialsSection = materialsText?.trim()
    ? materialsText.trim()
    : 'None provided'

  return `You are a daily-update-writer agent. Generate a stats-driven daily activity update for ${context.run_date}.

## Source Data

${JSON.stringify(context, null, 2)}

## User-Provided Materials

${materialsSection}

## Instructions

Generate a daily activity update in Markdown. Follow these rules:

1. **Lead with stats** — start with a Key Metrics table (issues touched, PRs, commits, pages edited)
2. **Organize by impact** — group work into categories: Defect Resolution, Feature Development, Code Reviews, Documentation, Process Improvement
3. **Mention impact** where applicable — cost savings, efficiency gains, time saved, risk reduction, quality improvements. If you can quantify it, do so.
4. **Include links** to Jira issues and GitHub PRs where URLs are available
5. **GitHub PRs** — for each PR use the body_preview field (PR description) to write a 1-2 sentence meaningful summary of *what* changed and *why*, not just the PR title. If body_preview is empty, expand from the title.
6. **User materials** — if user-provided materials are included, weave relevant context into the narrative. If materials contain significant QA testing progress (sessions completed, test cases passed/failed, bugs found, coverage %), treat it as a Highlight — not just a Note. Quantify: how many tests passed, how many bugs were found, what coverage was reached.
7. **Tone** — professional, concise, achievement-oriented. Past tense for completed work, present tense for in-progress items
8. **In Progress** — list any items that are still in progress or carry forward

## Required Output Format

Write a Markdown document with these sections:
- **Daily Activity Summary** (date + one-line headline)
- **Key Metrics** (table: Jira Issues, GitHub Commits, PRs, Confluence Pages)
- **Highlights** (2-3 most impactful items with impact framing)
- **Detailed Activity** (grouped by category, with links)
- **In Progress / Carry Forward** (items not yet completed)
- **Notes** (from user materials, if any; omit section if no materials)

Write only the Markdown document. No preamble.`
}

export function buildManifest(context, materialsText, outputFile) {
  const task = buildTaskPrompt(context, materialsText)
  return {
    requests: [
      buildDispatchRequest({
        agentName: 'daily-update-writer',
        args: {
          task,
          label: `daily-update-${context.run_date}`,
          output_file: outputFile,
        },
      }),
    ],
  }
}

function readMaterialsText(runDir) {
  const materialsDir = join(runDir, 'context', 'user_materials')
  const indexFile = join(runDir, 'context', 'user_materials_index.txt')
  if (!existsSync(indexFile)) return null

  const index = readFileSync(indexFile, 'utf8').trim()
  if (!index) return null

  const lines = []
  lines.push('=== User Materials Index ===')
  lines.push(index)
  lines.push('')

  // Read text files inline (skip binary extensions)
  const BINARY_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.pdf', '.zip', '.tar', '.gz', '.svg', '.ico', '.woff', '.woff2'])
  const MAX_MATERIAL_CHARS_PER_FILE = 20000
  const MAX_MATERIAL_CHARS_TOTAL = 60000
  const entries = existsSync(materialsDir)
    ? index
        .split('\n')
        .map(l => l.match(/^- (.+?) \(\d+ bytes\)$/)?.[1])
        .filter(Boolean)
    : []

  let totalChars = 0
  for (const filename of entries) {
    if (totalChars >= MAX_MATERIAL_CHARS_TOTAL) break
    const ext = filename.slice(filename.lastIndexOf('.')).toLowerCase()
    if (BINARY_EXTS.has(ext)) continue
    const filepath = join(materialsDir, filename)
    if (!existsSync(filepath)) continue
    const remaining = MAX_MATERIAL_CHARS_TOTAL - totalChars
    const content = readFileSync(filepath, 'utf8').slice(0, Math.min(MAX_MATERIAL_CHARS_PER_FILE, remaining))
    totalChars += content.length
    lines.push(`=== ${filename} ===`)
    lines.push(content)
    lines.push('')
  }

  return lines.join('\n')
}

// CLI entry point
const currentPath = realpathSync(fileURLToPath(import.meta.url))
const executedPath = (() => {
  try { return process.argv[1] ? realpathSync(resolve(process.argv[1])) : '' }
  catch { return resolve(process.argv[1] || '') }
})()
if (currentPath === executedPath) {
  const [, , runDate, runDir] = process.argv
  if (!runDate || !runDir) {
    process.stderr.write('Usage: node build_spawn_manifest.mjs <YYYY-MM-DD> <run-dir>\n')
    process.exit(1)
  }

  const contextFile = join(runDir, 'context', 'context.json')
  const context = JSON.parse(readFileSync(contextFile, 'utf8'))
  const materialsText = readMaterialsText(runDir)
  const outputFile = join(runDir, 'daily-update.md')
  const manifestPath = join(runDir, 'spawn_manifest.json')

  const manifest = buildManifest(context, materialsText, outputFile)
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  process.stdout.write(`SPAWN_MANIFEST: ${manifestPath}\n`)
}
