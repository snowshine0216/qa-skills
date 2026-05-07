function overlapScore(candidateSigs, existingSigs) {
  if (existingSigs.length === 0) return 0;
  const set = new Set(candidateSigs);
  const matched = existingSigs.filter((s) => set.has(s)).length;
  return matched / existingSigs.length;
}

export function findDuplicatePattern(candidateSignatures, existingPatterns, threshold) {
  let best = null;
  let bestScore = 0;

  for (const p of existingPatterns) {
    const score = overlapScore(candidateSignatures, p.error_signatures ?? []);
    if (score >= threshold && score > bestScore) {
      best = p;
      bestScore = score;
    }
  }

  return best;
}
