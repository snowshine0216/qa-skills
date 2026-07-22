// Batch-8 extraction from runPhase.mjs (phase0 service, split further out of
// phase0/runPhase0.mjs): non-fatal wiki query-text enrichment (jira summary,
// confluence page title) + wiki knowledge retrieval/write. Moved, then
// split, purely to keep phase0/runPhase0.mjs under the 200-line module
// limit — no behavior change, no reordering.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildWikiQueryTexts, formatWikiKnowledgeArtifact } from '../knowledge/wikiHelpers.mjs'

// Non-fatal query-text enrichment (jira summary, confluence page title) +
// wiki knowledge retrieval/write. Split out of runPhase0 (batch-8) purely to
// bring it under the 50-line function limit.
export async function retrieveWikiKnowledge({ featureId, runDir, task, run }) {
  try {
    await enrichFeatureSummaryFromJira(task, featureId)
    await enrichConfluencePageTitle(task)
    const { loadRelevantKnowledge } = await import('../../../../../lib/wiki-retrieval.mjs')
    const wikiQueryTexts = buildWikiQueryTexts(task, featureId)
    run.wiki_query_texts = wikiQueryTexts
    const wikiKnowledge = await loadRelevantKnowledge({
      queryTexts: wikiQueryTexts,
      limit: 5,
      excludeType: 'cross_functional',
    })
    if (wikiKnowledge.articles.length > 0) {
      const contextDir = join(runDir, 'context')
      await mkdir(contextDir, { recursive: true })
      await writeFile(
        join(contextDir, `wiki_knowledge_${featureId}.md`),
        formatWikiKnowledgeArtifact(featureId, wikiKnowledge),
        'utf8',
      )
      run.wiki_knowledge_loaded_at = new Date().toISOString()
      run.wiki_knowledge_article_count = wikiKnowledge.articles.length
      run.wiki_knowledge_slugs = wikiKnowledge.articles.map((a) => a.slug).filter(Boolean)
      console.log(`[wiki] Loaded ${wikiKnowledge.articles.length} articles for ${featureId}`)
    } else {
      console.log(`[wiki] No relevant knowledge found for ${featureId}`)
    }
  } catch (err) {
    console.log(`[wiki] Retrieval skipped: ${err.message}`)
  }
}

// Enrich query texts with a human-readable jira summary (non-fatal). Split
// out of runPhase0's wiki-retrieval block (batch-8) purely to bring the
// caller under the 50-line function limit.
async function enrichFeatureSummaryFromJira(task, featureId) {
  if (task.feature_summary) return
  try {
    const { fetchIssueSummary } = await import('../../../../../lib/jira/issueSummaryFetcher.mjs')
    const jiraEnv = {
      baseUrl: process.env.JIRA_BASE_URL,
      email: process.env.JIRA_EMAIL || process.env.JIRA_API_EMAIL,
      apiToken: process.env.JIRA_API_TOKEN,
    }
    const summary = await fetchIssueSummary(featureId, jiraEnv)
    if (summary) {
      task.feature_summary = summary
      console.log(`[wiki] Enriched query: jira summary loaded (${summary.length} chars)`)
    }
  } catch { /* non-fatal */ }
}

// Enrich query texts with the seeded confluence page's title (non-fatal).
// Split out of runPhase0's wiki-retrieval block (batch-8) purely to bring
// the caller under the 50-line function limit.
async function enrichConfluencePageTitle(task) {
  if (task.confluence_page_title || !task.seed_confluence_url) return
  try {
    const { fetchConfluencePageTitle } = await import('../artifact/confluenceTitleFetcher.mjs')
    const confEnv = {
      baseUrl: process.env.CONFLUENCE_BASE_URL,
      email: process.env.CONFLUENCE_EMAIL || process.env.CONFLUENCE_API_EMAIL,
      apiToken: process.env.CONFLUENCE_API_TOKEN,
    }
    const title = await fetchConfluencePageTitle(task.seed_confluence_url, confEnv)
    if (title) {
      task.confluence_page_title = title
      console.log(`[wiki] Enriched query: confluence title loaded ("${title}")`)
    }
  } catch { /* non-fatal */ }
}
