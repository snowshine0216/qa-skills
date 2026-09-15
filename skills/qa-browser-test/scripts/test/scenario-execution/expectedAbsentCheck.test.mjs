import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  classifyExpectedAbsent,
  renderExpectedAbsentBlock,
  consumerSkipForExpectedAbsent,
  partitionExpectedAbsentSkips,
} from '../../lib/scenario-execution/expectedAbsent.mjs'
import { selectExecutionBatch } from '../../lib/scenario-execution/executionBatchSelection.mjs'
import { buildScenarioPrompt } from '../../lib/scenario-execution/scenarioRunner.mjs'

const PRODUCER_ID = 'scenario-05--Library-Report--authoring'
const CONSUMER_ID = 'scenario-05--Library-Report--consumption'

const MAX_ROWS_PRODUCER = {
  id: PRODUCER_ID,
  title: 'Author FILTER > Report Limits Max rows 10',
  operation: 'set Max rows 10',
  steps: [{ action: 'FILTER > Report Limits ... Max rows 10' }],
}

const PAIRED_CONSUMER = {
  id: CONSUMER_ID,
  title: 'Consumption of Max rows 10 report',
  dependencies: [{ type: 'requires_artifact', from: PRODUCER_ID, to: CONSUMER_ID }],
}

const PROMPT_YEAR_SCENARIO = {
  id: 'scenario-08--Library-Report--authoring',
  title: 'Prompt Year right-click filter',
  steps: [{ action: 'Right-click Prompt Year and apply a filter' }],
}

const OBJECT_PROMPT_CART_SCENARIO = {
  id: 'scenario-04--Library-Report--authoring',
  title: 'Object-prompt cart Available list',
  steps: [{ action: 'Open the object-prompt cart and pick from Available' }],
}

const UNRELATED = {
  id: 'scenario-01--Library-Report--authoring',
  title: 'Login test',
  steps: [{ action: 'goto login', expected_result: 'Page loads' }],
}

const UNRELATED_CONSUMER = {
  id: 'scenario-01--Library-Report--consumption',
  dependencies: [{ type: 'requires_artifact', from: UNRELATED.id }],
}

const PROMPT_OPTS = {
  strategyTestRunDir: '/runs/strategy/default',
  sessionName: 'qa-default',
  credentials: { path: '/fixture/repo/.env', defines: true },
}

function promptFor(scenario) {
  return buildScenarioPrompt(scenario, { url: 'https://test.example.com/Library/' }, '', true, '/runs/R', PROMPT_OPTS)
}

describe('expected-absent product-gap checks (S4.1 / A11)', () => {
  it('classifies Max rows scenario as expected_absent and skips paired consumption', () => {
    const classification = classifyExpectedAbsent(MAX_ROWS_PRODUCER)
    expect(classification).toEqual({
      gap_id: 'GAP-2607-REPORT-MAX-ROWS',
      check_kind: 'expected_absent',
    })

    const skip = consumerSkipForExpectedAbsent({
      consumer: PAIRED_CONSUMER,
      producer: MAX_ROWS_PRODUCER,
    })
    expect(skip).toEqual({ skipped: true, reason: 'producer_expected_absent' })

    const block = renderExpectedAbsentBlock(classification)
    const assembled = promptFor(MAX_ROWS_PRODUCER)
    for (const text of [block, assembled]) {
      expect(text).toMatch(/one confirm probe|single confirm probe|ONLY the single confirm/i)
      expect(text).toMatch(/baseline.*rows.*>.*limit|rows\s*>\s*limit/i)
      expect(text).toMatch(/inconclusive/)
      expect(text).toContain('GAP_UNEXPECTEDLY_PRESENT')
      expect(text).toMatch(/UI_CONTROL_ABSENT/)
      expect(text).toMatch(/status:\s*'pass'|status: 'pass'/)
    }
  })

  it('classifies Prompt Year right-click filter as expected_absent', () => {
    expect(classifyExpectedAbsent(PROMPT_YEAR_SCENARIO)).toEqual({
      gap_id: 'GAP-2607-PROMPT-YEAR-RIGHTCLICK-FILTER',
      check_kind: 'expected_absent',
    })
  })

  it('classifies object-prompt cart Available as expected_absent', () => {
    expect(classifyExpectedAbsent(OBJECT_PROMPT_CART_SCENARIO)).toEqual({
      gap_id: 'GAP-2607-OBJECT-PROMPT-CART-AVAILABLE',
      check_kind: 'expected_absent',
    })
  })

  it('does not classify an unrelated scenario and does not skip its consumer', () => {
    expect(classifyExpectedAbsent(UNRELATED)).toBeNull()
    expect(consumerSkipForExpectedAbsent({
      consumer: UNRELATED_CONSUMER,
      producer: UNRELATED,
    })).toEqual({ skipped: false })
  })

  it('does not skip a consumer that has no typed artifact dependency on the producer', () => {
    expect(consumerSkipForExpectedAbsent({
      consumer: { id: CONSUMER_ID, title: 'unrelated consumption' },
      producer: MAX_ROWS_PRODUCER,
    })).toEqual({ skipped: false })
  })
})

describe('expected-absent consumption selection', () => {
  let runDir
  beforeEach(async () => { runDir = await mkdtemp(join(tmpdir(), 'qbt-expected-absent-select-')) })
  afterEach(async () => { await rm(runDir, { recursive: true, force: true }) })

  it('consumption selection yields skipped reason producer_expected_absent', async () => {
    const authoring = { ...MAX_ROWS_PRODUCER, testable: true }
    const consumption = { ...PAIRED_CONSUMER, testable: true }
    const unrelated = { ...UNRELATED, testable: true }
    const { remaining, skipped } = partitionExpectedAbsentSkips([consumption, authoring, unrelated])

    expect(skipped).toEqual([{ unit: consumption, reason: 'producer_expected_absent' }])
    expect(remaining.map((unit) => unit.id)).toEqual([authoring.id, unrelated.id])

    const task = {
      scenarios: [consumption, authoring, unrelated].map((unit) => ({ ...unit, status: 'pending' })),
    }
    const batch = await selectExecutionBatch({
      runDir,
      task,
      scenarios: [consumption, authoring, unrelated],
      coverageManifest: null,
      scenarioFilter: null,
      env: { QA_BROWSER_LANES: '5' },
    })

    expect(batch.selected.map((unit) => unit.id)).toEqual([authoring.id, unrelated.id])
    expect(batch.selected.map((unit) => unit.id)).not.toContain(consumption.id)
    expect(batch.task.scenarios.find((unit) => unit.id === consumption.id)).toMatchObject({
      status: 'skipped',
      skipped_reason: 'producer_expected_absent',
      reason: 'producer_expected_absent',
    })
    expect(batch.task.scenarios.find((unit) => unit.id === authoring.id).status).toBe('pending')
  })
})
