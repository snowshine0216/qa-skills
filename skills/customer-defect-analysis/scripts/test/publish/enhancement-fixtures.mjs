import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decideIntakeMode } from '../../lib/intake/mode-routing.mjs'
import { deriveConflicts } from '../../lib/intake/evidence-layers.mjs'
import { renderRecommendedOwnership } from '../../lib/routing/team-routing.mjs'
import { artifactOnlyCommentDraft } from '../draft/comment-draft.mjs'

export function enhancementWorkspace() {
  const root = mkdtempSync(join(tmpdir(), 'bi-enhancement-publish-'))
  const analysisDir = join(root, 'analysis')
  mkdirSync(analysisDir)
  mkdirSync(join(root, 'ticket'))
  const json = (path, value) => writeFileSync(join(root, path), JSON.stringify(value))
  const scopeAssessment = { verdict: 'needs-scope-review', reason: 'Missing confirmed ownership',
    evidenceRefs: [], sourceRevision: 'rev1', policyVersion: 'customer-bi-live-v1', managedProject: null }
  const snapshot = { key: 'BI-1421', fields: { project: { key: 'BI' }, issuetype: { name: 'Story' },
    attachment: [], summary: 'Grouped visualizations enhancement',
    description: 'Customer requests grouped visualizations in Google Sheets add-in' }, scopeAssessment }
  json('ticket/jira.json', snapshot)
  const evidence = ['ticket/jira.json']
  const { contract, layers } = complaintArtifacts(snapshot)
  json('analysis/complaint-contract.json', contract)
  json('analysis/evidence-layers.json', layers)
  json('analysis/attachment-review.json', { rows: [] })
  json('analysis/intake-decision.json', decideIntakeMode({ signals: { web: evidence }, issue: snapshot }))
  const routing = { recommendedTeam: 'Needs scope review', reason: 'No confirmed owner in captured Jira evidence',
    evidence, confidence: 'low', alternatives: [], currentAssignee: 'Unassigned' }
  json('analysis/team-routing.json', routing)
  const ledger = JSON.parse(readFileSync(new URL('../../../templates/causation.v2.json', import.meta.url)))
  ledger.observedFacts = [{ id: 'request', statement: 'Customer requests grouped visualizations', evidence }]
  const markdown = artifactOnlyCommentDraft(ledger, {
    result: 'BI-1421 Story · Customer enhancement. needs-scope-review: Missing confirmed ownership. This is not a proven regression.',
    environment: 'Captured Jira request reviewed; no environment login was used.',
    decision: 'Skipped for customer enhancement artifact review; technical investigation is not started.',
    actualResult: 'Customer requested grouping.', expectedResult: 'Requested capability needs contract review.',
    control: 'No behavior comparison is claimed.', ownership: renderRecommendedOwnership(routing),
  })
  json('analysis/causation.json', ledger)
  writeFileSync(join(analysisDir, 'jira-comment.md'), markdown)
  return { root, analysisDir, ledger, markdown, snapshot, json,
    findingsPath: join(analysisDir, 'jira-comment.md'), causationPath: join(analysisDir, 'causation.json') }
}

function complaintArtifacts(snapshot) {
  const evidence = ['ticket/jira.json']
  const statement = (text) => ({ statement: text, evidence })
  const contract = { schemaVersion: 2, vizType: statement('Grouped visualizations in the Google Sheets add-in'),
    slots: { metrics: [], breakBy: [], trend: [], evidence },
    filtersAndParameters: statement('Customer requests visualization grouping'),
    target: { kind: 'other', ...statement('Google Sheets add-in grouping') },
    customerSymptom: { kind: 'other', ...statement('Request for a new grouping capability') },
    surface: { kind: 'authoring', ...statement('Google Sheets add-in') },
    objectKind: { kind: 'visualization', ...statement('Grouped visualizations') } }
  const reconstruction = { summary: 'Customer grouping request reviewed from original ticket',
    provenance: 'original', borrowedFrom: null, vizType: { statement: contract.vizType.statement },
    slots: { metrics: [], breakBy: [], trend: [] }, customerSymptom: { kind: 'other' },
    surface: { kind: 'authoring' }, objectKind: { kind: 'visualization' }, evidence }
  const layers = { schemaVersion: 1, layers: {
    originalComplaint: { summary: snapshot.fields.description, evidence },
    attachments: { summary: 'No attachments in captured Jira issue', evidence: [] },
    reconstruction, relatedTickets: { keys: [], evidence: [] } },
    conflicts: deriveConflicts({ contract, reconstruction }) }
  return { contract, layers }
}
