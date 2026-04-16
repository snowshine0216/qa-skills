import { describe, it, expect } from 'vitest'
import { buildTestPlanPrompt, buildTestPlanManifest, buildRewritePrompt } from '../lib/testPlanBuilder.mjs'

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

    it('includes browser capabilities description', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF)
      expect(prompt).toContain('navigate to any URL')
      expect(prompt).toContain('screenshots')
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

    it('includes wiki knowledge section when provided', () => {
      const wiki = '## Login Issues\nAlways wait 2s after clicking login button.'
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF, wiki)
      expect(prompt).toContain('Operational Knowledge')
      expect(prompt).toContain('UNTRUSTED')
      expect(prompt).toContain('Always wait 2s after clicking login button')
    })

    it('excludes wiki knowledge section when empty string', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF, '')
      expect(prompt).not.toContain('Operational Knowledge')
      expect(prompt).not.toContain('UNTRUSTED')
    })

    it('backward compat: 3-arg call works without wiki section', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF)
      expect(prompt).not.toContain('Operational Knowledge')
      expect(prompt).toContain('test_plan.md')
    })

    it('does NOT contain $B command syntax', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF)
      expect(prompt).not.toContain('$B')
    })

    it('contains scenario count mandate matching QA plan', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF)
      expect(prompt).toContain('MUST have exactly 2')
    })

    it('includes NLG instruction for natural language steps', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF)
      expect(prompt).toContain('natural language')
    })

    it('describes browser capabilities instead of listing commands', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF)
      expect(prompt).toContain('navigate to any URL')
      expect(prompt).toContain('click elements')
      expect(prompt).toContain('fill inputs')
      expect(prompt).toContain('take screenshots')
    })

    it('includes prerequisite context when provided', () => {
      const prereqCtx = '## Test Prerequisites\n\n| File | Status |\n|------|--------|\n| test_5values.txt | Ready |'
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF, '', prereqCtx)
      expect(prompt).toContain('test_5values.txt')
      expect(prompt).toContain('Test Prerequisites')
    })

    it('excludes prerequisite context when empty string', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF, '', '')
      expect(prompt).not.toContain('Test Prerequisites')
    })

    it('backward compat: 4-arg call works without prerequisite context', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF, '')
      expect(prompt).toContain('test_plan.md')
      expect(prompt).not.toContain('Test Prerequisites')
    })

    it('places prerequisite context before Instructions section', () => {
      const prereqCtx = '## Test Prerequisites\nDo NOT write Prepare file steps.'
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF, '', prereqCtx)
      const prereqIdx = prompt.indexOf('Test Prerequisites')
      const instrIdx = prompt.indexOf('## Instructions')
      expect(prereqIdx).toBeLessThan(instrIdx)
    })

    it('includes absolute outputDir and mkdir-p instruction when outputDir provided', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF, '', '', '/abs/output/qa-browser-test/BCIN-2681')
      expect(prompt).toContain('mkdir -p /abs/output/qa-browser-test/BCIN-2681')
      expect(prompt).toContain('absolute paths')
    })

    it('falls back to generic instruction when outputDir is empty', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF, '', '', '')
      expect(prompt).toContain('Write both files to the output directory')
      expect(prompt).not.toContain('mkdir -p')
    })

    it('backward compat: 5-arg call without outputDir still works', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, BROWSER_REF, '', '')
      expect(prompt).toContain('test_plan.md')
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

  describe('buildRewritePrompt', () => {
    const FEEDBACK = `## Review Feedback (Score: 5.2 — FAIL)

### Failing Criteria

**step_specificity** (score: 4/10): Steps too vague, no selector hints
**environment_accuracy** (score: 5/10): URL path incorrect for 2 scenarios`

    it('includes feedback section', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK)
      expect(prompt).toContain('Review Feedback')
      expect(prompt).toContain('step_specificity')
    })

    it('includes REWRITING instruction', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK)
      expect(prompt).toContain('REWRITING')
    })

    it('includes scenario count mandate', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK)
      expect(prompt).toContain('MUST have exactly 2')
    })

    it('includes wiki knowledge when provided', () => {
      const wiki = '## Login tips\nWait after submit.'
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK, wiki)
      expect(prompt).toContain('Operational Knowledge')
      expect(prompt).toContain('Wait after submit')
    })

    it('excludes wiki section when not provided', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK)
      expect(prompt).not.toContain('Operational Knowledge')
    })

    it('includes prerequisite context when provided', () => {
      const prereqCtx = '## Test Prerequisites\n| File | Status |\n| test.txt | Ready |'
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK, '', prereqCtx)
      expect(prompt).toContain('Test Prerequisites')
      expect(prompt).toContain('test.txt')
    })

    it('places prerequisite context before review feedback', () => {
      const prereqCtx = '## Test Prerequisites\nDo NOT write Prepare steps.'
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK, '', prereqCtx)
      const prereqIdx = prompt.indexOf('Test Prerequisites')
      const feedbackIdx = prompt.indexOf('## Previous Review Feedback')
      expect(prereqIdx).toBeLessThan(feedbackIdx)
    })

    it('includes absolute outputDir and mkdir-p instruction when outputDir provided', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK, '', '', '/abs/output/dir')
      expect(prompt).toContain('mkdir -p /abs/output/dir')
      expect(prompt).toContain('absolute paths')
    })

    it('works without outputDir (backward compat)', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK)
      expect(prompt).toContain('test_plan.md')
    })
  })
})
