// Batch-8 extraction from runPhase.mjs (phase0 service, split further out of
// phase0/runPhase0.mjs): non-fatal wiki query-text enrichment (jira summary,
// confluence page title) + wiki knowledge retrieval/write. Moved, then
// split, purely to keep phase0/runPhase0.mjs under the 200-line module
// limit — no behavior change, no reordering.
//
// S4: the swallowing sites here are converted, not removed. Every path still
// degrades exactly as it did — nothing throws that did not throw before,
// nothing is set that was not set before — but each one now leaves a `step`
// record saying which path it took. The confluence-title path moved to
// confluenceTitleEnrichment.mjs, where it needs six outcomes rather than one
// early return.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildWikiQueryTexts, formatWikiKnowledgeArtifact } from '../knowledge/wikiHelpers.mjs'
import { recordStep, recordFailedStep } from '../trace/stepTrace.mjs'
import { enrichConfluencePageTitle } from './confluenceTitleEnrichment.mjs'

export const WIKI_RETRIEVAL_STEP = 'wiki_knowledge_retrieval'
export const JIRA_SUMMARY_STEP = 'jira_feature_summary'

const step = (runDir, name, status, reason) => recordStep(runDir, { phaseId: 'phase0', name, status, reason })

// Non-fatal query-text enrichment (jira summary, confluence page title) +
// wiki knowledge retrieval/write. Split out of runPhase0 (batch-8) purely to
// bring it under the 50-line function limit.
export async function retrieveWikiKnowledge({ featureId, runDir, task, run }) {
  try {
    await enrichFeatureSummaryFromJira(task, featureId, runDir)
    await enrichConfluencePageTitle(task, runDir)
    const { loadRelevantKnowledge } = await import('../../../../../lib/wiki-retrieval.mjs')
    const wikiQueryTexts = buildWikiQueryTexts(task, featureId)
    run.wiki_query_texts = wikiQueryTexts
    const wikiKnowledge = await loadRelevantKnowledge({
      queryTexts: wikiQueryTexts,
      limit: 5,
      excludeType: 'cross_functional',
    })
    if (wikiKnowledge.articles.length > 0) {
      await writeWikiKnowledgeArtifact({ featureId, runDir, run, wikiKnowledge })
    } else {
      console.log(`[wiki] No relevant knowledge found for ${featureId}`)
      // skipped, not failed: an empty catalog hit is a fact about the corpus,
      // and a `failed` row here would libel every net-new feature.
      await step(runDir, WIKI_RETRIEVAL_STEP, 'skipped', `no_matches: no relevant wiki knowledge found for ${featureId}`)
    }
  } catch (err) {
    console.log(`[wiki] Retrieval skipped: ${err.message}`)
    await recordFailedStep(runDir, { phaseId: 'phase0', name: WIKI_RETRIEVAL_STEP, error: err })
  }
}

// Split out purely to keep retrieveWikiKnowledge under the 50-line limit.
async function writeWikiKnowledgeArtifact({ featureId, runDir, run, wikiKnowledge }) {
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
  // S10 finding #6: the slug list alone makes a bad retrieval unfalsifiable
  // later — it cannot distinguish an article that dominated the ranking from
  // one that scraped in on a single incidental token, and phase 3 is gated on
  // dispositioning exactly these slugs. wikiRetrieval already computes both
  // numbers; this stops discarding them. `score: null` where the retriever
  // supplied none — never a guessed 0, which would read as "scored, badly".
  run.wiki_knowledge_matches = wikiKnowledge.articles
    .filter((a) => a.slug)
    .map((a) => ({
      slug: a.slug,
      score: Number.isFinite(a.score) ? a.score : null,
      matchedTerms: Array.isArray(a.matchedTerms) ? [...a.matchedTerms] : [],
    }))
  console.log(`[wiki] Loaded ${wikiKnowledge.articles.length} articles for ${featureId}`)
  await step(runDir, WIKI_RETRIEVAL_STEP, 'ok', `applied: ${wikiKnowledge.articles.length} articles applied for ${featureId}`)
}

// Enrich query texts with a human-readable jira summary (non-fatal). Split
// out of runPhase0's wiki-retrieval block (batch-8) purely to bring the
// caller under the 50-line function limit.
//
// S4: the empty catch erased a jira outage entirely, and the summary feeds
// buildWikiQueryTexts — so losing it silently degrades every downstream
// retrieval score with no way to tell that from a feature nobody described.
//
// Every reason here leads with a machine-readable outcome code, per S4's
// convention. It did not until the 2026-07-27 pilot: the no-summary branch
// reported bare prose, so it grouped under a `null` code in steps_by_path — and
// "BOTH phase-0 enrichments failed", which is what degraded that run's whole
// wiki query to the bare Jira key, could not be seen by grouping at all.
async function enrichFeatureSummaryFromJira(task, featureId, runDir) {
  if (task.feature_summary) {
    await step(runDir, JIRA_SUMMARY_STEP, 'skipped', 'already_present: task.feature_summary was already set; jira was not called')
    return
  }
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
      await step(runDir, JIRA_SUMMARY_STEP, 'ok', `loaded: jira summary loaded (${summary.length} chars)`)
    } else {
      await step(runDir, JIRA_SUMMARY_STEP, 'skipped', `no_summary: jira returned no summary for ${featureId}`)
    }
  } catch (error) {
    await recordFailedStep(runDir, { phaseId: 'phase0', name: JIRA_SUMMARY_STEP, error, context: 'fetch_threw' })
  }
}
