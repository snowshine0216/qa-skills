// Pure module: build the §6.2 feature_context_bundle for the auditor prompt.
// Composes parseExplicitExclusions + buildFeatureKeywordBagReport. No fs, no env, no time.

import { buildFeatureKeywordBagReport } from './featureKeywordBag.mjs'

/**
 * AC-INPUTS-3: Extract the body of the ## Explicit Exclusions section
 * (or fall back to ## Out of Scope / Assumptions). Returns null when absent.
 *
 * Pure: only string slicing. Never throws.
 *
 * @param {string} draftMarkdown
 * @returns {string | null}
 */
export function parseExplicitExclusions(draftMarkdown) {
  if (typeof draftMarkdown !== 'string' || draftMarkdown.length === 0) return null
  const candidates = ['Explicit Exclusions', 'Out of Scope / Assumptions']
  for (const heading of candidates) {
    const body = extractSectionBody(draftMarkdown, heading)
    if (body !== null) return body
  }
  return null
}

function extractSectionBody(md, headingText) {
  // Match `## <heading>` followed by optional trailing whitespace and a newline.
  const escaped = headingText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`^##\\s+${escaped}\\s*$`, 'm')
  const match = re.exec(md)
  if (!match) return null
  const start = match.index + match[0].length
  const rest = md.slice(start)
  // Capture everything up to the next ## heading (level-2) or end-of-file.
  const next = rest.search(/\n##\s/)
  const body = next === -1 ? rest : rest.slice(0, next)
  // Trim leading newlines but preserve trailing content shape.
  return body.replace(/^\n+/, '')
}

/**
 * AC-INPUTS-6: Compose the §6.2 feature_context_bundle.
 * Pure: composes buildFeatureKeywordBag + parseExplicitExclusions. No fs.
 *
 * @param {{
 *   issueKey: string,
 *   jiraSummary?: string,
 *   jiraDescription?: string,
 *   jiraLabels?: string[],
 *   jiraComponents?: string[],
 *   draftMarkdown: string,
 *   coverageLedgerText?: string | null,
 *   priorXfAuditJson?: string | null,
 *   phase1Keywords?: string | string[] | Set<string> | null,
 * }} ctx
 * @returns {object}
 */
export function buildXfAuditorInputs(ctx) {
  const report = buildFeatureKeywordBagReport({
    jiraLabels: ctx.jiraLabels || [],
    jiraComponents: ctx.jiraComponents || [],
    phase1Keywords: ctx.phase1Keywords ?? null,
    featureSummary: ctx.jiraSummary || '',
    featureDescription: ctx.jiraDescription || '',
    draftMarkdown: ctx.draftMarkdown || '',
    coverageLedgerText: ctx.coverageLedgerText ?? null,
  })
  return {
    issue_key: ctx.issueKey,
    jira_summary: ctx.jiraSummary || '',
    jira_description: ctx.jiraDescription || '',
    jira_labels: [...(ctx.jiraLabels || [])],
    jira_components: [...(ctx.jiraComponents || [])],
    out_of_scope_section: parseExplicitExclusions(ctx.draftMarkdown),
    coverage_ledger_text: ctx.coverageLedgerText ?? null,
    feature_keyword_bag: report.keywords,
    feature_keyword_bag_report: report,
  }
}
