// Provisional patterns — must be validated against real Jenkins console output
const PATTERNS = [
  /FAIL(?:ED)?:\s*(.+)/i,
  /Screenshot comparison failed.*?(\S+\.png)/i,
  /AssertionError.*?(\S+)/i,
]

// Pure: extract failed test info from console text
export function extractFailures(consoleText) {
  if (!consoleText) return []
  const lines = consoleText.split('\n')
  const failures = []
  for (const line of lines) {
    for (const pattern of PATTERNS) {
      const match = line.match(pattern)
      if (match) {
        failures.push({
          testName: match[1]?.trim() ?? 'unknown',
          rawLine: line.trim(),
          screenshotPath: line.match(/(\S+\.png)/i)?.[1] ?? null,
        })
        break
      }
    }
  }
  return failures
}

// Pure: match artifact filenames to test failures by naming convention
export function matchArtifactsToTests(artifacts, failures) {
  const matched = []
  const unmatched = [...failures]
  for (const artifact of artifacts) {
    const name = artifact.fileName ?? artifact
    // Convention: TestClass_testMethod_baseline.png or TestClass_testMethod_actual.png
    const parts = name.replace(/_(baseline|actual)\.png$/i, '').split('_')
    const testClass = parts[0] ?? ''
    const testMethod = parts.slice(1).join('_')
    const idx = unmatched.findIndex(f =>
      (testClass && f.testName.includes(testClass)) ||
      (testMethod && f.testName.includes(testMethod))
    )
    if (idx >= 0) {
      matched.push({ ...unmatched[idx], artifactFile: name })
      unmatched.splice(idx, 1)
    }
  }
  return { matched, unmatched }
}
