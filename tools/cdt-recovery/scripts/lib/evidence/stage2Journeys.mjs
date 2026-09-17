import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { projectPlaywrightResults } from './playwrightReport.mjs'
import { validateStage2JourneyEvidence } from './stage2Evidence.mjs'

export const VIEWPORTS = {
  'recovery-desktop': { width: 1440, height: 1000 },
  'recovery-mobile': { width: 390, height: 844 },
}
const BASE_JOURNEYS = ['S2-NAVIGATION-PARITY', 'S2-ORIGIN-MEMBERS']
export const STAGE2_JOURNEYS = Object.keys(VIEWPORTS).flatMap(project => BASE_JOURNEYS.map(id => `${id}@${project}`))
const PNG_KINDS = { 'recovery-desktop': 'png-desktop', 'recovery-mobile': 'png-mobile' }
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
const CONFIG = resolve(ROOT, 'skills/customer-defect-trends/scripts/test/browser/recovery/playwright.config.mjs')
export const STAGE2_SPEC = resolve(ROOT, 'skills/customer-defect-trends/scripts/test/browser/recovery/navigation-capture.spec.mjs')
const attach = (result, name) => result?.attachments?.find(row => row.name === name)?.path
const jsonAttach = (result, name, readFile) => {
  const path = attach(result, name)
  return path ? JSON.parse(readFile(path).toString('utf8')) : null
}

export function readStage2CaptureEvidence({ title, projectName, testResult, readFile }) {
  const tracePath = attach(testResult, 'trace')
  const screenshots = tracePath && readdirSync(dirname(tracePath)).filter(name => name.endsWith('.png'))
  const kind = PNG_KINDS[projectName]
  if (testResult?.status !== 'passed' || !tracePath || !screenshots?.length || !kind) {
    throw new Error(`Incomplete Playwright result: ${title}`)
  }
  const htmlPath = attach(testResult, 'reviewed-html')
  const journeyId = `${title}@${projectName}`
  const journeyEvidence = validateStage2JourneyEvidence({
    evidence: jsonAttach(testResult, 'journey-evidence', readFile),
    journeyId, viewport: VIEWPORTS[projectName],
  })
  const apiNames = [
    'manager-api', 'origins-context', 'origin-members', 'served-identity',
    'manager-feature-25.11', 'manager-feature-25.12', 'members-earlier-api',
    'members-unknown-api', 'members-matrix-api', 'served-assets',
    'future-layout-reference', 'journey-evidence',
  ]
  return {
    status: 'passed', tracePath,
    observations: [journeyEvidence],
    artifacts: [
      ...screenshots.map(name => ({ kind, path: resolve(dirname(tracePath), name) })),
      ...(htmlPath ? [{ kind: 'html', path: htmlPath }] : []),
      ...apiNames.map(name => attach(testResult, name)).filter(Boolean).map(path => ({ kind: 'api-json', path })),
    ],
    identity: jsonAttach(testResult, 'served-identity', readFile),
    manager: jsonAttach(testResult, 'manager-api', readFile),
    origins: jsonAttach(testResult, 'origins-context', readFile),
    members: jsonAttach(testResult, 'origin-members', readFile),
    journeyEvidence,
  }
}

export function observedFromJourneys(journeys, staticSha) {
  const row = journeys.find(item => item.manager) ?? journeys[0] ?? {}
  return {
    staticSha: staticSha ?? row.identity?.staticSha,
    snapshotId: row.manager?.snapshotId,
    bundleVersion: row.manager?.bundleVersion,
    reviewRevision: row.manager?.reviewRevision,
    originContext: row.origins?.context,
  }
}

export function runStage2Playwright({ outputRoot, url, mode, execFile = execFileSync, env }) {
  const browserRoot = resolve(outputRoot, 'playwright')
  mkdirSync(browserRoot, { recursive: true })
  execFile('npx', ['playwright', 'test', STAGE2_SPEC, '--config', CONFIG], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...env, CDT_RECOVERY_BROWSER_OUTPUT: browserRoot, CDT_RECOVERY_TARGET_URL: url, CDT_RECOVERY_CAPTURE_MODE: mode },
  })
  const reportPath = resolve(browserRoot, 'report.json')
  return projectPlaywrightResults({
    report: JSON.parse(readFileSync(reportPath, 'utf8')), expectedIds: STAGE2_JOURNEYS,
  }).map(({ id, title, projectName, result }) => {
    const evidence = readStage2CaptureEvidence({ title, projectName, testResult: result, readFile: readFileSync })
    return {
      id, ...evidence, navigatedUrl: url, viewport: VIEWPORTS[projectName],
      actions: [...evidence.journeyEvidence.actions],
      observations: evidence.observations, reportPath,
    }
  })
}
