export function emptyConfidence() {
  return {
    provisionalScore: null,
    calibratedProbability: null,
    calibrationGroup: null,
    sampleCount: null,
    auditTargetStatus: 'uncalibrated',
  }
}

export function withProvisionalScore(confidence, provisionalScore) {
  const base = confidence ?? emptyConfidence()
  if (provisionalScore == null) return { ...base }
  return { ...base, provisionalScore }
}
