import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { projectPlaywrightResults } from './playwrightReport.mjs'

export const VIEWPORTS = Object.freeze({
  'recovery-desktop': { width: 1440, height: 1000 },
  'recovery-mobile': { width: 390, height: 844 },
})
const JOURNEYS = Object.freeze({
  'S6-FINDINGS-ACTIONS-LIVE': {
    synthetic: false,
    requiredMode: ['live', 'candidate-isolated'],
  },
  'S6-SYNTHETIC-LIFECYCLE': {
    synthetic: true,
    requiredMode: ['candidate-isolated'],
  },
})
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
const CONFIG = resolve(ROOT, 'skills/customer-defect-trends/scripts/test/browser/recovery/playwright.config.mjs')
export const STAGE6_SPEC = resolve(ROOT, 'skills/customer-defect-trends/scripts/test/browser/recovery/findings-actions-capture.spec.mjs')
const PNG_KINDS = Object.freeze({
  'recovery-desktop': 'png-desktop',
  'recovery-mobile': 'png-mobile',
})
const attach = (result, name) => result?.attachments?.find((row) => row.name === name)?.path
const jsonAttach = (result, name, readFile) => {
  const path = attach(result, name)
  return path ? JSON.parse(readFile(path).toString('utf8')) : null
}

export function stage6JourneyIds(mode) {
  const titles = Object.entries(JOURNEYS)
    .filter(([, value]) => value.requiredMode.includes(mode))
    .map(([id]) => id)
  return Object.keys(VIEWPORTS).flatMap((project) => titles.map((id) => `${id}@${project}`))
}

export function readStage6CaptureEvidence({ title, projectName, testResult, readFile }) {
  const tracePath = attach(testResult, 'trace')
  const screenshots = tracePath && readdirSync(dirname(tracePath)).filter((name) => name.endsWith('.png'))
  const htmlPath = attach(testResult, 'reviewed-html')
  const apiPaths = ['journey-evidence', 'served-identity', 'findings-api', 'served-assets']
    .map((name) => attach(testResult, name)).filter(Boolean)
  if (testResult?.status !== 'passed' || !tracePath || !screenshots?.length || !htmlPath) {
    throw new Error(`Incomplete Playwright result: ${title}@${projectName}`)
  }
  return {
    status: 'passed',
    tracePath,
    observations: [{ journeyId: `${title}@${projectName}` }],
    artifacts: [
      ...screenshots.map((name) => ({ kind: PNG_KINDS[projectName], path: resolve(dirname(tracePath), name) })),
      { kind: 'html', path: htmlPath },
      ...apiPaths.map((path) => ({ kind: 'api-json', path })),
    ],
    identity: jsonAttach(testResult, 'served-identity', readFile),
    journeyEvidence: jsonAttach(testResult, 'journey-evidence', readFile),
  }
}

export function runStage6Playwright({
  outputRoot,
  url,
  mode,
  identityPath,
  execFile = execFileSync,
  env,
}) {
  const browserRoot = resolve(outputRoot, 'playwright')
  const expectedIds = stage6JourneyIds(mode)
  const args = ['playwright', 'test', STAGE6_SPEC, '--config', CONFIG]
  if (mode === 'live') args.push('--grep', '^S6-FINDINGS-ACTIONS-LIVE$')
  mkdirSync(browserRoot, { recursive: true })
  execFile('npx', args, {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...env,
      CDT_RECOVERY_BROWSER_OUTPUT: browserRoot,
      CDT_RECOVERY_TARGET_URL: url,
      CDT_RECOVERY_CAPTURE_MODE: mode,
      ...(identityPath ? { CDT_RECOVERY_IDENTITY: identityPath } : {}),
    },
  })
  const reportPath = resolve(browserRoot, 'report.json')
  const report = JSON.parse(readFileSync(reportPath, 'utf8'))
  return projectPlaywrightResults({ report, expectedIds }).map(({ id, title, projectName, result }) => {
    const evidence = readStage6CaptureEvidence({
      title, projectName, testResult: result, readFile: readFileSync,
    })
    return {
      id,
      ...evidence,
      synthetic: JOURNEYS[title].synthetic,
      mode,
      navigatedUrl: url,
      viewport: VIEWPORTS[projectName],
      actions: [`run:${title}`, `project:${projectName}`],
      observations: evidence.observations,
      reportPath,
    }
  })
}

export const STAGE6_JOURNEYS = Object.freeze(stage6JourneyIds('candidate-isolated'))
