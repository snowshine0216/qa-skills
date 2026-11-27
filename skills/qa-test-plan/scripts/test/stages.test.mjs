// The qa-test-plan step list (SPEC-plan-stage-trace §2, §3): one frozen constant, and SKILL.md's
// "Stage trace" paragraph names exactly the same steps.
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { QA_TEST_PLAN_GATE_STAGES, QA_TEST_PLAN_STAGES, isQaTestPlanStage } from '../lib/stages.mjs'

const SKILL_MD = resolve(dirname(fileURLToPath(import.meta.url)), '../../SKILL.md')

const stageTraceParagraph = (text) => text.split('\n').find((line) => line.startsWith('**Stage trace:**')) ?? ''
const namedSteps = (paragraph) => [...paragraph.matchAll(/`([a-z][a-z-]*)`/g)].map(([, name]) => name)

describe('QA_TEST_PLAN_STAGES', () => {
  it('lists the planning steps in skeleton order, then the owner gate and the detailed stage', () => {
    expect(QA_TEST_PLAN_STAGES).toEqual([
      'sources', 'draft', 'model-author', 'model-run', 'coverage', 'pbt', 'freeze', 'questions', 'briefing', 'owner-review', 'detailed',
    ])
  })

  it('is frozen, and so is the gate list', () => {
    expect(Object.isFrozen(QA_TEST_PLAN_STAGES)).toBe(true)
    expect(Object.isFrozen(QA_TEST_PLAN_GATE_STAGES)).toBe(true)
  })

  it('keeps pbt out of the gates: its time is the agent\'s', () => {
    expect(QA_TEST_PLAN_GATE_STAGES).not.toContain('pbt')
  })

  it('has one gate, the owner review, and it is in the step list', () => {
    expect(QA_TEST_PLAN_GATE_STAGES).toEqual(['owner-review'])
    expect(QA_TEST_PLAN_GATE_STAGES.every(isQaTestPlanStage)).toBe(true)
  })

  it('accepts only names in the list', () => {
    expect(isQaTestPlanStage('model-run')).toBe(true)
    expect(isQaTestPlanStage('Model-Run')).toBe(false)
    expect(isQaTestPlanStage('constructor')).toBe(false)
    expect(isQaTestPlanStage(undefined)).toBe(false)
  })
})

describe('SKILL.md Stage trace paragraph', () => {
  const paragraph = stageTraceParagraph(readFileSync(SKILL_MD, 'utf8'))

  it('gives the stage command', () => {
    expect(paragraph).toContain('node skills/qa-test-plan/scripts/stage.mjs --run-dir <feature-dir> --stage <name>')
    expect(paragraph).toContain('--close --minutes <n>')
  })

  it('names exactly the steps of the list, in order', () => {
    expect(namedSteps(paragraph)).toEqual([...QA_TEST_PLAN_STAGES])
  })
})
