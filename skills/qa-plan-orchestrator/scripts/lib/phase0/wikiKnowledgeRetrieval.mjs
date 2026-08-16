// Batch-8 extraction from runPhase.mjs (phase0 service, split further out of
// phase0/runPhase0.mjs): non-fatal wiki query-text enrichment (jira summary,
// confluence page title) + wiki knowledge retrieval/write. Moved, then
// split, purely to keep phase0/runPhase0.mjs under the 200-line module
// limit — no behavior change, no reordering.
//
// S4: the swallowing sites here are converted, not removed. Every path still
// degrades exactly as it did — nothing throws that did not throw before,
// nothing is set that was not set before — but each one now leaves a `step`
// record saying which path it took. Both enrichments have since moved to their
// own modules — confluenceTitleEnrichment.mjs and jiraSummaryEnrichment.mjs —
// because each needs six or seven outcomes rather than one early return, and
// keeping the pair symmetrical is what makes either one trustworthy to read.
//
// `credentials` is threaded through rather than resolved in the enrichers so
// this whole path stays testable without a `.env` on the box.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildWikiQuerySources, buildWikiQueryTexts, formatWikiKnowledgeArtifact } from '../knowledge/wikiHelpers.mjs'
import { recordStep, recordFailedStep } from '../trace/stepTrace.mjs'
import { enrichConfluencePageTitle } from './confluenceTitleEnrichment.mjs'
import { enrichFeatureSummaryFromJira } from './jiraSummaryEnrichment.mjs'
import { readBacktestLeakKeys } from '../evidence/backtestLeakKeysIO.mjs'
import { filterBacktestLeakedArticles } from '../evidence/backtestArticleFilter.mjs'

export const WIKI_RETRIEVAL_STEP = 'wiki_knowledge_retrieval'

const step = (runDir, name, status, reason) => recordStep(runDir, { phaseId: 'phase0', name, status, reason })

// Drops wiki articles that name the feature under test or a cutoff-excluded
// key, and says which. Returns its input untouched on a normal run.
async function withoutBacktestLeaks({ retrieved, featureId, runDir, task }) {
  const leakKeys = await readBacktestLeakKeys({ featureId, runDir, task })
  if (leakKeys.size === 0) return retrieved
  const { articles, dropped } = filterBacktestLeakedArticles(retrieved.articles || [], leakKeys)
  for (const entry of dropped) {
    console.log(`[wiki] BACKTEST: article withheld — ${entry.slug} names ${entry.matchedKeys.join(', ')}`)
  }
  return { ...retrieved, articles }
}

// Non-fatal query-text enrichment (jira summary, confluence page title) +
// wiki knowledge retrieval/write. Split out of runPhase0 (batch-8) purely to
// bring it under the 50-line function limit.
export async function retrieveWikiKnowledge({ featureId, runDir, task, run, credentials = {}, frozenProvider = null, liveDependencies = {} }) {
  if (frozenProvider) {
    await frozenProvider({ featureId, runDir, task, run })
    return
  }
  task.wiki_knowledge_artifact_written = false
  try {
    const { enrichJira, enrichConfluence, loadRelevantKnowledge } =
      await resolveWikiDependencies(liveDependencies)
    await enrichJira(task, featureId, runDir, { credentials: credentials.jira })
    await enrichConfluence(task, runDir, { credentials: credentials.confluence })
    const wikiQueryTexts = buildWikiQueryTexts(task, featureId)
    const wikiQuerySources = buildWikiQuerySources(task, featureId)
    run.wiki_query_texts = wikiQueryTexts
    run.wiki_query_sources = wikiQuerySources
    const retrieved = await loadRelevantKnowledge({
      queryTexts: wikiQueryTexts,
      querySources: wikiQuerySources,
      limit: 5,
      excludeType: 'cross_functional',
      featureId,
      productionOnly: true,
      asOf: task.knowledge_as_of,
      sourceSnapshotId: task.source_snapshot_id,
      knowledgeSnapshotId: task.knowledge_snapshot_id,
      excludeFeatureKeys: task.excluded_knowledge_keys,
    })
    // Backtest lane. This site excludes cross_functional already, but it can
    // still return a domain/operational article compiled from THIS feature's
    // own earlier run — self-citation, and on a replay it is knowledge from
    // after the date being replayed. Inert on a normal run.
    const wikiKnowledge = await withoutBacktestLeaks({ retrieved, featureId, runDir, task })
    recordRejectedArticles(run, wikiKnowledge.rejectedArticles)
    run.wiki_retrieval_decisions = [
      ...(wikiKnowledge.articles || []).map((article) => decisionProjection(article, 'selected')),
      ...(wikiKnowledge.rejectedArticles || []).map((article) => decisionProjection(article, 'rejected')),
    ]
    if (wikiKnowledge.articles.length > 0) {
      await writeWikiKnowledgeArtifact({ featureId, runDir, task, run, wikiKnowledge })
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

async function resolveWikiDependencies(liveDependencies) {
  const { loadRelevantKnowledge: defaultLoader } =
    await import('../../../../../lib/wiki-retrieval.mjs')
  return {
    enrichJira: liveDependencies.enrichJira || enrichFeatureSummaryFromJira,
    enrichConfluence: liveDependencies.enrichConfluence || enrichConfluencePageTitle,
    loadRelevantKnowledge: liveDependencies.loadRelevantKnowledge || defaultLoader,
  }
}

function recordRejectedArticles(run, rejectedArticles = []) {
  run.wiki_knowledge_rejections = rejectedArticles
    .filter((article) => article.slug)
    .map((article) => ({
      slug: article.slug,
      score: Number.isFinite(article.score) ? article.score : null,
      matchedTerms: Array.isArray(article.matchedTerms) ? [...article.matchedTerms] : [],
      reason: article.reason || 'unspecified',
      ...decisionFields(article),
    }))
}

function decisionFields(article) {
  const fields = Object.fromEntries([
    'weightedScore', 'distinctMatchedTerms', 'coverageRatio', 'documentFrequency',
    'scoreContributions', 'exactKeyBonus', 'exactPhraseBonus', 'exactPhrase',
    'acceptanceGate', 'rejectionReason',
  ].filter((key) => article[key] !== undefined).map((key) => [key, structuredClone(article[key])]))
  return Array.isArray(article.scoreAdjustments) && article.scoreAdjustments.length > 0
    ? { ...fields, scoreAdjustments: article.scoreAdjustments.map((row) => ({ ...row })) }
    : fields
}

function decisionProjection(article, disposition) {
  return {
    slug: article.slug,
    title: article.title || article.slug,
    disposition,
    score: Number.isFinite(article.score) ? article.score : null,
    matchedTerms: Array.isArray(article.matchedTerms) ? [...article.matchedTerms] : [],
    reason: article.reason || article.rejectionReason || null,
    ...decisionFields(article),
  }
}

function retrievalMatch(article) {
  const match = {
    slug: article.slug,
    score: Number.isFinite(article.score) ? article.score : null,
    matchedTerms: Array.isArray(article.matchedTerms) ? [...article.matchedTerms] : [],
    ...decisionFields(article),
  }
  return Array.isArray(article.scoreAdjustments) && article.scoreAdjustments.length > 0
    ? { ...match, scoreAdjustments: article.scoreAdjustments.map((entry) => ({ ...entry })) }
    : match
}

// Split out purely to keep retrieveWikiKnowledge under the 50-line limit.
async function writeWikiKnowledgeArtifact({ featureId, runDir, task, run, wikiKnowledge }) {
  const contextDir = join(runDir, 'context')
  await mkdir(contextDir, { recursive: true })
  await writeFile(
    join(contextDir, `wiki_knowledge_${featureId}.md`),
    formatWikiKnowledgeArtifact(featureId, wikiKnowledge),
    'utf8',
  )
  task.wiki_knowledge_artifact_written = true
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
    .map(retrievalMatch)
  console.log(`[wiki] Loaded ${wikiKnowledge.articles.length} articles for ${featureId}`)
  await step(runDir, WIKI_RETRIEVAL_STEP, 'ok', `applied: ${wikiKnowledge.articles.length} articles applied for ${featureId}`)
}
