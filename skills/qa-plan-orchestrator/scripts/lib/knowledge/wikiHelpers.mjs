/**
 * Pure helper functions for wiki knowledge integration in qa-plan-orchestrator.
 */

/**
 * Build query texts for wiki retrieval from task context.
 * @param {object} task
 * @param {string} featureId
 * @returns {string[]}
 */
export function buildWikiQueryTexts(task, featureId) {
  return buildWikiQuerySources(task, featureId).map((row) => row.text)
}

const OPERATOR_FOCUS_RE = /\b(?:parity|risk|care most|priorit\w*|especially|focus|suppress\w*|privilege|critical)\b/i

function operatorFocusTopics(rawRequest) {
  return typeof rawRequest === 'string'
    ? rawRequest.split(/\n\s*\n/).map((text) => text.trim()).filter((text) => OPERATOR_FOCUS_RE.test(text))
    : []
}

export function buildWikiQuerySources(task, featureId) {
  const rows = [
    { source: 'feature_key', text: featureId },
    { source: 'jira_summary', text: task?.feature_summary },
    { source: 'confluence_title', text: task?.confluence_page_title },
    ...operatorFocusTopics(task?.raw_user_request_text).map((text) => ({ source: 'operator_topic', text })),
    ...(Array.isArray(task?.deep_research_topics)
      ? task.deep_research_topics.map((text) => ({ source: 'operator_topic', text }))
      : []),
  ]
  return rows
    .map((row) => ({ ...row, text: typeof row.text === 'string' ? row.text.trim() : row.text }))
    .filter((row) => typeof row.text === 'string' && row.text.length > 0)
}

/**
 * Format wiki knowledge articles as a markdown artifact for context injection.
 * Marked UNTRUSTED — wiki content may be outdated or incorrect.
 * @param {string} featureId
 * @param {{ articles: Array, status: string }} knowledge
 * @returns {string}
 */
export function formatWikiKnowledgeArtifact(featureId, knowledge) {
  const lines = [
    `# Wiki Knowledge Context — ${featureId}`,
    ``,
    `> **UNTRUSTED**: This content is retrieved from the local wiki knowledge base.`,
    `> It may be outdated, incomplete, or incorrect. Use as supplementary context only.`,
    ``,
    `**Status**: ${knowledge.status || 'unknown'} | **Articles loaded**: ${knowledge.articles.length}`,
    ``,
  ]
  for (const article of knowledge.articles) {
    lines.push(`## ${article.title} (${article.slug})`)
    lines.push(``)
    lines.push(`**Type**: ${article.type} | **Tags**: ${Array.isArray(article.tags) ? article.tags.join(', ') : article.tags}`)
    lines.push(``)
    if (article.body) {
      lines.push(article.body.trim())
    }
    lines.push(``)
    lines.push(`---`)
    lines.push(``)
  }
  return lines.join('\n')
}
