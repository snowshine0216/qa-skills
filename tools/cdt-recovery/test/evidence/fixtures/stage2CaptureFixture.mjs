import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

export const LIVE_URL = 'http://127.0.0.1:4320/'
export const ISOLATED_URL = 'http://127.0.0.1:59991/'
export const SERVED_HTML = '<!doctype html><title>served-from-http</title>'
export const SERVED_SHA = createHash('sha256').update(SERVED_HTML).digest('hex')
export const ORIGIN_CONTEXT = Object.freeze({
  snapshotId: 'snap-1', reviewRevision: 3, lineageRevision: 'lin-1',
  featureRelease: null, bundleVersion: null, caseRevision: null,
  definitionVersion: 'customer-origins/v1',
})
export const STAGE2_JOURNEYS = Object.freeze([
  'S2-NAVIGATION-PARITY@recovery-desktop', 'S2-ORIGIN-MEMBERS@recovery-desktop',
  'S2-NAVIGATION-PARITY@recovery-mobile', 'S2-ORIGIN-MEMBERS@recovery-mobile',
])

export const expectedIdentity = () => ({
  staticSha: SERVED_SHA, snapshotId: 'snap-1', bundleVersion: 'bundle-1',
  reviewRevision: 3, originContext: { ...ORIGIN_CONTEXT },
})

export async function tempPrimary() {
  const mainRoot = await mkdtemp(join(tmpdir(), 'cdt-s2-capture-'))
  const outputRoot = resolve(mainRoot, 'output/customer-defect-trends/recovery/s2')
  mkdirSync(outputRoot, { recursive: true })
  const identityPath = resolve(outputRoot, 'capture-identity.json')
  await writeFile(identityPath, `${JSON.stringify(expectedIdentity(), null, 2)}\n`)
  return { mainRoot, outputRoot, identityPath }
}

const manager = release => ({
  snapshotId: 'snap-1', bundleVersion: `bundle-${release ?? '1'}`, reviewRevision: 3,
  features: { release, featureCount: release === '25.11' ? 1 : 2 },
})
const origins = () => ({ context: { ...ORIGIN_CONTEXT }, counts: {
  population: 4, knownOrigin: 2, unknownOrigin: 2, reviewed: 3,
} })
const members = ids => ({ context: { ...ORIGIN_CONTEXT }, memberIds: ids, count: ids.length })
const viewport = project => project === 'recovery-desktop'
  ? { width: 1440, height: 1000 } : { width: 390, height: 844 }
const sha = value => createHash('sha256').update(value).digest('hex')

function commonEvidence(id, project) {
  return {
    schema: 'cdt-stage2-journey/v1', journeyId: id,
    actions: ['open-statistics', 'select-regression', 'visit-all-destinations', 'inspect-layout']
      .map(action => ({ action, result: 'observed' })),
    statistics: {
      selectedSplit: 'regression', before: { population: '942', drawerMemberIds: ['BCDA-9507'] },
      after: { population: '942', drawerMemberIds: ['BCDA-9507'] }, retained: true,
    },
    navigation: {
      visited: ['statistics', 'origins', 'changes', 'investigation'],
      keyboardActivated: true, backForwardRoundTrip: true,
    },
    layout: {
      viewport: viewport(project), documentOverflow: false, bodyOverflow: false,
      matrixLocalScroll: true,
    },
    servedAssets: {
      index: { path: '/', sha256: SERVED_SHA },
      scripts: [{ path: '/app.js', sha256: sha('app') }],
      styles: [{ path: '/origins/origins.css', sha256: sha('css') }],
    },
    futureLayout: {
      source: 'frozen-reference', sha256: sha('reference'), currentProductionC: false,
      nodeLabels: ['Customer issue', 'Introducing change', 'Affected artifact',
        'Applicable tests', 'Investigation', 'Learning action'],
    },
  }
}

function journeyEvidence(id, project) {
  const evidence = commonEvidence(id, project)
  if (id.startsWith('S2-NAVIGATION')) {
    return { ...evidence, dossier: {
      selectedCaseKey: 'BCDA-9507', opened: true, bannerVisible: true, chainStepCount: 0,
    } }
  }
  return {
    ...evidence,
    origins: {
      reportBuild: '25.12', reportBuildPopulation: 4, context: { ...ORIGIN_CONTEXT },
      featureInventories: [
        { release: '25.11', featureCount: 1, bundleVersion: 'bundle-25.11' },
        { release: '25.12', featureCount: 2, bundleVersion: 'bundle-25.12' },
      ], reportBuildRetained: true, customerPopulationRetained: true,
    },
    buckets: [
      { bucket: 'earlier-release', context: { ...ORIGIN_CONTEXT }, apiCount: 1, apiMemberIds: ['BCDA-9507'], uiMemberIds: ['BCDA-9507'] },
      { bucket: 'unknown', context: { ...ORIGIN_CONTEXT }, apiCount: 1, apiMemberIds: ['BCFR-4871'], uiMemberIds: ['BCFR-4871'] },
    ],
    matrix: {
      selected: true, reportBuild: '25.12', sourceRelease: '25.08', context: { ...ORIGIN_CONTEXT }, apiCount: 1,
      apiMemberIds: ['BCDA-9507'], uiMemberIds: ['BCDA-9507'],
    },
    dossier: {
      selectedCaseKey: 'BCDA-9507', opened: true, bannerVisible: true, chainStepCount: 0,
    },
    drawer: {
      closeButtonBox: { x: 12, y: 90, width: 80, height: 30 },
      navigationBox: { x: 12, y: 12, width: 360, height: 60 },
      drawerBox: { x: 0, y: 88, width: 390, height: 756 },
      drawerScroll: { overflowY: 'auto', scrollHeight: 900, clientHeight: 756 },
      viewportContained: true, localScroll: true, closeUnobscured: true,
      closeClicked: true, focusReturnedTo: 'unknown',
    },
  }
}

const writeJson = (path, value) => writeFileSync(path, `${JSON.stringify(value)}\n`)

export function writeJourneyFiles(dir, id, url, mutate = value => value) {
  mkdirSync(dir, { recursive: true })
  const title = id.split('@')[0]
  const projectName = id.endsWith('desktop') ? 'recovery-desktop' : 'recovery-mobile'
  const paths = Object.fromEntries(['trace', 'png', 'html', 'manager', 'origins', 'members',
    'served', 'journey'].map(name => [name, join(dir, `${name}.${name === 'png' ? 'png' : name === 'html' ? 'html' : name === 'trace' ? 'zip' : 'json'}`)]))
  writeFileSync(paths.trace, `trace:${id}`); writeFileSync(paths.png, `png:${id}`)
  writeFileSync(paths.html, `<html>${id}</html>`); writeJson(paths.manager, manager())
  writeJson(paths.origins, origins()); writeJson(paths.members, members(['BCDA-9507']))
  writeJson(paths.served, { staticSha: SERVED_SHA, source: 'http-get', url })
  writeJson(paths.journey, mutate(journeyEvidence(id, projectName)))
  const attachments = [
    ['trace', paths.trace], ['reviewed-html', paths.html], ['manager-api', paths.manager],
    ['origins-context', paths.origins], ['served-identity', paths.served],
    ['journey-evidence', paths.journey],
  ].map(([name, path]) => ({ name, path }))
  if (title === 'S2-ORIGIN-MEMBERS') attachments.push({ name: 'origin-members', path: paths.members })
  return { title, projectName, files: paths, attachments }
}

export function writeStage2Report({ outputRoot, url, mutate }) {
  const browserRoot = resolve(outputRoot, 'playwright'); const artifacts = resolve(browserRoot, 'artifacts')
  mkdirSync(artifacts, { recursive: true })
  const rows = STAGE2_JOURNEYS.map((id, index) => writeJourneyFiles(
    join(artifacts, `j${index}`), id, url, value => mutate?.(value, id) ?? value,
  ))
  const specs = ['S2-NAVIGATION-PARITY', 'S2-ORIGIN-MEMBERS'].map(title => ({
    title, tests: ['recovery-desktop', 'recovery-mobile'].map(projectName => {
      const row = rows.find(item => item.title === title && item.projectName === projectName)
      return { projectName, results: [{ status: 'passed', attachments: row.attachments }] }
    }),
  }))
  writeJson(resolve(browserRoot, 'report.json'), { suites: [{ title: 'navigation-capture.spec.mjs', specs }] })
}

export const processAdapter = (calls, options) => (command, args, execOptions) => {
  calls.push({ command, args: [...args], cwd: execOptions?.cwd, env: { ...execOptions?.env } })
  writeStage2Report(options); return Buffer.from('')
}
