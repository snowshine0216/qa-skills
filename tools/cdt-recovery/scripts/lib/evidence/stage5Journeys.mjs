import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { projectPlaywrightResults } from './playwrightReport.mjs'

export const VIEWPORTS = {
  'recovery-desktop': { width: 1440, height: 1000 },
  'recovery-mobile': { width: 390, height: 844 },
}
const BASE_JOURNEYS = ['S5-METRIC-FULFILLMENT', 'S5-COMPARISON-POPULATIONS']
export const STAGE5_JOURNEYS = Object.keys(VIEWPORTS).flatMap((project) => BASE_JOURNEYS.map((id) => `${id}@${project}`))
const PNG_KINDS = { 'recovery-desktop': 'png-desktop', 'recovery-mobile': 'png-mobile' }
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
const CONFIG = resolve(ROOT, 'skills/customer-defect-trends/scripts/test/browser/recovery/playwright.config.mjs')
export const STAGE5_SPEC = resolve(ROOT, 'skills/customer-defect-trends/scripts/test/browser/recovery/metrics-capture.spec.mjs')
const attach = (result, name) => result?.attachments?.find((row) => row.name === name)?.path
const jsonAttach = (result, name, readFile) => {
  const path = attach(result, name)
  return path ? JSON.parse(readFile(path).toString('utf8')) : null
}

export function readStage5CaptureEvidence({ title, projectName, testResult, readFile }) {
  const tracePath = attach(testResult, 'trace')
  const screenshots = tracePath && readdirSync(dirname(tracePath)).filter((name) => name.endsWith('.png'))
  const kind = PNG_KINDS[projectName]
  if (testResult?.status !== 'passed' || !tracePath || !screenshots?.length || !kind) {
    throw new Error(`Incomplete Playwright result: ${title}`)
  }
  const htmlPath = attach(testResult, 'reviewed-html')
  const apiNames = ['journey-evidence', 'served-identity', 'metrics-api', 'comparison-api', 'served-assets']
  return {
    status: 'passed', tracePath, observations: [{ journeyId: `${title}@${projectName}` }],
    artifacts: [
      ...screenshots.map((name) => ({ kind, path: resolve(dirname(tracePath), name) })),
      ...(htmlPath ? [{ kind: 'html', path: htmlPath }] : []),
      ...apiNames.map((name) => attach(testResult, name)).filter(Boolean).map((path) => ({ kind: 'api-json', path })),
    ],
    identity: jsonAttach(testResult, 'served-identity', readFile),
    journeyEvidence: jsonAttach(testResult, 'journey-evidence', readFile),
    metricsApi: jsonAttach(testResult, 'metrics-api', readFile),
    comparisonApi: jsonAttach(testResult, 'comparison-api', readFile),
  }
}

export function runStage5Playwright({ outputRoot, url, mode, identityPath, execFile = execFileSync, env }) {
  const browserRoot = resolve(outputRoot, 'playwright')
  mkdirSync(browserRoot, { recursive: true })
  execFile('npx', ['playwright', 'test', STAGE5_SPEC, '--config', CONFIG], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...env, CDT_RECOVERY_BROWSER_OUTPUT: browserRoot, CDT_RECOVERY_TARGET_URL: url,
      CDT_RECOVERY_CAPTURE_MODE: mode,
      ...(identityPath ? { CDT_RECOVERY_IDENTITY: identityPath } : {}),
    },
  })
  const reportPath = resolve(browserRoot, 'report.json')
  return projectPlaywrightResults({
    report: JSON.parse(readFileSync(reportPath, 'utf8')), expectedIds: STAGE5_JOURNEYS,
  }).map(({ id, title, projectName, result }) => {
    const evidence = readStage5CaptureEvidence({ title, projectName, testResult: result, readFile: readFileSync })
    return {
      id, ...evidence, navigatedUrl: url, viewport: VIEWPORTS[projectName],
      actions: [`run:${title}`, `project:${projectName}`], observations: evidence.observations, reportPath,
    }
  })
}
