export const EXPECTED_STAGE0_JOURNEY_IDS = Object.freeze([
  'S0-PERSISTED-SOURCE',
  'S0-REFERENCE-PARITY',
])

export const EXPECTED_STAGE7_JOURNEY_IDS = Object.freeze([
  'J-END-01', 'J-END-02', 'J-END-03', 'J-END-04',
  'J-END-05', 'J-END-06', 'J-END-07', 'J-END-08',
])

const issue = (code, expected, actual) => ({ code, expected, actual })

const broadVitestExclusion = text => /browser\/recovery\/(?:\*\*|\*)['"]/.test(text)

export const validateDiscovery = ({
  playwrightConfigText, vitestConfigText, specSources, listExitCode, listOutput,
  expectedJourneyIds = EXPECTED_STAGE0_JOURNEY_IDS,
}) => {
  const registered = /testDir\s*:\s*here/.test(playwrightConfigText) && /\*\.spec\.mjs/.test(playwrightConfigText)
  const source = (specSources ?? []).map(row => row.text).join('\n')
  const missingSourceIds = expectedJourneyIds.filter(id => !source.includes(id))
  const listedIds = expectedJourneyIds.filter(id => listOutput?.includes(id))
  const exactVitestExclusion = vitestConfigText.includes('**/scripts/test/browser/recovery/*.spec.mjs')
  const issues = [
    ...(registered ? [] : [issue('RECOVERY_SPEC_NOT_REGISTERED', '*.spec.mjs', playwrightConfigText)]),
    ...missingSourceIds.map(id => issue('EXPECTED_JOURNEY_MISSING', id, null)),
    ...(listExitCode === 0 && listedIds.length === expectedJourneyIds.length && !/Total:\s*0 tests/.test(listOutput)
      ? [] : [issue('ZERO_BROWSER_TESTS_DISCOVERED', expectedJourneyIds, listOutput)]),
    ...(exactVitestExclusion && !broadVitestExclusion(vitestConfigText)
      ? [] : [issue('VITEST_DISCOVERY_EXCLUDED', 'only recovery/*.spec.mjs', vitestConfigText)]),
  ]
  return { valid: issues.length === 0, issues }
}
