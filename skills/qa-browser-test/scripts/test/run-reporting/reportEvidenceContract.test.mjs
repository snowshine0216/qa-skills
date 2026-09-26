import { describe, expect, it } from 'vitest'
import { buildFinalReportPrompt } from '../../lib/run-reporting/finalReportBuilder.mjs'
import { buildReproManifest, buildSidecar } from '../../lib/run-reporting/reproReportBuilder.mjs'
import {
  formatReportEvidenceContract,
  reportEvidenceContract,
} from '../../lib/run-reporting/reportEvidenceContract.mjs'

const buildFinalPrompt = () => buildFinalReportPrompt({
  runId: 'REPORT-EVIDENCE',
  runDir: '/runs/report-evidence',
  summary: { total: 2, pass: 0, fail: 1, blocked: 1 },
  scenarioResults: [],
  outputFile: '/runs/report-evidence/final_report.md',
  strategyTestRunDir: '/runs/strategy-test',
})

const buildMinimalSidecar = () => buildSidecar({
  runId: 'REPORT-EVIDENCE',
  env: { url: 'https://library.example.test', user: 'qa' },
  taskScenarios: [
    { id: 'scenario-a', status: 'fail' },
    { id: 'scenario-b', status: 'blocked' },
  ],
  parsedById: new Map([
    ['scenario-a', { title: 'Observed failure A', priority: 'P1', steps: [], uses: [] }],
    ['scenario-b', { title: 'Observed failure B', priority: 'P2', steps: [], uses: [] }],
  ]),
  resultsById: new Map([
    ['scenario-a', { errors: [{ code: 'OPERATION_ABSENT' }] }],
    ['scenario-b', { errors: [{ code: 'DEPENDENCY_BLOCKED' }] }],
  ]),
  objects: {},
  attemptsDirsById: new Map(),
})

describe('qa-report-evidence/v1', () => {
  it('final and repro dispatch share evidence authority while preserving admitted sidecar scope', () => {
    const contractBlock = formatReportEvidenceContract(reportEvidenceContract)
    const finalContractBlock = formatReportEvidenceContract(reportEvidenceContract, {
      includeFinalReportFormat: true,
    })
    const reproContractBlock = formatReportEvidenceContract(reportEvidenceContract, {
      includeReproDossierRules: true,
    })
    const finalPrompt = buildFinalPrompt()
    const reproTask = buildReproManifest({
      runDir: '/runs/report-evidence',
      sidecarPath: '/runs/report-evidence/reverification_data.json',
    }).requests[0].dispatch.args.task

    expect(finalPrompt).toContain(finalContractBlock)
    expect(reproTask).toContain(reproContractBlock)
    expect(finalContractBlock).toContain('Cause status: unknown | suspected | established')
    expect(finalContractBlock).toContain('Causal evidence: <admitted evidence locators, or none>')
    expect(finalContractBlock).toContain('Unverified variants: <IDs or none supported by evidence>')
    expect(contractBlock).toContain('the admitted sidecar wins')
    expect(contractBlock).toContain('fall back to admitted sidecar codes')
    expect(contractBlock).not.toContain('Each final-report finding')
    expect(reproTask).not.toContain('**Finding: <observed failure> (<scenario IDs>)**')
    expect(finalContractBlock).toContain('write exactly `Causal evidence: none`')
    expect(finalContractBlock).toContain('finding or reproduction evidence, not causal evidence')
    expect(finalContractBlock).toContain('Preserve and cite admitted discriminating evidence for an established cause')
    expect(finalContractBlock).toContain('Copy every admitted screenshot or evidence locator byte-for-byte')
    expect(finalContractBlock).toContain('Do not normalize, shorten, rebase, or fabricate an alternate path')
    expect(contractBlock).not.toContain('write exactly `Causal evidence: none`')
    expect(reproTask).not.toContain('write exactly `Causal evidence: none`')
    expect(contractBlock).toContain('`steps_pass` is a passed-step count, never an executed-step count')
    expect(contractBlock).toContain('Name a completed check only when an admitted `checks[]` or `verification[]` entry records it')
    expect(contractBlock).toContain('Group related observed symptom variants into one finding family even when cause is unknown')
    expect(contractBlock).toContain('Compute Unverified variants across all admitted evidence for the related run/finding family')
    expect(contractBlock).toContain('A directly verified scenario is excluded from that set while an untested related variant remains unverified even if output clusters split')
    expect(contractBlock).toContain('A finding or cluster row may aggregate distinct scenario-specific proposed retests')
    expect(reproTask).toContain('Each scenario dossier repeats only its own proposal, never the full aggregated cluster proposal')
    expect(reproTask).toContain('Never reuse another scenario\'s expected value, data, object, configuration, or history')
    expect(reproTask).not.toContain('When the current sidecar lacks a value, state the missing value as unknown')
    expect(reproTask).not.toContain('If the current scenario lacks a value, state it as unknown')
    expect(reproTask).toContain('If neither admissible same-scenario source supplies a coordinate, state it as unknown and request a scenario-specific check; sidecar wins conflicts')
    expect(reproTask).toContain('Before writing dossiers, determine each related finding-family\'s Unverified variants cell')
    expect(reproTask).toContain('Copy that exact cell verbatim into every relevant dossier')
    expect(reproTask).toContain('Do not recompute, invert, or rewrite the cell per dossier')
    expect(reproTask).toContain('Object/data; Action; Permissions/flags; Relevant history; Named check')
    expect(reproTask).toContain('Use only this scenario\'s admitted final-report or sidecar values')
    expect(reproTask).toContain('Coordinate source precedence: sidecar wins status, checks, scope, and every coordinate it supplies')
    expect(reproTask).toContain('Current-scenario admitted final-report text may supplement only a missing, nonconflicting coordinate when cited')
    expect(reproTask).toContain('On conflict, keep the sidecar value and state the discrepancy')
    expect(reproTask).toContain('Choose exactly one scenario-specific proposed retest')
    expect(reproTask).toContain('Copy identical proposal text into both **Re-verify** and Reverification scope `Proposed:`')
    expect(reproTask).toContain('label it `dossier-only recommendation` in both places')
    expect(reproTask).toContain('Before writing the cluster table, aggregate every included scenario\'s admitted sidecar `checks[]`')
    expect(reproTask).not.toContain('`checks[]` or verification entries')
    expect(reproTask).toContain('Do not promote final_report.md Verification Detail into completed scope')
    expect(reproTask).toContain('Completed: <scenario ID + check ID/action + status entries, or none>')
    expect(reproTask).toContain('The cluster row must not omit any completed check shown in one of its dossiers')
    expect(reproTask).toContain('Then render `Proposed:` with scenario-specific recommendations')
    expect(reproTask).toContain('Screenshot and evidence paths are sidecar-only')
    expect(reproTask).toContain('Do not copy a path from final_report.md when it is absent from sidecar `evidence.key` and `evidence.galleryDir`')
    expect(finalPrompt).not.toContain('Coordinate source precedence:')
    expect(finalPrompt).not.toContain('Before writing the cluster table, aggregate every included scenario\'s admitted sidecar `checks[]`')
    expect(finalPrompt).toContain('If the current scenario lacks a value, state it as unknown and request a scenario-specific check')
    expect(finalPrompt).not.toContain('Copy that exact cell verbatim into every relevant dossier')
    expect(reproTask).toContain('preserve its overall failed status and do not infer sibling closure')
    expect(reproTask).toContain('reported/observed failure; reproducibility not established')
    expect(reproTask).toContain('same-scenario failing retest')
    expect(reproTask).toContain('State a passing-check/FAIL-status discrepancy explicitly')
    expect(reproTask).toContain('Never transfer a check or retest result to another scenario')
    expect(reproTask).not.toContain('Keep siblings in Unverified variants unless')
    expect(reproTask).toContain('Include only IDs that lack direct admitted verification or cited load-bearing equivalence across that family')
    expect(finalPrompt).not.toContain('Keep siblings in Unverified variants unless')
    expect(finalPrompt).toContain('Compute Unverified variants across all admitted evidence for the related run/finding family')

    expect(buildMinimalSidecar()).toEqual({
      run_id: 'REPORT-EVIDENCE',
      environment: { url: 'https://library.example.test', user: 'qa', project_id: null },
      counts: { failed: 1, blocked: 1 },
      scenarios: [
        {
          scenario_id: 'scenario-a', title: 'Observed failure A', priority: 'P1', status: 'fail',
          steps_total: 0, steps_pass: 0, codes: ['OPERATION_ABSENT'], knowledge_required: '',
          env: { url: 'https://library.example.test', user: 'qa', project_id: null },
          uses: [], derived_objects: [], steps: [], expected: '',
          where_broke: [{ step: null, code: 'OPERATION_ABSENT', detail: '', message: '' }],
          no_structured_error: false, observations: [],
          evidence: { key: [], galleryDir: null }, checks: [],
        },
        {
          scenario_id: 'scenario-b', title: 'Observed failure B', priority: 'P2', status: 'blocked',
          steps_total: 0, steps_pass: 0, codes: ['DEPENDENCY_BLOCKED'], knowledge_required: '',
          env: { url: 'https://library.example.test', user: 'qa', project_id: null },
          uses: [], derived_objects: [], steps: [], expected: '',
          where_broke: [{ step: null, code: 'DEPENDENCY_BLOCKED', detail: '', message: '' }],
          no_structured_error: false, observations: [],
          evidence: { key: [], galleryDir: null }, checks: [],
        },
      ],
      test_objects: [],
    })
  })

  it('exposes one immutable contract with the canonical cause and scope fields', () => {
    expect(reportEvidenceContract).toMatchObject({
      schema: 'qa-report-evidence/v1',
      causeStatuses: ['unknown', 'suspected', 'established'],
      findingFields: [
        'Finding', 'Cause status', 'Cause assessment', 'Causal evidence',
        'Verification scope', 'Unverified variants',
      ],
    })
    expect(Object.isFrozen(reportEvidenceContract)).toBe(true)
    expect(Object.isFrozen(reportEvidenceContract.causeStatuses)).toBe(true)
    expect(Object.isFrozen(reportEvidenceContract.findingFields)).toBe(true)
  })

})
