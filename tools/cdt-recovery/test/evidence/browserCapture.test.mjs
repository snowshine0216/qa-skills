import { describe, expect, test } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const loadAdapter = () => import('../../scripts/lib/evidence/browserCapture.mjs')
const sha = 'a'.repeat(64)
const requirement = { id: 'E0.2', artifactKinds: ['png-desktop'], expectedVisibleClaims: ['six ordered nodes'] }
const contract = JSON.parse(readFileSync(new URL('../../../../docs/plans/customer-defect-trends-recovery/execution-contract.json', import.meta.url), 'utf8'))
const stage0 = contract.stages['0']; const stage0E02 = stage0.visual.find(row => row.id === 'E0.2')
const bindings = { codeDigest: 'b'.repeat(64), sourceDigest: 'c'.repeat(64), referenceDigest: 'd'.repeat(64) }
const capture = () => ({ schema: 'cdt-browser-capture/v1', stageId: '0', url: 'http://candidate/',
  evidenceId: 'E0.2',
  mode: 'candidate-isolated', realInstanceAcceptance: false, liveInstance: { status: 'unavailable' },
  sourceMode: 'persisted-fixture',
  unresolvedLimits: ['real-instance-acceptance-open'], primaryJourneyId: 'J-NODES-01',
  journeys: [{ journeyId: 'J-NODES-01', navigatedUrl: 'http://candidate/', viewport: { width: 1280, height: 720 } }], servedIdentity: { staticSha: sha },
  observations: [{ claimId: 'six-node-order', nodeLabels: ['Customer issue', 'Introducing change', 'Affected artifact', 'Applicable tests', 'Investigation', 'Learning action'] }],
  artifacts: [{ path: 'evidence/desktop.png', sha256: sha, kind: 'png-desktop' }] })
const codes = result => result.issues.map(({ code }) => code)

describe('adaptBrowserCapture', () => {
  test('maps a declared browser capture into exact visual receipt fields', async () => {
    const { adaptBrowserCapture } = await loadAdapter()
    expect(adaptBrowserCapture({ capture: capture(), requirement, stageId: '0', bindings })).toEqual({ valid: true, issues: [], receipt: {
      evidenceId: 'E0.2', requirementIds: [], mode: 'candidate-isolated', sourceMode: 'candidate-isolated',
      testIds: ['J-NODES-01'], observations: capture().observations, artifacts: capture().artifacts, bindings,
    } })
  })

  test('validates an actual Stage0 capture shape as E0.2 evidence end to end', async () => {
    const [{ captureEvidence }, { adaptBrowserCapture }, { validateReceipts }, { readPlaywrightEvidence }] = await Promise.all([
      import('../../scripts/capture.mjs'), loadAdapter(), import('../../scripts/lib/evidence/receipts.mjs'),
      import('../../scripts/lib/evidence/playwrightCapture.mjs'),
    ])
    const root = '/tmp/cdt-stage0'; const url = 'http://127.0.0.1:63534/'
    const ids = ['S0-PERSISTED-SOURCE@recovery-desktop', 'S0-REFERENCE-PARITY@recovery-desktop',
      'S0-PERSISTED-SOURCE@recovery-mobile', 'S0-REFERENCE-PARITY@recovery-mobile']
    const paths = [...ids.flatMap((id, index) => [`${root}/screen-${index}.png`, `${root}/trace-${index}.zip`,
      ...(id.startsWith('S0-REFERENCE-PARITY@') ? [`${root}/proof-${index}.json`, `${root}/reviewed-${index}.html`] : [])]), `${root}/report.json`]
    const proofBytes = ids.flatMap((id, index) => id.startsWith('S0-REFERENCE-PARITY@') ? [
      [`${root}/proof-${index}.json`, Buffer.from(JSON.stringify(capture().observations[0]))],
      [`${root}/reviewed-${index}.html`, Buffer.from('<main>reviewed reference</main>')],
    ] : [])
    const bytes = new Map([...paths.map(value => [value, Buffer.from(`captured:${value}`)]), ...proofBytes])
    const journeys = ids.map((id, index) => {
      const title = id.split('@')[0]; const projectName = id.endsWith('desktop') ? 'recovery-desktop' : 'recovery-mobile'
      const attachments = [{ name: 'trace', path: `${root}/trace-${index}.zip` }, ...(title === 'S0-REFERENCE-PARITY' ? [
        { name: 'six-node-order', path: `${root}/proof-${index}.json` }, { name: 'reviewed-html', path: `${root}/reviewed-${index}.html` },
      ] : [])]
      const evidence = readPlaywrightEvidence({ title, projectName, testResult: { status: 'passed', attachments },
        screenshotPath: `${root}/screen-${index}.png`, readFile: value => bytes.get(value) })
      return { id, ...evidence, navigatedUrl: id === ids[0] ? url : 'http://127.0.0.1:63534/reference.html?case=BCIN-6936',
        viewport: projectName === 'recovery-desktop' ? { width: 1440, height: 1000 } : { width: 390, height: 844 },
        actions: [`run:${title}`], observations: [{ claimId: title, matched: true }, ...evidence.observations], reportPath: `${root}/report.json` }
    })
    const captured = await captureEvidence({
      request: { stage: '0', evidenceId: 'E0.2', url, mode: 'candidate-isolated', outputRoot: root },
      registry: { 0: { evidenceId: 'E0.2', declaredUrls: [url], journeyIds: ids, primaryJourneyId: ids[0] } },
      inspect: async () => ({ routes: [], projectionSource: 'persisted-reader', actions: [], expectedIdentity: {}, observedIdentity: {} }),
      runJourneys: async () => ({ journeys }),
      digestArtifact: async value => ({ sha256: createHash('sha256').update(bytes.get(value)).digest('hex'), bytes: bytes.get(value).length }),
    })
    const proof = row => row.observations.some(observation => observation.claimId === 'six-node-order')
    expect(captured.receipt.journeys.filter(row => row.journeyId.startsWith('S0-REFERENCE-PARITY@')).every(proof)).toBe(true)
    expect(captured.receipt.journeys.filter(row => row.journeyId.startsWith('S0-PERSISTED-SOURCE@')).some(proof)).toBe(false)
    const visual = adaptBrowserCapture({ capture: captured.receipt, requirement: stage0E02, stageId: '0', bindings })
    const packet = { schema: 'cdt-stage-receipt/v1', stageId: '0', bindings, testRuns: [], visualArtifacts: [visual.receipt] }
    const result = validateReceipts({ stage: { id: '0', automated: [], visual: [stage0E02] }, receipts: packet,
      readArtifact: value => bytes.get(`${root}/${value}`) })
    expect(result).toEqual({ valid: true, acceptedLimitations: [], issues: [] })
  })

  test('does not synthesize ordered-node proof from a passed journey title', async () => {
    const { captureEvidence } = await import('../../scripts/capture.mjs')
    const root = '/tmp/cdt-stage0'; const url = 'http://127.0.0.1:63534/'
    const journeyId = 'S0-REFERENCE-PARITY@recovery-desktop'
    const result = await captureEvidence({
      request: { stage: '0', evidenceId: 'E0.2', url, mode: 'candidate-isolated', outputRoot: root },
      registry: { 0: { evidenceId: 'E0.2', declaredUrls: [url], journeyIds: [journeyId], primaryJourneyId: journeyId } },
      inspect: async () => ({ routes: [], projectionSource: 'persisted-reader', actions: [], expectedIdentity: {}, observedIdentity: {} }),
      runJourneys: async () => ({ journeys: [{ id: journeyId, status: 'passed', navigatedUrl: url,
        viewport: { width: 1440, height: 1000 }, actions: ['run'], observations: [{ claimId: 'S0-REFERENCE-PARITY', matched: true }],
        artifacts: [{ kind: 'png-recovery-desktop', path: `${root}/screen.png` }],
        reportPath: `${root}/report.json`, tracePath: `${root}/trace.zip` }] }),
      digestArtifact: async () => ({ sha256: sha, bytes: 1 }),
    })
    expect(result.receipt.observations.some(row => row.claimId === 'six-node-order')).toBe(false)
  })

  test('carries a live-unavailable capture and its computed issues for exact limitation validation', async () => {
    const { adaptBrowserCapture } = await loadAdapter()
    const unavailable = { schema: 'cdt-browser-capture/v1', stageId: '7', evidenceId: 'E7.1',
      url: 'http://127.0.0.1:4320/?view=statistics', mode: 'live', sourceMode: 'live',
      realInstanceAcceptance: false, e71Accepted: false, liveInstance: { status: 'unavailable' },
      unresolvedLimits: ['live-instance-unavailable'], primaryJourneyId: 'J-END-01', journeys: [],
      servedIdentity: null, artifacts: [], observations: [] }
    const acceptedLimitation = { schema: 'cdt-stage-evidence-limitation/v1', evidenceId: 'E7.1' }
    const result = adaptBrowserCapture({ capture: unavailable, acceptedLimitation,
      requirement: { id: 'E7.1', requirementIds: ['R06'] }, stageId: '7', bindings })
    expect(result.issues).toEqual([])
    expect(result.receipt).toMatchObject({ evidenceId: 'E7.1', technicalStatus: 'live-unavailable',
      rawCapture: unavailable, acceptedLimitation })
    expect(result.receipt.rawIssues.map(row => row.code)).toEqual([
      'FIXTURE_AS_LIVE', 'INVALID_BROWSER_JOURNEYS', 'PRIMARY_NAVIGATION_URL_MISSING',
    ])
  })

  test('maps DOM-order and reviewed-HTML Playwright attachments into journey evidence', async () => {
    const { readPlaywrightEvidence } = await import('../../scripts/lib/evidence/playwrightCapture.mjs')
    const labels = capture().observations[0].nodeLabels
    const files = new Map([
      ['/capture/six-node-order.json', Buffer.from(JSON.stringify({ claimId: 'six-node-order', nodeLabels: labels }))],
      ['/capture/reviewed-reference.html', Buffer.from('<main>reviewed reference</main>')],
    ])
    const result = readPlaywrightEvidence({ title: 'S0-REFERENCE-PARITY', projectName: 'recovery-desktop',
      testResult: { status: 'passed', attachments: [
        { name: 'trace', path: '/capture/trace.zip' },
        { name: 'six-node-order', path: '/capture/six-node-order.json' },
        { name: 'reviewed-html', path: '/capture/reviewed-reference.html' },
      ] }, screenshotPath: '/capture/reference.png', readFile: value => files.get(value) })
    expect(result).toEqual({ status: 'passed', tracePath: '/capture/trace.zip',
      observations: [{ claimId: 'six-node-order', nodeLabels: labels }],
      artifacts: [{ kind: 'png-desktop', path: '/capture/reference.png' },
        { kind: 'html', path: '/capture/reviewed-reference.html' }] })
  })

  test('rejects a passed reference journey whose DOM attachment has reordered node labels', async () => {
    const { readPlaywrightEvidence } = await import('../../scripts/lib/evidence/playwrightCapture.mjs')
    const canonical = capture().observations[0].nodeLabels; const labels = [canonical[1], canonical[0], ...canonical.slice(2)]
    const files = new Map([['/capture/order.json', Buffer.from(JSON.stringify({ claimId: 'six-node-order', nodeLabels: labels }))]])
    expect(() => readPlaywrightEvidence({ title: 'S0-REFERENCE-PARITY', projectName: 'recovery-mobile',
      testResult: { status: 'passed', attachments: [{ name: 'trace', path: '/capture/trace.zip' },
        { name: 'six-node-order', path: '/capture/order.json' }, { name: 'reviewed-html', path: '/capture/reference.html' }] },
      screenshotPath: '/capture/reference.png', readFile: value => files.get(value) })).toThrow(/canonical DOM order/)
  })

  test.each([
    ['null capture', null, 'INVALID_BROWSER_CAPTURE'],
    ['wrong schema', { schema: 'other' }, 'INVALID_BROWSER_CAPTURE'],
    ['wrong stage', { stageId: '1' }, 'BROWSER_CAPTURE_STAGE_MISMATCH'],
    ['wrong evidence ID', { evidenceId: 'E0.X' }, 'BROWSER_CAPTURE_EVIDENCE_MISMATCH'],
    ['arbitrary mode', { mode: 'fixture-ish' }, 'INVALID_EVIDENCE_MODE'],
    ['fixture presented as live', { mode: 'live', sourceMode: 'persisted-fixture', realInstanceAcceptance: false }, 'FIXTURE_AS_LIVE'],
    ['traversal artifact', { artifacts: [{ path: '../screen.png', sha256: sha, kind: 'png-desktop' }] }, 'UNSAFE_ARTIFACT_PATH'],
    ['duplicate artifact', { artifacts: [...capture().artifacts, ...capture().artifacts] }, 'DUPLICATE_ARTIFACT_PATH'],
  ])('rejects %s', async (_label, overrides, code) => {
    const { adaptBrowserCapture } = await loadAdapter()
    const value = overrides === null ? null : { ...capture(), ...overrides }
    expect(codes(adaptBrowserCapture({ capture: value, requirement, stageId: '0', bindings }))).toContain(code)
  })

  test.each([
    ['missing primary navigated URL', undefined, 'PRIMARY_NAVIGATION_URL_MISSING'],
    ['mismatched primary navigated URL', 'http://other-candidate/', 'PRIMARY_NAVIGATION_URL_MISMATCH'],
  ])('rejects %s even when the capture fields and hashes are otherwise valid', async (_label, navigatedUrl, code) => {
    const { adaptBrowserCapture } = await loadAdapter()
    const value = { ...capture(), journeys: [{ ...capture().journeys[0], navigatedUrl }] }
    expect(codes(adaptBrowserCapture({ capture: value, requirement, stageId: '0', bindings }))).toContain(code)
  })
})
