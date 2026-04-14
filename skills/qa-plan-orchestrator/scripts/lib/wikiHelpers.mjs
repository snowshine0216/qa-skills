/**
 * Pure helper functions for wiki knowledge integration in qa-plan-orchestrator.
 * Kept separate to allow unit testing without pulling in the full runPhase.mjs
 * dependency chain (which includes knowledgePackRetrieval → @tobilu/qmd).
 */

/**
 * Build query texts for wiki retrieval from task context.
 * @param {object} task
 * @param {string} featureId
 * @returns {string[]}
 */
export function buildWikiQueryTexts(task, featureId) {
  return [
    featureId,
    task.feature_family,
    ...(Array.isArray(task.deep_research_topics) ? task.deep_research_topics : []),
  ].filter(Boolean)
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
