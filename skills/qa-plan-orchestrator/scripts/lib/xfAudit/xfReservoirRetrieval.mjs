import { isReservoirOptional } from './xfAuditEnv.mjs'
import { categorizeReservoirFailure } from './xfReservoirCategorize.mjs'

function buildFailureResult({ category, message, source, warnings, optional }) {
  if (optional) {
    return { articles: [], rejectedArticles: [], warnings, status: 'empty' }
  }
  return {
    articles: [],
    rejectedArticles: [],
    warnings,
    status: 'failed',
    failure: { category, message, source },
  }
}

function unavailableResult(result, optional) {
  const message = (result.warnings && result.warnings[0]) || 'knowledge dir unavailable'
  return buildFailureResult({
    category: 'MISSING',
    message,
    source: 'retrieval_returned_unavailable',
    warnings: result.warnings || [],
    optional,
  })
}

function retrievalErrorResult(err, optional) {
  const categorized = categorizeReservoirFailure(err)
  if (!optional) {
    process.stderr.write(`[phase4.5] reservoir retrieval failed (category=${categorized.category}): ${categorized.message}\n`)
    if (process.env.DEBUG && err && err.stack) {
      process.stderr.write(`[phase4.5] stack: ${err.stack}\n`)
    }
  }
  return buildFailureResult({
    category: categorized.category,
    message: categorized.message,
    source: 'retrieve_threw',
    warnings: [`retrieval threw (${categorized.category}): ${categorized.message}`],
    optional,
  })
}

export async function safeReservoirRetrieve(
  loadRelevantKnowledge,
  { featureKeywordBag, featureId, asOf, sourceSnapshotId, knowledgeSnapshotId, excludeFeatureKeys },
) {
  const optional = isReservoirOptional(process.env)
  try {
    const result = await loadRelevantKnowledge({
      queryTexts: [],
      type: 'cross_functional',
      keywords: new Set(featureKeywordBag),
      minOverlap: 2,
      includeUniversal: true,
      includeDeprecated: false,
      productionOnly: true,
      featureId,
      asOf,
      sourceSnapshotId,
      knowledgeSnapshotId,
      excludeFeatureKeys,
      limit: 100,
    })
    return result?.status === 'unavailable' ? unavailableResult(result, optional) : result
  } catch (err) {
    return retrievalErrorResult(err, optional)
  }
}
