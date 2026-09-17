import { describe, it, expect } from 'vitest'
import { liveProducerIdentityInput } from '../../lib/coverage-contract/producerAccount.mjs'
import { buildProducerIdentity, digestInstanceState } from '../../lib/coverage-contract/producerIdentity.mjs'
import { scenarioOutputBlock } from '../../lib/scenario-execution/scenarioOutputContract.mjs'
import { buildScenarioPrompt } from '../../lib/scenario-execution/scenarioRunner.mjs'
import { normalizeTiming } from '../../lib/unit-commit/normalizeTiming.mjs'
import { buildUnitMeta } from '../../lib/unit-commit/unitMetaBuilder.mjs'

const UNIT_ID = 'scenario-01--Library-Report--authoring'
const ERROR_CODES = ['OPERATION_ABSENT', 'PRODUCT_GAP']
const CLOCK_FIELDS = ['started_at', 'completed_at', 'agent_runtime']
const MISSING_CLOCKS = 'contract_violation_missing_executor_clocks'

const LIBRARY_REPORT_UNIT = {
  id: UNIT_ID,
  title: 'Library Report authoring',
  priority: 'P1',
  testable: true,
  depends_on: [],
  steps: [{ action: 'Open report', expected_result: 'Report opens' }],
  v3: { surface: 'Library-Report', mode: 'authoring' },
}

function renderContractPrompt() {
  const block = scenarioOutputBlock({
    scenarioId: UNIT_ID,
    outputDir: `/runs/R/scenarios/${UNIT_ID}`,
    errorCodes: ERROR_CODES,
    screenshotPathPrefix: `scenarios/${UNIT_ID}/screenshots`,
  })
  const spawn = buildScenarioPrompt(
    LIBRARY_REPORT_UNIT,
    { url: 'https://test.example.com/Library/', user: 'testuser', project: 'BCIN-2681' },
    '',
    true,
    '/runs/R',
    {
      strategyTestRunDir: '/runs/strategy/default',
      sessionName: 'qa-default',
      credentials: { path: '/fixture/repo/.env', defines: true },
    },
  )
  return { block, spawn }
}

function commitPathWithNullClocks() {
  const timing = normalizeTiming({
    startedAt: null,
    completedAt: null,
    orchestratorStartedAt: '2026-08-02T12:28:11.000Z',
    orchestratorCompletedAt: '2026-08-02T12:41:45.000Z',
  })
  const meta = buildUnitMeta({
    kind: 'scenario',
    unitId: UNIT_ID,
    agentName: undefined,
    agentRuntime: undefined,
    fallbackUsed: false,
    attempt: 1,
    result: { status: 'pass' },
    priorMeta: null,
    findings: { findingsBefore: 0, findingsAfter: 0, findingsCaptured: 0, findingsSynced: [] },
    screenshotsCount: 0,
    writtenAt: '2026-08-02T12:41:45.000Z',
    dispatchStartedAt: '2026-08-02T12:28:11.000Z',
    commitEndedAt: '2026-08-02T12:41:45.000Z',
  })
  return { timing, meta }
}

function projectsMissingClockCode(record) {
  return record.timing_contract_violation === MISSING_CLOCKS
    || JSON.stringify(record).includes(MISSING_CLOCKS)
}

describe('executor result contract (S3.1 / A8)', () => {
  it('executor prompt requires started_at completed_at agent_runtime', () => {
    const { block, spawn } = renderContractPrompt()
    for (const field of CLOCK_FIELDS) {
      expect(block, `output contract requires ${field}`).toMatch(new RegExp(`\`${field}\`[^\n]*REQUIRED|REQUIRED[^\n]*\`${field}\`|"${field}"`))
      expect(block).toContain(`"${field}"`)
      expect(spawn).toContain(`"${field}"`)
    }

    const { timing, meta } = commitPathWithNullClocks()
    expect(timing).toMatchObject({ timing_anomaly: true })
    expect(meta).toMatchObject({ timing_anomaly: true })
    expect(projectsMissingClockCode(timing)).toBe(true)
    expect(projectsMissingClockCode(meta)).toBe(true)
  })
})

describe('executor result contract (S3.2 / A9)', () => {
  it('executor prompt requires instance_state.savedOid and chips; digest non-null from that shape', () => {
    const { block, spawn } = renderContractPrompt()
    expect(block).toMatch(/`instance_state`/)
    expect(block).toContain('savedOid')
    expect(block).toContain('viewFilterChips')
    expect(block).toContain('"instance_state"')
    expect(spawn).toContain('"instance_state"')
    expect(spawn).toContain('savedOid')

    const arrayObservations = ['opened report', 'Keep Only Electronics']
    const fromState = buildProducerIdentity(liveProducerIdentityInput({
      result: {
        instance_state: {
          savedOid: '8D6C6BF04B9C4A1B9E2F3A4B5C6D7E8F',
          viewFilterChips: ['Electronics'],
        },
        observations: arrayObservations,
      },
    }))
    expect(fromState.instanceStateDigest).toEqual(expect.any(String))
    expect(fromState.instanceStateDigest).not.toBeNull()

    const fromArrayOnly = buildProducerIdentity(liveProducerIdentityInput({
      result: { observations: arrayObservations },
    }))
    expect(fromArrayOnly.instanceStateDigest).toBeNull()
  })
})

describe('executor result contract (S3.1 / savedName saveKind)', () => {
  it('executor prompt requires instance_state.savedName and saveKind beside savedOid', () => {
    const { block, spawn } = renderContractPrompt()
    expect(block).toContain('savedName')
    expect(block).toContain('saveKind')
    expect(block).toContain('save|save_as|overwrite')
    expect(spawn).toContain('savedName')
    expect(spawn).toContain('saveKind')
    expect(digestInstanceState({
      savedOid: 'X',
      viewFilterChips: [],
      savedName: 'n',
      saveKind: 'save_as',
    })).toBe(digestInstanceState({ savedOid: 'X', viewFilterChips: [] }))
  })
})
