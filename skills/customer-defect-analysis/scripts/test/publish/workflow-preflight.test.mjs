import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { renderDeploymentLineage } from '../../lib/diagnosis/deployment-lineage.mjs'
import { renderCodePathFindings } from '../../lib/diagnosis/smoking-gun.mjs'
import { assertWorkflowArtifacts } from '../../lib/publish/workflow-preflight.mjs'
import { renderRecommendedOwnership } from '../../lib/routing/team-routing.mjs'
import { buildObjectSelection } from '../../lib/reproduction/object-selection.mjs'
import { deriveConflicts } from '../../lib/intake/evidence-layers.mjs'

const temps = []
const FIXTURE_11479 = readFileSync(new URL('../intake/fixtures/bcda-11479-narrative-split.md', import.meta.url), 'utf8')
const TSE_DOCUMENT_ID = '2B9B600F5D486487DD4E50A46B5C63B6'

function workspace() {
  const root = mkdtempSync(join(tmpdir(), 'cda-workflow-'))
  temps.push(root)
  mkdirSync(join(root, 'analysis'), { recursive: true })
  mkdirSync(join(root, 'ticket'), { recursive: true })
  return root
}

function writeJson(root, path, value) {
  writeFileSync(join(root, path), JSON.stringify(value, null, 2))
}

function v2Ledger() {
  return {
    schemaVersion: 2,
    failureLayer: 'unresolved',
    failureLayerEvidence: { runtimeEvidence: ['analysis/network/captures.json'] },
  }
}

function routing() {
  return {
    recommendedTeam: 'Visualization Engineering', reason: 'CODEOWNERS names the affected path.',
    evidence: ['analysis/ownership.md'], confidence: 'high', alternatives: [], currentAssignee: 'Triage',
  }
}

function locatedSmokingGun() {
  return {
    status: 'located',
    repository: 'ssf',
    path: 'ssf.js',
    symbol: 'write_date',
    locator: 'analysis/ssf-write-date-case-115.txt',
    liveInput: 'rv=0.006246217131634',
    observedOutput: '00:08:00',
    expectedOutput: '00:09:00',
    seNextCheck: 'Unit format rv=0.006246217131634 mask hh:mm:ss and expect 00:09:00.',
    evidence: ['analysis/ssf-write-date-case-115.txt', 'analysis/ssf-live-format.json'],
  }
}

function locatedLineage() {
  return {
    status: 'located',
    libraryVersion: '11.6.0700.00397J',
    iServerVersion: '11.6.0700.00500',
    librarySource: 'api-status',
    iServerSource: 'api-status',
    evidence: ['analysis/library-status.json'],
  }
}

const INHOUSE_LOGIN = Object.freeze({
  env: 'inhouse',
  url: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary',
  project: 'MicroStrategy Tutorial',
  user: 'mstr1',
})

function inhouseEnvironment({ omitPassword = false } = {}) {
  const lines = [
    `**In-house:** \`${INHOUSE_LOGIN.url}\``,
    `- Project: ${INHOUSE_LOGIN.project}`,
    `- User: \`${INHOUSE_LOGIN.user}\``,
  ]
  if (!omitPassword) lines.push('- Password: `FixturePass123`')
  return lines.join('\n')
}

function reproduceMarkdown({
  result, smokingGun = locatedSmokingGun(), lineage = locatedLineage(), nextChecks, environment,
} = {}) {
  const expectedCheck = smokingGun.status === 'located' ? smokingGun.seNextCheck : smokingGun.nextLookup
  return [
    ...(result ? ['## Investigation result', '', result, ''] : []),
    '### Environment and fixture',
    '',
    environment ?? inhouseEnvironment(),
    '',
    '## Detailed reproduction steps',
    '',
    '1. Replay.',
    '',
    '### Code-path findings',
    '',
    renderCodePathFindings(smokingGun),
    '',
    '### Deployment lineage',
    '',
    renderDeploymentLineage(lineage),
    '',
    '## Recommended ownership',
    '',
    renderRecommendedOwnership(routing()),
    '',
    '### Recommended next engineering checks',
    '',
    nextChecks ?? expectedCheck,
  ].join('\n')
}

function completeHunt(overrides = {}) {
  return {
    status: 'complete',
    ticketKeySearch: {
      command: 'gh search prs "ISSUE-1"',
      outcome: 'empty',
      evidence: 'analysis/candidate-hunt/ticket-key-search.txt',
    },
    fileBlame: {
      command: 'git log -S write_date -- ssf.js',
      outcome: 'hits',
      evidence: 'analysis/candidate-hunt/file-blame.txt',
    },
    ...overrides,
  }
}

function huntLocators(record) {
  return [...new Set([
    ...(Array.isArray(record.evidence) ? record.evidence : []),
    ...(typeof record.ticketKeySearch?.evidence === 'string' ? [record.ticketKeySearch.evidence] : []),
    ...(typeof record.fileBlame?.evidence === 'string' ? [record.fileBlame.evidence] : []),
  ])]
}

function writeHunt(root, record) {
  mkdirSync(join(root, 'analysis', 'candidate-hunt'), { recursive: true })
  writeJson(root, 'analysis/candidate-hunt.json', record)
  for (const locator of huntLocators(record)) {
    writeFileSync(join(root, locator), 'captured hunt command output\n')
  }
}

function complaintContract() {
  return {
    schemaVersion: 2,
    vizType: { statement: 'Grid visualization with metrics', evidence: ['ticket/description.md'] },
    slots: {
      metrics: ['Revenue'], breakBy: [], trend: [],
      evidence: ['ticket/description.md'],
    },
    filtersAndParameters: {
      statement: 'No additional filters recorded in the description',
      evidence: ['ticket/description.md'],
    },
    target: {
      kind: 'information-window',
      statement: 'Information window for the grid visualization',
      evidence: ['ticket/description.md'],
    },
    customerSymptom: {
      kind: 'target-opens-empty',
      statement: 'Information window opens with no data',
      evidence: ['ticket/description.md'],
    },
    surface: {
      kind: 'consumption',
      statement: 'Presentation-mode grid visualization',
      evidence: ['ticket/description.md'],
    },
    objectKind: {
      kind: 'visualization',
      statement: 'Grid visualization',
      evidence: ['ticket/description.md'],
    },
  }
}

function matchingLayers(contract = complaintContract()) {
  const reconstruction = {
    summary: 'Reconstruction follows the original complaint description',
    provenance: 'original',
    borrowedFrom: null,
    vizType: { statement: contract.vizType.statement },
    slots: { metrics: [...contract.slots.metrics], breakBy: [...contract.slots.breakBy], trend: [...contract.slots.trend] },
    customerSymptom: { kind: contract.customerSymptom.kind },
    ...(contract.schemaVersion === 2 ? {
      surface: { kind: contract.surface.kind },
      objectKind: { kind: contract.objectKind.kind },
    } : {}),
    evidence: ['ticket/description.md'],
  }
  return {
    schemaVersion: 1,
    layers: {
      originalComplaint: {
        summary: 'Customer reported an empty information window',
        evidence: ['ticket/description.md'],
      },
      attachments: {
        summary: 'No Jira attachments were present on the ticket',
        evidence: [],
      },
      reconstruction,
      relatedTickets: { keys: [], evidence: [] },
    },
    conflicts: deriveConflicts({ contract, reconstruction }),
  }
}

function writeRequiredBase(root, mode = 'artifact-only') {
  writeJson(root, 'ticket/jira.json', { fields: { attachment: [] } })
  writeFileSync(join(root, 'ticket', 'description.md'), 'captured intake evidence')
  writeFileSync(join(root, 'analysis', 'ownership.md'), 'captured ownership evidence')
  writeJson(root, 'analysis/attachment-review.json', { rows: [] })
  writeJson(root, 'analysis/complaint-contract.json', complaintContract())
  writeJson(root, 'analysis/evidence-layers.json', matchingLayers())
  const evidence = mode === 'artifact-only'
    ? { configuration: ['ticket/description.md'], mobile: [], web: [] }
    : { configuration: [], mobile: [], web: ['ticket/description.md'] }
  writeJson(root, 'analysis/intake-decision.json', {
    mode, evidence,
    rationale: mode === 'artifact-only'
      ? 'Configuration or mobile evidence is present, so in-house reproduction is skipped and artifacts are analyzed.'
      : 'No configuration or mobile evidence is present, so in-house reproduction and diagnosis are required.',
    ambiguity: [],
  })
  writeJson(root, 'analysis/team-routing.json', routing())
  if (mode === 'reproduce-and-diagnose') {
    writeJson(root, 'analysis/reproduction-equivalence.json', equivalentReproduction())
  }
}

function equivalentReproduction() {
  return reproductionRecord([
    ['vizType', 'Grid visualization with metrics'],
    ['slots', 'Revenue with no trend'],
    ['filtersAndParameters', 'No additional filters recorded in the description'],
    ['target', 'Information window for the grid visualization'],
    ['customerSymptom', 'Information window opens with no data'],
    ['surface', 'consumption Presentation-mode grid visualization'],
    ['objectKind', 'visualization Grid visualization'],
  ], 'equivalent', 2)
}

function hiltonNearbySplit() {
  return reproductionRecord([
    ['vizType', 'metric-only KPI', 'mismatch'],
    ['slots', 'Cost, Profit, empty trend', 'mismatch'],
    ['filtersAndParameters', 'Customer-applied date range and hotel filters'],
    ['target', 'Information window for the Iconic KPI'],
    ['customerSymptom', 'target-does-not-open: window never opens', 'mismatch'],
    ['surface', 'consumption Presentation-mode information window'],
    ['objectKind', 'visualization Iconic KPI'],
  ], 'nearby-split', 2)
}

function nearbySplit11479() {
  return reproductionRecord([
    ['vizType', 'Repeating field layout on Approval Screen V1'],
    ['slots', 'empty editor slots'],
    ['filtersAndParameters', 'Submit after setting Approval Status to Reject', 'mismatch'],
    ['target', 'Presentation-mode document 03. Approval Screen V1', 'mismatch'],
    ['customerSymptom', 'Submit highlights the whole Approval Comments column', 'mismatch'],
    ['surface', 'consumption Presentation-mode Submit', 'mismatch'],
    ['objectKind', 'field-group Approval Comments', 'mismatch'],
  ], 'nearby-split', 2)
}

function reproductionRecord(rows, outcome = 'equivalent', schemaVersion = 1) {
  return {
    schemaVersion,
    comparedTo: 'customer-complaint-contract',
    dimensions: rows.map(([id, observed, verdict = 'match']) => ({
      id, loadBearing: true, verdict, observed, evidence: ['inhouse/repro.png'],
    })),
    outcome,
  }
}

function writeReproduceChain(root, { equivalence = equivalentReproduction() } = {}) {
  const candidates = [{ name: 'Revenue dossier', object_type: 'dossier', capabilities: [], feature_tags: [] }]
  const criteria = { keywords: 'revenue', type: 'dossier', requiredCapabilities: [], requiredFeatures: [] }
  writeJson(root, 'analysis/object-selection.json', {
    envId: 'tec-l-1183620', inventoryQuery: {
      command: 'strategy-object-inventory query', envId: 'tec-l-1183620', terms: ['revenue'],
      type: 'dossier', feature: null, limit: 20,
    },
    ...buildObjectSelection({
      candidates, criteria,
      adequacyRationale: {
        statement: 'The reusable Revenue dossier matches the requested type and revenue search criteria.',
        evidence: ['ticket/description.md'],
      },
    }),
  })
  const action = { id: 'action-1', startedAt: 10, completedAt: 20 }
  writeJson(root, 'analysis/runtime-evidence.json', {
    valid: true, hooksInstalledAt: 1, action,
    network: [{ actionId: 'action-1', timestamp: 12, method: 'GET', url: '/api/run', status: 200 }],
    consoleEvents: [{ actionId: 'action-1', timestamp: 13, level: 'error', message: 'render', source: {}, stack: null }],
    networkArtifact: 'analysis/network/captures.json', consoleArtifact: 'analysis/console/events.json',
  })
  mkdirSync(join(root, 'analysis', 'network'), { recursive: true })
  mkdirSync(join(root, 'analysis', 'console'), { recursive: true })
  writeJson(root, 'analysis/network/captures.json', [{ actionId: 'action-1', timestamp: 12, method: 'GET', url: '/api/run', status: 200 }])
  writeJson(root, 'analysis/console/events.json', [{ actionId: 'action-1', timestamp: 13, level: 'error', message: 'render', source: {}, stack: null }])
  writeJson(root, 'analysis/failure-layer.json', {
    failureLayer: 'frontend-client', serverContractSatisfied: true,
    runtimeEvidence: ['analysis/network/captures.json', 'analysis/console/events.json'],
    clientFailureEvidence: ['analysis/console/events.json'], discriminatingEvidence: ['analysis/client-control.md'],
  })
  writeFileSync(join(root, 'analysis', 'client-control.md'), 'captured discriminating evidence')
  writeJson(root, 'analysis/repro-status.json', {
    inhouseStatus: 'reproduced-confirmed',
    logins: [INHOUSE_LOGIN],
  })
  writeJson(root, 'analysis/reproduction-equivalence.json', equivalence)
  const smokingGun = locatedSmokingGun()
  writeJson(root, 'analysis/smoking-gun.json', smokingGun)
  writeFileSync(join(root, smokingGun.locator), 'case 115 wraps 59.673s to 00 without carrying a minute')
  writeFileSync(join(root, 'analysis', 'ssf-live-format.json'), '{"rv":"0.006246217131634","observed":"00:08:00"}')
  const lineage = locatedLineage()
  writeJson(root, 'analysis/library-status.json', {
    webVersion: lineage.libraryVersion,
    iServerVersion: lineage.iServerVersion,
  })
  writeJson(root, 'analysis/deployment-lineage.json', lineage)
  return {
    ...v2Ledger(), failureLayer: 'frontend-client',
    failureLayerEvidence: {
      runtimeEvidence: ['analysis/network/captures.json', 'analysis/console/events.json'],
      discriminatingEvidence: ['analysis/client-control.md'], clientFailureEvidence: ['analysis/console/events.json'],
    },
  }
}

afterEach(() => {
  while (temps.length) rmSync(temps.pop(), { recursive: true, force: true })
})

describe('assertWorkflowArtifacts', () => {
  it('keeps v1 publish compatibility without enhanced sibling artifacts', () => {
    expect(() => assertWorkflowArtifacts({ analysisDir: workspace(), ledger: { schemaVersion: 1 }, markdown: '' })).not.toThrow()
  })

  it('does not let a v2 workspace bypass enhanced preflight by editing the ledger to v1', () => {
    const root = workspace()
    writeJson(root, 'analysis/workflow-schema.json', { version: 2 })
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger: { schemaVersion: 1 }, markdown: '' }))
      .toThrow(/workflow-schema marker requires schemaVersion 2/)
  })

  it('does not let a durable v2 init marker bypass enhanced preflight after JSON sibling deletion', () => {
    const root = workspace()
    writeFileSync(join(root, 'analysis', '.cda-v2-init'), '2\n')
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger: { schemaVersion: 1 }, markdown: '' }))
      .toThrow(/workflow-schema marker requires schemaVersion 2/)
  })

  it('requires the complete v2 intake and validated routing before publish', () => {
    const root = workspace()
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown: '' }))
      .toThrow(/ticket Jira snapshot is required/)

    writeRequiredBase(root)
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown: '' }))
      .toThrow(/recommended ownership section must exactly match validated team routing/)
  })

  it('allows artifact-only v2 runs without in-house selection/runtime/RCA artifacts', () => {
    const root = workspace()
    writeRequiredBase(root)
    const route = routing()
    const markdown = `## In-house reproduction decision\n\nSkipped for configuration evidence.\n\n## Recommended ownership\n\n${renderRecommendedOwnership(route)}\n\n## Recommended next engineering checks\n\n1. Request logs.`
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown })).not.toThrow()
  })

  it('rejects resolved frontend/backend/cross-layer causation claims for artifact-only runs', () => {
    const root = workspace()
    writeRequiredBase(root)
    const route = routing()
    const markdown = `## In-house reproduction decision\n\nSkipped for configuration evidence.\n\n## Recommended ownership\n\n${renderRecommendedOwnership(route)}`
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'),
      ledger: { ...v2Ledger(), failureLayer: 'frontend-client' },
      markdown,
    })).toThrow(/artifact-only mode requires causation failureLayer: unresolved/)
  })

  it('rejects routing evidence that reaches an outside file through a symlink', () => {
    const root = workspace()
    const outside = join(root, '..', `${root.split('/').pop()}-outside.md`)
    writeFileSync(outside, 'outside')
    writeRequiredBase(root)
    rmSync(join(root, 'analysis', 'ownership.md'))
    symlinkSync(outside, join(root, 'analysis', 'ownership.md'))
    const route = routing()
    const markdown = `## In-house reproduction decision\n\nSkipped.\n\n## Recommended ownership\n\n${renderRecommendedOwnership(route)}`
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown }))
      .toThrow(/team routing evidence must not use symlinks/)
    rmSync(outside, { force: true })
  })

  it('requires object selection, correlated runtime evidence, and diagnosis-only RCA for reproduce mode', () => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const route = routing()
    const markdown = `## Detailed reproduction steps\n\n1. Replay the action.\n\n## Recommended ownership\n\n${renderRecommendedOwnership(route)}`
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown }))
      .toThrow(/object selection is required/)
  })

  it('rejects reproduced-confirmed without a logins key', () => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const ledger = writeReproduceChain(root)
    writeJson(root, 'analysis/repro-status.json', { inhouseStatus: 'reproduced-confirmed' })
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'), ledger, markdown: reproduceMarkdown(),
    })).toThrow(/logins/)
  })

  it('rejects a complete reproduce chain whose Environment omits Password', () => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const ledger = writeReproduceChain(root)
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'),
      ledger,
      markdown: reproduceMarkdown({ environment: inhouseEnvironment({ omitPassword: true }) }),
    })).toThrow(/in-house Environment block is missing Password/)
  })

  it('rejects --file customer-env without a ticket-env login', () => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const ledger = writeReproduceChain(root)
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'),
      ledger,
      markdown: reproduceMarkdown(),
      publishFiles: ['/tmp/customer-env/shot.png'],
    })).toThrow(/ticket-env/)
  })

  it('accepts a complete reproduce-mode v2 evidence chain', () => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const ledger = writeReproduceChain(root)
    const markdown = reproduceMarkdown()
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger, markdown })).not.toThrow()
    writeJson(root, 'analysis/network/other.json', [])
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'),
      ledger: { ...ledger, failureLayerEvidence: { ...ledger.failureLayerEvidence, runtimeEvidence: ['analysis/network/other.json'] } },
      markdown,
    })).toThrow(/failure-layer evidence locators must exactly match ledger evidence projection/)
  })

  it('rejects reproduce mode without a smoking-gun record', () => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const ledger = writeReproduceChain(root)
    rmSync(join(root, 'analysis', 'smoking-gun.json'), { force: true })
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'), ledger, markdown: reproduceMarkdown(),
    })).toThrow(/smoking gun is required/)
  })

  it('rejects reproduce mode when Code-path findings do not match the smoking-gun record', () => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const ledger = writeReproduceChain(root)
    const markdown = `### Environment and fixture\n\n${inhouseEnvironment()}\n\n## Detailed reproduction steps\n\n1. Replay.\n\n### Code-path findings\n\noperator edited\n\n## Recommended ownership\n\n${renderRecommendedOwnership(routing())}`
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger, markdown }))
      .toThrow('code-path findings section must exactly match validated smoking-gun record')
  })

  it('allows artifact-only v2 runs without smoking-gun.json', () => {
    const root = workspace()
    writeRequiredBase(root)
    expect(existsSync(join(root, 'analysis', 'smoking-gun.json'))).toBe(false)
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown: artifactOnlyMarkdown(),
    })).not.toThrow()
  })

  it('rejects reproduce mode without a deployment-lineage record', () => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const ledger = writeReproduceChain(root)
    rmSync(join(root, 'analysis', 'deployment-lineage.json'), { force: true })
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'), ledger, markdown: reproduceMarkdown(),
    })).toThrow(/deployment lineage is required/)
  })

  it('rejects reproduce mode when Deployment lineage does not match the deployment-lineage record', () => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const ledger = writeReproduceChain(root)
    const markdown = reproduceMarkdown().replace(
      renderDeploymentLineage(locatedLineage()),
      'operator edited',
    )
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger, markdown }))
      .toThrow('deployment lineage section must exactly match validated deployment-lineage record')
  })

  it('allows artifact-only v2 runs without deployment-lineage.json', () => {
    const root = workspace()
    writeRequiredBase(root)
    expect(existsSync(join(root, 'analysis', 'deployment-lineage.json'))).toBe(false)
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown: artifactOnlyMarkdown(),
    })).not.toThrow()
  })

  it('rejects suspected-regression without a candidate-hunt record', () => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const ledger = { ...writeReproduceChain(root), changeStatus: 'suspected-regression' }
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'), ledger, markdown: reproduceMarkdown(),
    })).toThrow(/candidate hunt is required/)
  })

  it('rejects suspected-regression with an empty ticket-key search and no fileBlame when the smoking gun is located', () => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const ledger = { ...writeReproduceChain(root), changeStatus: 'suspected-regression' }
    writeHunt(root, completeHunt({ fileBlame: undefined }))
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'), ledger, markdown: reproduceMarkdown(),
    })).toThrow(/fileBlame is required when ticket-key search is empty and smoking gun is located/)
  })

  it('accepts suspected-regression with a complete hunt of empty ticket-key search plus fileBlame', () => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const ledger = { ...writeReproduceChain(root), changeStatus: 'suspected-regression' }
    writeHunt(root, completeHunt())
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'), ledger, markdown: reproduceMarkdown(),
    })).not.toThrow()
  })

  it('accepts no-regression-evidence with a located smoking gun and no candidate hunt', () => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const ledger = { ...writeReproduceChain(root), changeStatus: 'no-regression-evidence' }
    expect(existsSync(join(root, 'analysis', 'candidate-hunt.json'))).toBe(false)
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'), ledger, markdown: reproduceMarkdown(),
    })).not.toThrow()
  })

  it('rejects reproduce mode when recommended next checks omit the smoking-gun SE next check', () => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const ledger = writeReproduceChain(root)
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'),
      ledger,
      markdown: reproduceMarkdown({ nextChecks: '1. Request logs.' }),
    })).toThrow(/recommended next engineering checks must include the smoking-gun SE next check/)
  })

  it('rejects a v2 reproduce chain that uses schemaVersion 1 five-dimension equivalence', () => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const ledger = writeReproduceChain(root)
    writeJson(root, 'analysis/reproduction-equivalence.json', reproductionRecord([
      ['vizType', 'Grid visualization with metrics'],
      ['slots', 'Revenue with no trend'],
      ['filtersAndParameters', 'No additional filters recorded in the description'],
      ['target', 'Information window for the grid visualization'],
      ['customerSymptom', 'Information window opens with no data'],
    ]))
    const markdown = reproduceMarkdown()
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger, markdown }))
      .toThrow('reproduction equivalence schemaVersion must be 2 so surface and objectKind are load-bearing')
  })

  it('rejects persisted invalid inventory output rather than treating it as a reusable selection', () => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const route = routing()
    const markdown = `## Detailed reproduction steps\n\n1. Replay.\n\n## Recommended ownership\n\n${renderRecommendedOwnership(route)}`
    writeJson(root, 'analysis/object-selection.json', {
      outcome: 'invalid', envId: 'tec-l-1183620', candidates: [], criteria: { keywords: 'revenue' },
      selected: null, noMatchReason: 'Inventory result must be an array of valid inventory candidates',
      inventoryQuery: { command: 'strategy-object-inventory query', envId: 'tec-l-1183620', terms: ['revenue'] },
    })
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown }))
      .toThrow(/object selection outcome must be selected or a canonical inventory no-match/)
  })

  it('rejects publish when persisted inventory query terms are unrelated to selection keywords', () => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const route = routing()
    const markdown = `## Detailed reproduction steps\n\n1. Replay.\n\n## Recommended ownership\n\n${renderRecommendedOwnership(route)}`
    writeJson(root, 'analysis/object-selection.json', {
      envId: 'tec-l-1183620', candidates: [], criteria: { keywords: 'revenue' },
      inventoryQuery: { command: 'strategy-object-inventory query', envId: 'tec-l-1183620', terms: ['unrelated'] },
      ...buildObjectSelection({
        candidates: [], criteria: { keywords: 'revenue' }, envId: 'tec-l-1183620',
        inventoryQuery: { command: 'strategy-object-inventory query', envId: 'tec-l-1183620', terms: ['unrelated'] },
      }),
    })
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown }))
      .toThrow(/object selection outcome must be selected or a canonical inventory no-match/)
  })

  it.each([
    ['type', { type: 'dashboard' }],
    ['feature', { feature: 'unrelated-feature' }],
    ['limit', { limit: 1 }],
  ])('rejects publish for a mismatched inventory query %s input', (_, mismatch) => {
    const root = workspace()
    writeRequiredBase(root, 'reproduce-and-diagnose')
    const route = routing()
    const markdown = `## Detailed reproduction steps\n\n1. Replay.\n\n## Recommended ownership\n\n${renderRecommendedOwnership(route)}`
    const selection = buildObjectSelection({
      candidates: [], criteria: { keywords: 'revenue', type: 'report', requiredFeatures: ['export-pdf'] }, envId: 'tec-l-1183620',
      inventoryQuery: {
        command: 'strategy-object-inventory query', envId: 'tec-l-1183620', terms: ['revenue'],
        type: 'report', feature: 'export-pdf', limit: 20, ...mismatch,
      },
    })
    writeJson(root, 'analysis/object-selection.json', selection)
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown }))
      .toThrow(/object selection outcome must be selected or a canonical inventory no-match/)
  })

  it('requires complaint contract and evidence layers on v2 workspaces', () => {
    const root = workspace()
    writeRequiredBase(root)
    rmSync(join(root, 'analysis', 'complaint-contract.json'))
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown: '' }))
      .toThrow(/complaint contract is required/)

    writeJson(root, 'analysis/complaint-contract.json', complaintContract())
    rmSync(join(root, 'analysis', 'evidence-layers.json'))
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown: '' }))
      .toThrow(/evidence layers is required/)
  })

  it('keeps v1 publish skipping complaint identity artifacts', () => {
    const root = workspace()
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger: { schemaVersion: 1 }, markdown: '' }))
      .not.toThrow()
  })

  it('accepts a Hilton vs BCDA-7633 borrowed reconstruction on artifact-only intake', () => {
    const root = workspace()
    writeHiltonIdentity(root, { provenance: 'borrowed', borrowedFrom: 'BCDA-7633' })
    const markdown = artifactOnlyMarkdown()
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown })).not.toThrow()
  })

  it('rejects a Hilton vs BCDA-7633 reconstruction that claims provenance original', () => {
    const root = workspace()
    writeHiltonIdentity(root, { provenance: 'original', borrowedFrom: null })
    const markdown = artifactOnlyMarkdown()
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown }))
      .toThrow(/borrowed from BCDA-7633/)
  })

  it('rejects reproduced-confirmed nearby-split for a BCDA-11474-shaped Date-trend miss', () => {
    const root = workspace()
    writeHiltonIdentity(root, { provenance: 'borrowed', borrowedFrom: 'BCDA-7633' })
    writeJson(root, 'analysis/intake-decision.json', {
      mode: 'reproduce-and-diagnose',
      evidence: { configuration: [], mobile: [], web: ['ticket/description.md'] },
      rationale: 'No configuration or mobile evidence is present, so in-house reproduction and diagnosis are required.',
      ambiguity: [],
    })
    const ledger = writeReproduceChain(root, { equivalence: hiltonNearbySplit() })
    const markdown = reproduceMarkdown()
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger, markdown }))
      .toThrow(/reproduction-equivalence outcome must be equivalent for reproduced-confirmed/)
  })

  it('allows artifact-only v2 runs without reproduction-equivalence.json', () => {
    const root = workspace()
    writeRequiredBase(root)
    expect(existsSync(join(root, 'analysis', 'reproduction-equivalence.json'))).toBe(false)
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown: artifactOnlyMarkdown(),
    })).not.toThrow()
  })

  it('rejects artifact-only v2 11479-shaped split without a complaint lock', () => {
    const root = workspace()
    write11479Identity(root)
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown: artifactOnlyMarkdown(),
    })).toThrow(/complaint lock/)
  })

  it('rejects artifact-only v2 11479 lock when Investigation result does not restate lock.primary', () => {
    const root = workspace()
    write11479Identity(root, { withLock: true })
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown: artifactOnlyMarkdown(),
    })).toThrow(/Investigation result first paragraph must restate lock\.primary/)
  })

  it('publishes artifact-only v2 11479-shaped split when the lock resolves and Investigation result restates lock.primary', () => {
    const root = workspace()
    write11479Identity(root, { withLock: true })
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown: artifactOnlyMarkdownWithPrimary(),
    })).not.toThrow()
  })

  it('does not require Investigation result restatement for an init placeholder lock', () => {
    const root = workspace()
    writeRequiredBase(root)
    writeJson(root, 'analysis/complaint-lock.json', {
      schemaVersion: 1,
      primary: {
        surface: 'authoring',
        objectKind: 'unknown',
        objectId: null,
        symptom: 'Replace with the primary customer complaint.',
        evidence: [],
      },
      secondary: [],
    })
    expect(() => assertWorkflowArtifacts({
      analysisDir: join(root, 'analysis'), ledger: v2Ledger(), markdown: artifactOnlyMarkdown(),
    })).not.toThrow()
  })

  it('rejects reproduced-confirmed 11479 consumption/field-group against an authoring/grid contract', () => {
    const root = workspace()
    write11479Identity(root, { withLock: true })
    writeJson(root, 'analysis/intake-decision.json', {
      mode: 'reproduce-and-diagnose',
      evidence: { configuration: [], mobile: [], web: ['ticket/description.md'] },
      rationale: 'No configuration or mobile evidence is present, so in-house reproduction and diagnosis are required.',
      ambiguity: [],
    })
    const ledger = writeReproduceChain(root, { equivalence: nearbySplit11479() })
    const markdown = reproduceMarkdown({
      result: '**Result:** The customer complaint is the Transaction Conditions authoring editor on a transactional grid: Required Filter On lists only Advanced Expression; Disable lists grid columns.',
    })
    expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'), ledger, markdown }))
      .toThrow(/reproduction-equivalence outcome must be equivalent/)
  })
})

function artifactOnlyMarkdown() {
  return `## In-house reproduction decision\n\nSkipped for configuration evidence.\n\n## Recommended ownership\n\n${renderRecommendedOwnership(routing())}\n\n## Recommended next engineering checks\n\n1. Request logs.`
}

function artifactOnlyMarkdownWithPrimary() {
  return [
    '## Investigation result',
    '',
    '**Result:** The customer complaint is the Transaction Conditions authoring editor on a transactional grid: Required Filter On lists only Advanced Expression; Disable lists grid columns.',
    '',
    artifactOnlyMarkdown(),
  ].join('\n')
}

function writeHiltonIdentity(root, reconstructionProvenance) {
  writeRequiredBase(root)
  const documentId = '29326FC6470B8E46B61F13BAB91D5A07'
  const relatedKey = 'BCDA-7633'
  const contract = {
    ...complaintContract(),
    vizType: { statement: 'Iconic KPI with Date trend', evidence: ['ticket/description.md'] },
    slots: {
      metrics: ['Cost', 'Profit'], breakBy: [], trend: ['Date'],
      evidence: ['ticket/description.md'],
    },
    customerSymptom: {
      kind: 'target-opens-empty',
      statement: 'Information window opens with no data',
      evidence: ['ticket/description.md'],
    },
    surface: {
      kind: 'consumption',
      statement: 'Presentation-mode information window',
      evidence: ['ticket/description.md'],
    },
    objectKind: {
      kind: 'visualization',
      statement: 'Iconic KPI visualization',
      evidence: ['ticket/description.md'],
    },
  }
  const reconstruction = {
    summary: `TSE reconstruction of a metric-only KPI using documentID=${documentId}`,
    ...reconstructionProvenance,
    vizType: { statement: 'metric-only KPI' },
    slots: { metrics: ['Cost', 'Profit'], breakBy: [], trend: [] },
    customerSymptom: { kind: 'target-does-not-open' },
    surface: { kind: 'consumption' },
    objectKind: { kind: 'visualization' },
    evidence: ['ticket/description.md'],
  }
  writeJson(root, 'ticket/jira.json', {
    key: 'BCDA-11474',
    fields: {
      attachment: [],
      description: `See ${relatedKey} documentID=${documentId}`,
    },
  })
  mkdirSync(join(root, 'ticket', 'related'), { recursive: true })
  mkdirSync(join(root, 'ticket', 'related-objects'), { recursive: true })
  writeJson(root, `ticket/related/${relatedKey}.json`, {
    key: relatedKey,
    summary: 'Metric-only KPI information window never opens',
    descriptionText: `documentID=${documentId}`,
  })
  writeJson(root, `ticket/related-objects/${documentId}.json`, {
    id: documentId,
    source: `related ${relatedKey}`,
    summary: 'Metric-only KPI document',
    descriptionText: `documentID=${documentId}`,
  })
  writeJson(root, 'analysis/complaint-contract.json', contract)
  writeJson(root, 'analysis/evidence-layers.json', {
    schemaVersion: 1,
    layers: {
      originalComplaint: {
        summary: 'Hilton Iconic KPI with Date trend opens an empty information window',
        evidence: ['ticket/description.md'],
      },
      attachments: {
        summary: 'No Jira attachments were present on the ticket',
        evidence: [],
      },
      reconstruction,
      relatedTickets: { keys: [relatedKey], evidence: [`ticket/related/${relatedKey}.json`] },
    },
    conflicts: deriveConflicts({ contract, reconstruction }),
  })
}

function resolving11479Lock() {
  return {
    schemaVersion: 1,
    primary: {
      surface: 'authoring',
      objectKind: 'grid',
      objectId: null,
      symptom: 'Required Filter On lists only Advanced Expression; Disable lists grid columns',
      evidence: ['ticket/description.md'],
    },
    secondary: [{
      surface: 'consumption',
      objectKind: 'field-group',
      objectId: TSE_DOCUMENT_ID,
      symptom: 'Submit highlights the whole Approval Comments column',
      evidence: ['ticket/description.md'],
    }],
  }
}

function write11479Identity(root, { withLock = false } = {}) {
  writeRequiredBase(root)
  writeFileSync(join(root, 'ticket', 'description.md'), FIXTURE_11479)
  writeJson(root, 'ticket/jira.json', {
    key: 'BCDA-11479',
    fields: {
      attachment: [],
      summary: 'Transaction condition editor does not list grid columns for the Required action',
      description: FIXTURE_11479,
    },
  })
  mkdirSync(join(root, 'ticket', 'related-objects'), { recursive: true })
  writeJson(root, `ticket/related-objects/${TSE_DOCUMENT_ID}.json`, {
    id: TSE_DOCUMENT_ID,
    source: 'TSE Steps to Reproduce',
    summary: '03. Approval Screen V1',
    descriptionText: `documentID=${TSE_DOCUMENT_ID}`,
  })
  const contract = {
    ...complaintContract(),
    vizType: { statement: 'Transactional grid in the Transaction Conditions editor', evidence: ['ticket/description.md'] },
    slots: { metrics: [], breakBy: [], trend: [], evidence: ['ticket/description.md'] },
    filtersAndParameters: {
      statement: 'Required Filter On lists only Advanced Expression; Disable lists grid columns',
      evidence: ['ticket/description.md'],
    },
    target: {
      kind: 'transaction-conditions-editor',
      statement: 'Transaction Conditions configuration editor',
      evidence: ['ticket/description.md'],
    },
    customerSymptom: {
      kind: 'wrong-data',
      statement: 'Required Filter On lists only Advanced Expression; Disable lists grid columns',
      evidence: ['ticket/description.md'],
    },
    surface: {
      kind: 'authoring',
      statement: 'Transaction Conditions configuration editor',
      evidence: ['ticket/description.md'],
    },
    objectKind: {
      kind: 'grid',
      statement: 'Transactional grid with Audit Number through Approval Status columns',
      evidence: ['ticket/description.md'],
    },
  }
  writeJson(root, 'analysis/complaint-contract.json', contract)
  writeJson(root, 'analysis/evidence-layers.json', matchingLayers(contract))
  if (withLock) writeJson(root, 'analysis/complaint-lock.json', resolving11479Lock())
}
