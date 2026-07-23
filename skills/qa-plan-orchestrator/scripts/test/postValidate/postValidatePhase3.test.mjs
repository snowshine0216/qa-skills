// Mirrored leaf test for scripts/lib/postValidate/postValidatePhase3.mjs.
// postValidatePhase3 is the coverage-ledger gate between phase3 and phase4a
// — this drives the real exported function against a ledger with no
// `## Scenario Mapping Table` section at all (neither rows nor an explicit
// "none" marker), which validateCoverageLedger must reject.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { postValidatePhase3, isPhase3ResumeAfterDispatch } from '../../lib/postValidate/postValidatePhase3.mjs'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'

async function buildFixture(featureId, ledgerContent) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase3-ledger-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.md`), ledgerContent)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  return runDir
}

describe('postValidatePhase3 — coverage ledger shape is wired to a real halt', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('halts when the ledger has no Scenario Mapping Table section and no explicit none marker', async () => {
    const featureId = 'TEST-3-LEDGER-EMPTY'
    runDir = await buildFixture(featureId, '# Coverage Ledger\n\nnothing here\n')

    let caught = null
    try {
      await postValidatePhase3(featureId, runDir, await loadState(featureId, runDir))
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase3 must reject a ledger with no mapping table and no none marker').not.toBeNull()
    expect(caught.message).toContain('coverage ledger validation failed')
    expect(caught.message).toContain('## Scenario Mapping Table must contain scenario rows or an explicit none marker')
  })
})

// Task 3: the phase-3 risk gate. A run whose GitHub traceability artifact
// carries change rows MUST emit aligned risk_vectors[] in the ledger JSON;
// rows are validated (P0/P1 interaction shape, frozen-evidence reference
// resolution, change mapping/disposition) and failures BLOCK the phase.
// Legacy runs (no ledger JSON risk machinery, no traceability rows) pass
// through unchanged.
const VALID_MD_LEDGER = `# Coverage Ledger

## Scenario Mapping Table
| scenario id | mapped candidate | mapped capability | recommended section | priority |
| --- | --- | --- | --- | --- |
| S1 | C1 | Folder browsing | Happy path | P1 |

## Coverage Distribution Summary
- candidate_count: 1

## Explicit Exclusions
- none

## Change Impact Inventory
| change_id | origin | component | shared_consumers | mapped_risk_ids | disposition |
| --- | --- | --- | --- | --- | --- |
| PR-1234 | github | folder tree | — | RISK-1 | — |

## Risk Interaction Matrix
| display_id | kind | priority | transitions | oracle |
| --- | --- | --- | --- | --- |
| RISK-1 | state-transition | P0 | switch folder in popup tree | no application error and new folder contents render |
`

const TRACEABILITY_MD = `## GitHub Traceability

| change_id | source | component | changed_condition | shared_consumers | state_transition | boundary | surfaces | regression_oracle |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PR-1234 | pull_request | folder tree | search filter short-circuits on folder switch | — | search active -> folder switched | — | Library-Report | Assert new folder contents render |
`

const RISK_ROW = {
  display_id: 'RISK-1',
  kind: 'state-transition',
  priority: 'P0',
  source_refs: ['jira_related_issues_RISKGATE.md#RISKGATE-2'],
  preconditions: ['search results are active'],
  transitions: ['switch folder in popup tree'],
  boundaries: ['rapid repeat'],
  oracle: 'no application error and new folder contents render',
  coordinates: ['Library-Report/authoring'],
  fixture_capabilities: [],
  change_ids: ['PR-1234'],
  evidence_status: 'available',
}

async function buildRiskGateFixture(featureId, { ledgerJson, traceability = TRACEABILITY_MD } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase3-riskgate-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.md`), VALID_MD_LEDGER)
  writeFileSync(join(runDir, 'context', `jira_related_issues_${featureId}.md`), '## Open Defects\n\n### RISKGATE-2 — folder switch defect (Open, QA)\n')
  if (traceability != null) {
    writeFileSync(join(runDir, 'context', `github_traceability_${featureId}.md`), traceability)
  }
  if (ledgerJson != null) {
    writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.json`), JSON.stringify(ledgerJson, null, 2))
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  return runDir
}

async function runPostValidate(featureId, runDir) {
  try {
    await postValidatePhase3(featureId, runDir, await loadState(featureId, runDir))
    return null
  } catch (err) {
    return err
  }
}

describe('postValidatePhase3 — risk-vector gate (Task 3, blocking)', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('halts when github traceability has change rows but the ledger JSON has no risk_vectors[]', async () => {
    const featureId = 'RISKGATE'
    runDir = await buildRiskGateFixture(featureId, { ledgerJson: { feature_id: featureId, candidates: [] } })
    const caught = await runPostValidate(featureId, runDir)
    expect(caught, 'missing risk_vectors with live traceability rows must block').not.toBeNull()
    expect(caught.message).toContain('risk_vectors')
  })

  it('halts on a P0 risk vector with no transition (interaction shape is mandatory)', async () => {
    const featureId = 'RISKGATE'
    runDir = await buildRiskGateFixture(featureId, {
      ledgerJson: { feature_id: featureId, candidates: [], risk_vectors: [{ ...RISK_ROW, transitions: [] }] },
    })
    const caught = await runPostValidate(featureId, runDir)
    expect(caught).not.toBeNull()
    expect(caught.message).toMatch(/transition/i)
  })

  it('halts on a source_ref that does not resolve against the frozen evidence inventory', async () => {
    const featureId = 'RISKGATE'
    runDir = await buildRiskGateFixture(featureId, {
      ledgerJson: {
        feature_id: featureId,
        candidates: [],
        risk_vectors: [{ ...RISK_ROW, source_refs: ['confluence_design_RISKGATE.md#S9'] }],
      },
    })
    const caught = await runPostValidate(featureId, runDir)
    expect(caught).not.toBeNull()
    expect(caught.message).toMatch(/source_ref/)
  })

  it('halts on a github change row with neither a mapped risk nor an evidence-backed non-risk disposition', async () => {
    const featureId = 'RISKGATE'
    runDir = await buildRiskGateFixture(featureId, {
      ledgerJson: { feature_id: featureId, candidates: [], risk_vectors: [{ ...RISK_ROW, change_ids: [] }] },
    })
    const caught = await runPostValidate(featureId, runDir)
    expect(caught).not.toBeNull()
    expect(caught.message).toContain('PR-1234')
  })

  it('halts when risk vectors are present but the Markdown ledger lacks the two risk sections', async () => {
    const featureId = 'RISKGATE'
    runDir = await buildRiskGateFixture(featureId, {
      ledgerJson: { feature_id: featureId, candidates: [], risk_vectors: [RISK_ROW] },
    })
    // Overwrite the MD ledger with one that has no risk sections.
    writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.md`), VALID_MD_LEDGER.split('\n## Change Impact Inventory')[0] + '\n')
    const caught = await runPostValidate(featureId, runDir)
    expect(caught).not.toBeNull()
    expect(caught.message).toMatch(/Change Impact Inventory|Risk Interaction Matrix/)
  })

  it('canonicalizes agent-written ids on success and persists id_migrations for refined transitions', async () => {
    const featureId = 'RISKGATE'
    runDir = await buildRiskGateFixture(featureId, {
      ledgerJson: { feature_id: featureId, candidates: [], risk_vectors: [{ ...RISK_ROW, id: 'risk_0badc0de' }] },
    })
    const caught = await runPostValidate(featureId, runDir)
    expect(caught, caught ? caught.message : '').toBeNull()
    const written = JSON.parse(readFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.json`), 'utf8'))
    expect(written.risk_vectors[0].id).toMatch(/^risk_[0-9a-f]{8}$/)
    expect(written.risk_vectors[0].id).not.toBe('risk_0badc0de')
    expect(written.id_migrations).toEqual([
      expect.objectContaining({ from_id: 'risk_0badc0de', to_id: written.risk_vectors[0].id }),
    ])
  })

  it('stays inert for a legacy run (no traceability rows, no ledger-JSON risk machinery)', async () => {
    const featureId = 'RISKGATE'
    runDir = await buildRiskGateFixture(featureId, { ledgerJson: null, traceability: null })
    const caught = await runPostValidate(featureId, runDir)
    expect(caught, caught ? caught.message : '').toBeNull()
  })
})

describe('isPhase3ResumeAfterDispatch', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('is false when phase3_output.md has not been written yet', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'phase3-resume-'))
    await expect(isPhase3ResumeAfterDispatch(runDir)).resolves.toBe(false)
  })

  it('is true once the subagent output marker file exists', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'phase3-resume-'))
    writeFileSync(join(runDir, 'phase3_output.md'), 'phase3 complete\n')
    await expect(isPhase3ResumeAfterDispatch(runDir)).resolves.toBe(true)
  })
})
