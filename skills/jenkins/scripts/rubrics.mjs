export const DEFAULT_RUBRICS = {
  imageComparison: {
    maxDiffPixels: 100,
    maxDriftPercent: 1.0,
    pixelCountPatterns: [
      /(\d+)\s+pixels?\s+differ/i,
      /diff[:\s]+(\d+)\s+px/i,
      /mismatch[:\s]+(\d+)/i,
    ],
    falseAlarmKeywords: ['anti-aliasing', 'sub-pixel', 'rendering difference'],
  },
}

// Pure: extract pixel count from a single console log line
// Returns the first numeric match, or null if none found
export function extractPixelCount(line, patterns) {
  for (const pattern of patterns) {
    const match = line.match(pattern)
    if (match) return parseInt(match[1], 10)
  }
  return null
}

// Pure: evaluate one image comparison failure against rubrics
// Returns: { verdict: 'false_alarm'|'real_failure'|'unknown', reason: string }
export function evaluateImageComparison(failure, rubrics) {
  const { maxDiffPixels, pixelCountPatterns, falseAlarmKeywords } = rubrics.imageComparison

  // Check pixel count first (most reliable signal)
  if (failure.pixelCount != null) {
    if (failure.pixelCount < maxDiffPixels) {
      return {
        verdict: 'false_alarm',
        reason: `${failure.pixelCount} pixels differ (< ${maxDiffPixels} threshold)`,
      }
    }
    return {
      verdict: 'real_failure',
      reason: `${failure.pixelCount} pixels differ (>= ${maxDiffPixels} threshold)`,
    }
  }

  // Check console lines for keyword matches
  const allText = failure.consoleLines.join('\n').toLowerCase()
  for (const keyword of falseAlarmKeywords) {
    if (allText.includes(keyword.toLowerCase())) {
      return {
        verdict: 'false_alarm',
        reason: `Matched false-alarm keyword: "${keyword}"`,
      }
    }
  }

  // Try to extract pixel count from console lines
  for (const line of failure.consoleLines) {
    const count = extractPixelCount(line, pixelCountPatterns)
    if (count != null) {
      if (count < maxDiffPixels) {
        return {
          verdict: 'false_alarm',
          reason: `${count} pixels differ (< ${maxDiffPixels} threshold)`,
        }
      }
      return {
        verdict: 'real_failure',
        reason: `${count} pixels differ (>= ${maxDiffPixels} threshold)`,
      }
    }
  }

  return { verdict: 'unknown', reason: 'Could not determine pixel count from console output' }
}

// Pure: merge rubrics (shallow per-key spread — callers must spread inner objects to preserve nested fields)
export function mergeRubrics(base, overrides) {
  return { ...base, ...overrides }
}
