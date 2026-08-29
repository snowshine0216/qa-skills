import { hasFigmaPendingMarker } from '../uxEvidence/captureArrivalRecognizer.mjs'

// Pure: the Design Document row, or the disclosure that there is none.
//
// DISCLOSED, not omitted. A plan with no Design Document row reads as "the header
// just does not list one"; a reader cannot tell that from "nobody gave this plan
// a design doc to work from". The row says which.
function designDocumentRow(task) {
  if (task?.seed_confluence_url) {
    const linkText = task.confluence_page_title || task.seed_confluence_url
    return [['Design Document', `[${escapePipes(linkText)}](${task.seed_confluence_url})`]]
  }
  if (task?.design_ingestion_skipped) {
    return [['Design Document', '— design ingestion skipped by operator decision']]
  }
  return []
}

function frozenEvidenceRow(task) {
  const evidence = task?.frozen_evidence
  if (!evidence?.manifest_path || !evidence?.manifest_digest || !evidence?.lane || !Number.isSafeInteger(evidence?.trial)) return []
  const value = `${escapePipes(evidence.lane)} trial ${evidence.trial}; manifest \`${escapePipes(evidence.manifest_path)}\`; sha256 ${escapePipes(evidence.manifest_digest)}`
  return [['Frozen Evidence', value]]
}

function operatorExtraKeysRow(task) {
  if (!Array.isArray(task?.operator_extra_keys)) return []
  const keys = task.operator_extra_keys.map((key) => String(key).trim().toUpperCase()).filter(Boolean)
  if (keys.length === 0) return []
  return [['Operator extra keys', escapePipes(keys.join(', '))]]
}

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

  rows.push(...designDocumentRow(task))
  rows.push(...frozenEvidenceRow(task))
  rows.push(...operatorExtraKeysRow(task))

  const figmaPending = hasFigmaPendingMarker(task)

  if (task?.seed_figma_url && !figmaPending) {
    rows.push(['UX / Figma', task.seed_figma_url])
  }

  rows.push(['Plan Generated', run?.plan_generated_at || '(unknown)'])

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

// Pure: re-renders the deterministic header of an already-committed plan after the
// figma-pending marker clears (late Figma capture arrival during --refine) — drops the
// PROVISIONAL banner and restores the UX / Figma row, both of which are pure functions of
// the marker in buildFinalPlanHeader above. The header table sits immediately adjacent to
// the plan body's OWN `| Field | Value |` feature-overview table (no blank separator), so a
// textual "up to the first ## section" delimiter would wrongly swallow that body table
// instead. Reconstructing the OLD header from `taskWithMarker` and matching it as an exact
// prefix of `plan` sidesteps that: only the marker-governed rows change, and everything
// after the header — including the adjacent body table — is preserved byte-for-byte.
// Returns { plan, replaced: false } unchanged when the reconstructed old header is not an
// exact prefix (e.g. an operator hand-edited the header) — never rewrites a header it
// cannot exactly locate.
export function reRenderClearedFigmaHeader({ plan, featureId, taskWithMarker, taskCleared, run, jiraBaseUrl, jiraIssueArtifactBody }) {
  const oldHeader = buildFinalPlanHeader({ featureId, task: taskWithMarker, run, jiraBaseUrl, jiraIssueArtifactBody })
  if (!plan.startsWith(oldHeader)) return { plan, replaced: false }
  const newHeader = buildFinalPlanHeader({ featureId, task: taskCleared, run, jiraBaseUrl, jiraIssueArtifactBody })
  return { plan: newHeader + plan.slice(oldHeader.length), replaced: true }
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
