/**
 * Build the deterministic metadata header markdown that is prepended to qa_plan_final.md.
 *
 * Pure function. No I/O. Empty/null fields are omitted entirely (rather than rendered as
 * "N/A") so the header is always a valid markdown table without filler rows.
 *
 * @param {{
 *   featureId: string,
 *   task: object,
 *   run: object,
 *   jiraBaseUrl?: string,
 *   jiraIssueArtifactBody?: string,
 * }} inputs
 * @returns {string} Header markdown block, ending with a trailing blank line.
 */
export function buildFinalPlanHeader({ featureId, task, run, jiraBaseUrl, jiraIssueArtifactBody }) {
  const rows = []
  rows.push(['Feature ID', featureId])

  if (jiraBaseUrl) {
    const base = jiraBaseUrl.replace(/\/$/, '')
    rows.push(['Jira', `${base}/browse/${featureId}`])
  }

  const targetRelease = extractField(jiraIssueArtifactBody, 'Fix Versions')
  if (targetRelease) rows.push(['Target Release', targetRelease])

  if (task?.feature_summary) {
    rows.push(['Feature Summary', escapePipes(task.feature_summary)])
  }

  if (task?.seed_confluence_url) {
    const linkText = task.confluence_page_title || task.seed_confluence_url
    rows.push(['Design Document', `[${escapePipes(linkText)}](${task.seed_confluence_url})`])
  }

  const figmaPending = Array.isArray(task?.provisional)
    && task.provisional.some((m) => m && m.kind === 'figma-pending')

  if (task?.seed_figma_url && !figmaPending) {
    rows.push(['UX / Figma', task.seed_figma_url])
  }

  rows.push(['Plan Generated', run?.finalized_at || '(unknown)'])

  if (task?.latest_draft_path) {
    const rel = task.latest_draft_path.split('/').slice(-2).join('/')
    rows.push(['Source Draft', rel])
  }

  const banner = figmaPending
    ? ['> **PROVISIONAL — UX evidence pending.** Figma access failed at preflight; resolve with `--refine` once evidence arrives.', '']
    : []

  const lines = [
    `# Feature QA Plan — ${featureId}`,
    '',
    ...banner,
    '| Field | Value |',
    '| --- | --- |',
    ...rows.map(([k, v]) => `| ${k} | ${v} |`),
    '',
  ]
  return lines.join('\n')
}

function escapePipes(value) {
  return String(value).replace(/\|/g, '\\|')
}

/**
 * Extract a value from a markdown table body of the form:
 *   | Field Name | Value |
 */
function extractField(markdown, fieldName) {
  if (!markdown || typeof markdown !== 'string') return null
  const escaped = fieldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`^\\|\\s*${escaped}\\s*\\|\\s*(.+?)\\s*\\|\\s*$`, 'mi')
  const match = markdown.match(re)
  return match ? match[1].trim() : null
}
