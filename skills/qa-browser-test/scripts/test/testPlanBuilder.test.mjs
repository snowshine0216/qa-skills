import { describe, it, expect } from 'vitest'
import { buildTestPlanPrompt, buildTestPlanManifest } from '../lib/testPlanBuilder.mjs'

const PARSED_PLAN = {
  title: 'BCIN-2681 Feature QA Plan',
  categories: ['EndToEnd', 'Error Handling'],
  scenarios: [
    {
      id: 'scenario-01',
      title: 'Admin configures schedule',
      category: 'EndToEnd',
      subcategory: 'Admin Flow',
      priority: 'P1',
      steps: [
        { action: 'Login as admin', expected: 'Access granted' },
        { action: 'Set banner message', expected: 'Field accepts text' },
      ],
      rawText: 'Admin configures schedule...',
    },
    {
      id: 'scenario-02',
      title: 'Error on invalid time',
      category: 'Error Handling',
      subcategory: 'Validation',
      priority: 'P1',
      steps: [{ action: 'Set end before start', expected: 'Error shown' }],
      rawText: 'Error on invalid time...',
    },
  ],
}

const ENV_INFO = {
  url: 'https://test.example.com/Library/',
  user: 'testuser',
  project: 'BCIN-2681',
}

const BROWSER_REF = 'goto, snapshot, click, fill, screenshot, wait, type, press'

describe('testPlanBuilder', () => {
  describe('buildTestPlanPrompt', () => {
    it('includes the QA plan title', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF)
      expect(prompt).toContain('BCIN-2681 Feature QA Plan')
    })

    it('includes all scenario titles', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF)
      expect(prompt).toContain('Admin configures schedule')
      expect(prompt).toContain('Error on invalid time')
    })

    it('includes environment URL but not password', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF)
      expect(prompt).toContain('https://test.example.com/Library/')
      expect(prompt).toContain('testuser')
      expect(prompt).not.toContain('password')
    })

    it('includes browser command reference', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF)
      expect(prompt).toContain('goto')
      expect(prompt).toContain('snapshot')
      expect(prompt).toContain('screenshot')
    })

    it('includes output format instructions for test_plan.json', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF)
      expect(prompt).toContain('test_plan.md')
      expect(prompt).toContain('test_plan.json')
      expect(prompt).toContain('testable')
      expect(prompt).toContain('needs_objects')
      expect(prompt).toContain('depends_on')
    })

    it('includes blocking field instruction for steps', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF)
      expect(prompt).toContain('blocking')
    })
  })

  describe('buildTestPlanManifest', () => {
    it('returns a valid spawn manifest with markdown and json requests', () => {
      const prompt = 'test prompt'
      const manifest = buildTestPlanManifest('/output/dir', prompt)
      expect(manifest).toHaveProperty('requests')
      expect(manifest.requests).toHaveLength(2)

      const mdReq = manifest.requests[0]
      expect(mdReq.openclaw.args.task).toBe(prompt)
      expect(mdReq.openclaw.args.label).toBe('test-plan-creation')
      expect(mdReq.openclaw.agentName).toBe('qa-test-planner')
      expect(mdReq.openclaw.args.output_format).toBe('markdown')

      const jsonReq = manifest.requests[1]
      expect(jsonReq.openclaw.args.label).toBe('test-plan-json')
      expect(jsonReq.openclaw.agentName).toBe('qa-test-planner')
      expect(jsonReq.openclaw.args.output_format).toBe('json')
    })

    it('sets output file paths for both md and json', () => {
      const manifest = buildTestPlanManifest('/out/BCIN-1234', 'prompt')
      expect(manifest.requests[0].openclaw.args.output_file).toContain('test_plan.md')
      expect(manifest.requests[1].openclaw.args.output_file).toContain('test_plan.json')
    })
  })
})
