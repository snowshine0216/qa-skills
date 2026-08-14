const OUTPUT_DIR = 'output/playwright/customer-defect-triage'
const TEST_DIR = 'skills/customer-defect-triage/scripts/test/browser'
const TEST_FILE = `${TEST_DIR}/customer-defect-triage.spec.mjs`

const posix = (value) => String(value ?? '').replaceAll('\\', '/')
const endsWith = (value, suffix) => posix(value).endsWith(suffix)
const relativize = (value, relative) => (endsWith(value, relative) ? relative : value)

const rewriteSuite = (suite) => {
  if (!suite || typeof suite !== 'object') return suite
  return {
    ...suite,
    file: relativize(suite.file, TEST_FILE),
    specs: Array.isArray(suite.specs)
      ? suite.specs.map((spec) => ({ ...spec, file: relativize(spec.file, TEST_FILE) }))
      : suite.specs,
    suites: Array.isArray(suite.suites) ? suite.suites.map(rewriteSuite) : suite.suites,
  }
}

export const normalizePlaywrightReport = (value) => {
  if (!value || typeof value !== 'object') return value
  const selected = (value.config?.projects ?? []).filter((project) => project?.name === 'chromium')
  const projects = (selected.length ? selected : value.config?.projects ?? []).slice(0, 1).map((project) => ({
    ...project,
    id: 'chromium',
    name: 'chromium',
    outputDir: OUTPUT_DIR,
    testDir: TEST_DIR,
  }))
  return {
    ...value,
    config: { ...value.config, projects },
    suites: Array.isArray(value.suites) ? value.suites.map(rewriteSuite) : value.suites,
  }
}

export const normalizePlaywrightReportText = (text) => {
  try {
    return `${JSON.stringify(normalizePlaywrightReport(JSON.parse(text)), null, 2)}\n`
  } catch {
    return text
  }
}
