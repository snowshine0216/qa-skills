import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { baseLedger } from '../causation/fixtures.mjs'
import { reproducedCommentDraft } from '../draft/comment-draft.mjs'
import { buildObjectSelection } from '../../lib/reproduction/object-selection.mjs'
import { renderDeploymentLineage } from '../../lib/diagnosis/deployment-lineage.mjs'
import { renderCodePathFindings } from '../../lib/diagnosis/smoking-gun.mjs'
import { renderRecommendedOwnership } from '../../lib/routing/team-routing.mjs'

function writeJson(root, path, value) {
  const file = join(root, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(value))
}
export function writeReproduceWorkspace(root) {
  for (const path of ['requirements/supported-behavior.md', 'inhouse/repro.png', 'src/guard.ts', 'analysis/git-blame-guard.txt']) {
    const file = join(root, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, 'sanitized fixture evidence')
  }
  const data = fixtureData()
  mkdirSync(join(root, 'ticket'), { recursive: true })
  writeIdentity(root, data)
  writeSelection(root, data)
  writeRuntime(root, data)
  writeDraft(root, data)
  return root
}
function fixtureContract() {
  const contract = {
    schemaVersion: 2,
    vizType: { statement: 'Grid visualization with metrics', evidence: ['ticket/description.md'] },
    slots: { metrics: ['Revenue'], breakBy: [], trend: [], evidence: ['ticket/description.md'] },
    filtersAndParameters: {
      statement: 'No additional filters recorded in the description', evidence: ['ticket/description.md'],
    },
    target: {
      kind: 'information-window', statement: 'Information window for the grid visualization',
      evidence: ['ticket/description.md'],
    },
    customerSymptom: {
      kind: 'target-opens-empty', statement: 'Information window opens with no data',
      evidence: ['ticket/description.md'],
    },
    surface: { kind: 'consumption', statement: 'Presentation-mode grid visualization', evidence: ['ticket/description.md'] },
    objectKind: { kind: 'visualization', statement: 'Grid visualization', evidence: ['ticket/description.md'] },
  }
  const reconstruction = {
    summary: 'Reconstruction follows the original complaint description',
    provenance: 'original', borrowedFrom: null,
    vizType: { statement: contract.vizType.statement },
    slots: { metrics: ['Revenue'], breakBy: [], trend: [] },
    customerSymptom: { kind: 'target-opens-empty' },
    surface: { kind: 'consumption' }, objectKind: { kind: 'visualization' },
    evidence: ['ticket/description.md'],
  }
  return { contract, reconstruction }
}

function fixtureData() {
  const route = {
    recommendedTeam: 'Visualization Engineering',
    reason: 'CODEOWNERS names the affected path.',
    evidence: ['analysis/ownership.md'], confidence: 'high', alternatives: [], currentAssignee: 'Triage',
  }
  const layerEvidence = {
    runtimeEvidence: ['analysis/network/captures.json', 'analysis/console/events.json'],
    discriminatingEvidence: ['analysis/client-control.md'],
    clientFailureEvidence: ['analysis/console/events.json'],
  }
  const ledger = {
    ...baseLedger({
      observedFacts: [{ id: 'fact-1', statement: 'The Revenue information window opens empty.', evidence: ['inhouse/repro.png'] }],
      mechanismChain: [
        { stage: 'trigger', statement: 'The user opens the selected Revenue row information window.', evidence: ['inhouse/repro.png'] },
        { stage: 'guard-business-logic', statement: 'The selected-row guard blocks binding the row data.', evidence: ['src/guard.ts:10'] },
      ],
    }), schemaVersion: 2, failureLayer: 'frontend-client', failureLayerEvidence: layerEvidence,
  }
  const smokingGun = {
    status: 'located', repository: 'library', path: 'widgets/InfoWindow.js', symbol: 'bindSelectedRow',
    locator: 'analysis/info-window-path.txt', liveInput: 'selected Revenue row with ID 101',
    observedOutput: 'empty information window', expectedOutput: 'information window with selected Revenue row',
    seNextCheck: 'Trace selected-row binding through the supported method and final window data rendering.',
    evidence: ['analysis/info-window-path.txt'],
  }
  const lineage = {
    status: 'located', libraryVersion: '11.6.0700.00397J', iServerVersion: '11.6.0700.00500',
    librarySource: 'api-status', iServerSource: 'api-status', evidence: ['analysis/library-status.json'],
  }
  return { route, layerEvidence, ledger, smokingGun, lineage, ...fixtureContract() }
}

function writeIdentity(root, { smokingGun, contract, reconstruction }) {
  writeFileSync(join(root, 'analysis', 'ownership.md'), 'captured ownership evidence')
  writeFileSync(join(root, smokingGun.locator), 'The selected-row guard returns false; bindSelectedRow leaves the information window empty')
  writeFileSync(join(root, 'analysis', 'client-control.md'), 'With the same row and request payload, enabling row binding populates the information window.')
  writeJson(root, 'ticket/jira.json', { fields: { attachment: [] } })
  writeFileSync(join(root, 'ticket', 'description.md'), 'captured intake evidence')
  writeJson(root, 'analysis/attachment-review.json', { rows: [] })
  writeJson(root, 'analysis/complaint-contract.json', contract)
  writeJson(root, 'analysis/evidence-layers.json', {
    schemaVersion: 1,
    layers: {
      originalComplaint: { summary: 'Customer reported an empty information window', evidence: ['ticket/description.md'] },
      attachments: { summary: 'No Jira attachments were present on the ticket', evidence: [] },
      reconstruction, relatedTickets: { keys: [], evidence: [] },
    },
    conflicts: [],
  })
  writeJson(root, 'analysis/reproduction-equivalence.json', {
    schemaVersion: 2, comparedTo: 'customer-complaint-contract', outcome: 'equivalent',
    dimensions: [
      ['vizType', contract.vizType.statement],
      ['slots', 'Revenue with no trend'],
      ['filtersAndParameters', contract.filtersAndParameters.statement],
      ['target', contract.target.statement],
      ['customerSymptom', contract.customerSymptom.statement],
      ['surface', contract.surface.statement],
      ['objectKind', contract.objectKind.statement],
    ].map(([id, observed]) => ({ id, loadBearing: true, verdict: 'match', observed, evidence: ['inhouse/repro.png'] })),
  })
}

function writeSelection(root, { route }) {
  writeJson(root, 'analysis/intake-decision.json', {
    mode: 'reproduce-and-diagnose',
    evidence: { configuration: [], mobile: [], web: ['ticket/description.md'] },
    rationale: 'No configuration or mobile evidence is present, so in-house reproduction and diagnosis are required.',
    ambiguity: [],
  })
  writeJson(root, 'analysis/team-routing.json', route)
  writeJson(root, 'analysis/object-selection.json', {
    envId: 'tec-l-1183620', inventoryQuery: {
      command: 'strategy-object-inventory query', envId: 'tec-l-1183620', terms: ['revenue'],
      type: null, feature: null, limit: 20,
    },
    ...buildObjectSelection({
      candidates: [{ name: 'Revenue dossier', object_type: 'dossier', capabilities: ['filter'] }],
      criteria: { keywords: 'revenue', requiredCapabilities: ['filter'] },
      adequacyRationale: {
        statement: 'The reusable Revenue dossier has the required revenue match and filter capability.',
        evidence: ['ticket/description.md'],
      },
    }),
  })
}

function writeRuntime(root, { layerEvidence }) {
  const action = { id: 'repro-1', startedAt: 10, completedAt: 20 }
  writeJson(root, 'analysis/runtime-evidence.json', {
    valid: true, hooksInstalledAt: 1, action,
    network: [{ actionId: 'repro-1', timestamp: 12, method: 'GET', url: '/api/repro', status: 200 }],
    consoleEvents: [{ actionId: 'repro-1', timestamp: 13, level: 'error', message: 'render', source: {}, stack: null }],
    networkArtifact: 'analysis/network/captures.json', consoleArtifact: 'analysis/console/events.json',
  })
  writeJson(root, 'analysis/network/captures.json', [{ actionId: 'repro-1', timestamp: 12, method: 'GET', url: '/api/repro', status: 200 }])
  writeJson(root, 'analysis/console/events.json', [{ actionId: 'repro-1', timestamp: 13, level: 'error', message: 'render', source: {}, stack: null }])
  writeJson(root, 'analysis/failure-layer.json', {
    failureLayer: 'frontend-client', serverContractSatisfied: true,
    runtimeEvidence: layerEvidence.runtimeEvidence,
    discriminatingEvidence: layerEvidence.discriminatingEvidence,
    clientFailureEvidence: layerEvidence.clientFailureEvidence,
  })
  writeJson(root, 'analysis/repro-status.json', {
    inhouseStatus: 'reproduced-confirmed',
    logins: [{
      env: 'inhouse',
      url: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary',
      project: 'MicroStrategy Tutorial',
      user: 'mstr1',
    }],
  })
}

function writeDraft(root, { route, ledger, smokingGun, lineage }) {
  writeJson(root, 'analysis/smoking-gun.json', smokingGun)
  writeJson(root, 'analysis/library-status.json', {
    webVersion: lineage.libraryVersion, iServerVersion: lineage.iServerVersion,
  })
  writeJson(root, 'analysis/deployment-lineage.json', lineage)
  writeJson(root, 'analysis/causation.json', ledger)
  writeFileSync(join(root, 'analysis', 'jira-comment.md'), reproducedCommentDraft(ledger, {
    ownership: renderRecommendedOwnership(route),
    codePath: renderCodePathFindings(smokingGun),
    lineage: renderDeploymentLineage(lineage),
    nextChecks: smokingGun.seNextCheck,
  }))
}
