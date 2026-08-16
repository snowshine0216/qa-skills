import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync, readdirSync } from 'node:fs'
import { isMainModule } from '../../../../lib/isMainModule.mjs'
import { buildDispatchRequest } from '../../../../lib/dispatchEnvelope.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))

/**
 * Recursively extract plain text from an Atlassian Document Format (ADF) node.
 * orderedList → numbered steps, bulletList → bullets, paragraph → plain text.
 */
export function extractTextFromADF(adfString) {
  if (!adfString) return ''
  let doc
  try {
    doc = JSON.parse(adfString)
  } catch {
    return ''
  }
  return extractNode(doc).trim()
}

function extractNode(node, listIndex = null) {
  if (!node || typeof node !== 'object') return ''

  switch (node.type) {
    case 'doc':
      return (node.content ?? []).map((n) => extractNode(n)).join('\n')

    case 'paragraph': {
      const text = (node.content ?? []).map((n) => extractNode(n)).join('')
      return text ? text + '\n' : ''
    }

    case 'text':
      return node.text ?? ''

    case 'orderedList': {
      const items = node.content ?? []
      return (
        items
          .map((item, i) => {
            const text = extractListItemText(item)
            return `${i + 1}. ${text}`
          })
          .join('\n') + '\n'
      )
    }

    case 'bulletList': {
      const items = node.content ?? []
      return (
        items
          .map((item) => {
            const text = extractListItemText(item)
            return `- ${text}`
          })
          .join('\n') + '\n'
      )
    }

    case 'listItem':
      return extractListItemText(node)

    case 'hardBreak':
      return '\n'

    default:
      return (node.content ?? []).map((n) => extractNode(n)).join('')
  }
}

/**
 * Extract text from a listItem, handling nested lists with indentation.
 */
function extractListItemText(listItem) {
  const parts = []
  for (const n of listItem.content ?? []) {
    if (n.type === 'orderedList' || n.type === 'bulletList') {
      const nested = extractNode(n).trimEnd()
      parts.push(nested.split('\n').map((l) => `  ${l}`).join('\n'))
    } else {
      const text = extractNode(n).trim()
      if (text) parts.push(text)
    }
  }
  return parts.join('\n')
}

function escapeXml(str) {
  return str.replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/**
 * Build the testing plan generation prompt.
 */
export function buildPrompt(issueSummary, fcRisk, prImpactContents) {
  const key = issueSummary.issue_key ?? issueSummary.key
  const { summary, status, priority, description } = issueSummary
  const { risk_level: riskLevel } = fcRisk
  const descriptionText = escapeXml(extractTextFromADF(description))

  const prSection =
    prImpactContents.length > 0
      ? `## PR Impact Analysis (consolidate — do not duplicate steps across PRs)\n\n<pr-impacts>\n${prImpactContents.map(escapeXml).join('\n---\n')}\n</pr-impacts>`
      : '## PR Impact Analysis\n\n_No PRs linked to this issue._'

  return `You are generating a QA testing plan for Jira issue ${key}: ${summary}
Priority: ${priority}  Risk Level: ${riskLevel}  Status: ${status}

## Issue Description (reproduction steps — copy these verbatim if present)

<issue-description>
${descriptionText || '_No description available._'}
</issue-description>

${prSection}

## Instructions

Write a testing plan with exactly these sections:

1. **Overview** — issue key, status, priority, risk level
2. **Reproduction Steps** — copy VERBATIM from issue description if numbered steps are present; do not paraphrase; omit section if no steps in description
3. **Functional Coverage (FC) Steps** — consolidated from PR analysis; if no PRs, derive from issue description; each step is atomic and verifiable; action + expected outcome on one line
4. **Exploratory Testing** — only include for risk level medium/high/critical; list specific areas to probe
5. **Notes** — optional, only if something is non-obvious

Rules:
- NEVER duplicate a test step across sections
- When multiple PRs cover the same functionality, merge their test areas into a single step
- Do NOT include raw PR impact file content (## Risk Level, ## Summary footers) in the plan
- Keep FC steps concise: action + expected outcome on one line
- Do not add commentary about how you generated the plan
`
}

/**
 * Build the spawn manifest. output_file must be in dispatch.args for spawn-stub.mjs compatibility.
 */
export function buildManifest(task, runDir, issueKey) {
  return {
    version: 1,
    source_kind: 'single-defects-analysis-plan',
    count: 1,
    requests: [
      buildDispatchRequest({
        agentName: 'testing-plan-generator',
        args: {
          label: issueKey,
          task,
          output_file: join(runDir, 'drafts', `${issueKey}_TESTING_PLAN_DRAFT.md`),
          mode: 'run',
          runtime: 'subagent',
        },
      }),
    ],
  }
}

async function main() {
  const [issueKey, runDir] = process.argv.slice(2)
  if (!issueKey || !runDir) {
    process.stderr.write('Usage: build_plan_spawn_manifest.mjs <issue_key> <run_dir>\n')
    process.exit(1)
  }

  const contextDir = join(runDir, 'context')
  const issueSummary = JSON.parse(await readFile(join(contextDir, 'issue_summary.json'), 'utf8'))
  const fcRisk = JSON.parse(await readFile(join(contextDir, 'fc_risk.json'), 'utf8'))

  const prImpactContents = []
  const prsDir = join(contextDir, 'prs')
  if (existsSync(prsDir)) {
    const files = readdirSync(prsDir)
      .filter((f) => f.endsWith('_impact.md'))
      .sort()
    for (const f of files) {
      prImpactContents.push(await readFile(join(prsDir, f), 'utf8'))
    }
  }

  const task = buildPrompt(issueSummary, fcRisk, prImpactContents)
  const manifest = buildManifest(task, runDir, issueKey)

  await mkdir(join(runDir, 'drafts'), { recursive: true })

  const manifestPath = join(contextDir, 'phase4_spawn_manifest.json')
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

  process.stdout.write(`SPAWN_MANIFEST: ${manifestPath}\n`)
}

if (isMainModule(import.meta.url)) {
  main().catch((err) => {
    process.stderr.write(`${err.message}\n`)
    process.exit(1)
  })
}
