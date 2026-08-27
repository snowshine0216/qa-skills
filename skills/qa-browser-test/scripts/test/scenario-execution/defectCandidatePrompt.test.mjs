// skills/qa-browser-test/scripts/test/scenario-execution/defectCandidatePrompt.test.mjs
// The half of the C3 landing zone that lives in the PROMPT: the C3 block must name a
// field that exists, and the result contract must carry it — but only in the prompts
// whose C3 loop can fill it.
import { describe, it, expect } from 'vitest'
import { renderC3ReadLoopBlock } from '../../lib/scenario-execution/executorProbes.mjs'
import { scenarioOutputBlock } from '../../lib/scenario-execution/scenarioOutputContract.mjs'
import { outputAndScreenshotBlocks } from '../../lib/scenario-execution/screenshotLocation.mjs'
import { buildScenarioPrompt } from '../../lib/scenario-execution/scenarioRunner.mjs'
import { DEFECT_CANDIDATE_FIELD, readDefectCandidates } from '../../lib/defect-detection/defectCandidateContract.mjs'

const ERROR_CODES = ['PRODUCT_GAP', 'OTHER']
const PREFIX = 'scenarios/scenario-01/screenshots'
const SESSION_OWNER_DIR = '/runs/R/session-owner'

const promptOpts = (extra = {}) => ({
  strategyTestRunDir: '/st/run',
  sessionName: 'qa-c3x',
  credentials: { path: '/w/.env', defines: true },
  ...extra,
})

describe('the C3 block names a field that exists', () => {
  const block = renderC3ReadLoopBlock()

  it('emits into defect_candidates[] with the required source field', () => {
    expect(block).toContain(DEFECT_CANDIDATE_FIELD)
    expect(block).toMatch(/source:\s*"console"/)
    expect(block).toMatch(/source:\s*"network"/)
  })

  it('routes console exceptions and failed requests to the matching ErrorSignal channel', () => {
    expect(block).toMatch(/channel:\s*"console"/)
    expect(block).toMatch(/channel:\s*"network"/)
  })

  it('keeps dedup downstream at Stage 8/9 triage', () => {
    expect(block).toMatch(/Stage 8\/9/)
  })
})

describe('scenarioOutputBlock — the landing zone is gated on the loop that fills it', () => {
  const args = { scenarioId: 'scenario-01', outputDir: '/runs/R', errorCodes: ERROR_CODES, screenshotPathPrefix: PREFIX }

  it('omits defect_candidates when C3 is off — no field without a producer', () => {
    const block = scenarioOutputBlock(args)
    expect(block).not.toContain(DEFECT_CANDIDATE_FIELD)
  })

  it('renders the field, its prose and a parseable example when C3 is on', () => {
    const block = scenarioOutputBlock({ ...args, defectCandidates: true })
    expect(block).toContain(`"${DEFECT_CANDIDATE_FIELD}"`)
    expect(block).toMatch(/report-only/i)
    const shape = block.slice(block.lastIndexOf('```json') + 7, block.lastIndexOf('```'))
    const parsed = JSON.parse(shape.replace(/<[^>]*>/g, '0'))
    expect(readDefectCandidates(parsed).length).toBe(2)
  })
})

describe('the flag reaches the contract from buildScenarioPrompt', () => {
  const scenario = { id: 'scenario-01', title: 'T', priority: 'P1', steps: ['open the dashboard'] }
  const env = { url: 'https://env', user: 'mstr1' }

  it('threads c3Enabled through outputAndScreenshotBlocks', () => {
    const off = outputAndScreenshotBlocks({
      scenarioId: 'scenario-01', outputDir: '/runs/R', sessionOwnerDir: SESSION_OWNER_DIR,
    })
    const on = outputAndScreenshotBlocks({
      scenarioId: 'scenario-01', outputDir: '/runs/R', sessionOwnerDir: SESSION_OWNER_DIR,
      c3Enabled: true,
    })
    expect(off).not.toContain(DEFECT_CANDIDATE_FIELD)
    expect(on).toContain(DEFECT_CANDIDATE_FIELD)
  })

  it('renders the C3 loop and its landing zone in the SAME prompt, or neither', () => {
    const on = buildScenarioPrompt(scenario, env, '', true, '/runs/R', promptOpts({ c3Enabled: true }))
    expect(on).toContain('## C3 — Error-channel capture')
    expect(on).toContain(`"${DEFECT_CANDIDATE_FIELD}"`)

    const off = buildScenarioPrompt(scenario, env, '', true, '/runs/R', promptOpts())
    expect(off).not.toContain('## C3 — Error-channel capture')
    expect(off).not.toContain(DEFECT_CANDIDATE_FIELD)
  })
})
