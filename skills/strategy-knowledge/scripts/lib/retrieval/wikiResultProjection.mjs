function explanationFields(row) {
  if (!row.acceptanceGate) return {}
  return {
    weightedScore: row.weightedScore,
    distinctMatchedTerms: row.distinctMatchedTerms,
    coverageRatio: row.coverageRatio,
    documentFrequency: row.documentFrequency,
    scoreContributions: row.scoreContributions,
    exactKeyBonus: row.exactKeyBonus,
    exactPhraseBonus: row.exactPhraseBonus,
    exactPhrase: row.exactPhrase,
    acceptanceGate: row.acceptanceGate,
    rejectionReason: row.rejectionReason,
    querySources: row.querySources,
  }
}

export function projectRetainedWikiRow(row, body) {
  const { entry } = row
  return {
    slug: entry.slug,
    title: entry.title,
    type: entry.type,
    tags: Array.isArray(entry.tags) ? entry.tags : [],
    body,
    status: entry.status,
    score: row.score,
    matchedTerms: row.matchedTerms,
    scoreAdjustments: row.scoreAdjustments || [],
    ...explanationFields(row),
  }
}

export function projectRejectedWikiRow(row) {
  return {
    slug: row.entry.slug,
    title: row.entry.title,
    score: row.score,
    matchedTerms: row.matchedTerms,
    scoreAdjustments: row.scoreAdjustments || [],
    ...explanationFields(row),
    reason: row.rejectionReason || (row.score <= 0 ? 'no_substantive_overlap' : 'below_min_score'),
  }
}
