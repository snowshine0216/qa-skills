import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { projectPlaywrightResults } from './playwrightReport.mjs'
import {
  observedStage3Identity, validateAttachedPackets, validateStage3JourneyEvidence,
} from './stage3Evidence.mjs'

export const VIEWPORTS = {
  'recovery-desktop': { width: 1440, height: 1000 },
  'recovery-mobile': { width: 390, height: 844 },
}
const BASE_JOURNEYS = ['S3-INVESTIGATION-PARITY', 'S3-PILOT-LINKS']
export const STAGE3_JOURNEYS = Object.keys(VIEWPORTS).flatMap(project => BASE_JOURNEYS.map(id => `${id}@${project}`))
const PNG_KINDS = { 'recovery-desktop': 'png-desktop', 'recovery-mobile': 'png-mobile' }
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
const CONFIG = resolve(ROOT, 'skills/customer-defect-trends/scripts/test/browser/recovery/playwright.config.mjs')
export const STAGE3_SPEC = resolve(ROOT, 'skills/customer-defect-trends/scripts/test/browser/recovery/investigation-capture.spec.mjs')
const attach = (result, name) => result?.attachments?.find(row => row.name === name)?.path
const jsonAttach = (result, name, readFile) => {
  const path = attach(result, name)
  return path ? JSON.parse(readFile(path).toString('utf8')) : null
}

export { observedStage3Identity }

export function readStage3CaptureEvidence({ title, projectName, testResult, readFile }) {
  const tracePath = attach(testResult, 'trace')
  const screenshots = tracePath && readdirSync(dirname(tracePath)).filter(name => name.endsWith('.png'))
  const kind = PNG_KINDS[projectName]
  if (testResult?.status !== 'passed' || !tracePath || !screenshots?.length || !kind) {
    throw new Error(`Incomplete Playwright result: ${title}`)
  }
  const htmlPath = attach(testResult, 'reviewed-html')
  const journeyId = `${title}@${projectName}`
  const journeyEvidence = validateStage3JourneyEvidence({
    evidence: jsonAttach(testResult, 'journey-evidence', readFile),
    journeyId, viewport: VIEWPORTS[projectName],
  })
  validateAttachedPackets(jsonAttach(testResult, 'case-api', readFile), journeyEvidence.casePins)
  const apiNames = ['manager-api', 'queue-api', 'case-api', 'served-identity', 'served-assets',
    'packet-bodies', 'acquisition-ledgers', 'journey-evidence']
  return {
    status: 'passed', tracePath, observations: [journeyEvidence],
    artifacts: [
      ...screenshots.map(name => ({ kind, path: resolve(dirname(tracePath), name) })),
      ...(htmlPath ? [{ kind: 'html', path: htmlPath }] : []),
      ...apiNames.map(name => attach(testResult, name)).filter(Boolean).map(path => ({ kind: 'api-json', path })),
    ],
    identity: jsonAttach(testResult, 'served-identity', readFile),
    manager: jsonAttach(testResult, 'manager-api', readFile),
    queue: jsonAttach(testResult, 'queue-api', readFile),
    casePins: journeyEvidence.casePins, servedAssets: journeyEvidence.servedAssets,
    pilotAcquisition: journeyEvidence.pilotAcquisition, journeyEvidence,
  }
}

export function runStage3Playwright({ outputRoot, url, mode, identityPath, candidateRevision, execFile = execFileSync, env }) {
  const browserRoot = resolve(outputRoot, 'playwright')
  mkdirSync(browserRoot, { recursive: true })
  execFile('npx', ['playwright', 'test', STAGE3_SPEC, '--config', CONFIG], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...env, CDT_RECOVERY_BROWSER_OUTPUT: browserRoot, CDT_RECOVERY_TARGET_URL: url,
      CDT_RECOVERY_CAPTURE_MODE: mode,
      ...(identityPath ? { CDT_RECOVERY_IDENTITY: identityPath } : {}),
      ...(candidateRevision ? { CDT_RECOVERY_CANDIDATE_REVISION: candidateRevision } : {}),
    },
  })
  const reportPath = resolve(browserRoot, 'report.json')
  return projectPlaywrightResults({
    report: JSON.parse(readFileSync(reportPath, 'utf8')), expectedIds: STAGE3_JOURNEYS,
  }).map(({ id, title, projectName, result }) => {
    const evidence = readStage3CaptureEvidence({ title, projectName, testResult: result, readFile: readFileSync })
    return {
      id, ...evidence, navigatedUrl: url, viewport: VIEWPORTS[projectName],
      actions: [...evidence.journeyEvidence.actions], observations: evidence.observations, reportPath,
    }
  })
}
