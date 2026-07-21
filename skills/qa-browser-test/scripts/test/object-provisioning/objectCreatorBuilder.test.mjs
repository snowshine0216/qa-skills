import { describe, it, expect } from 'vitest'
import { buildObjectCreatorPrompt, buildObjectCreatorRequest } from '../../lib/object-provisioning/objectCreatorBuilder.mjs'

const obj = {
  name: 'QA-Foo-Dashboard',
  object_type: 'dashboard',
  target_location: '/Shared/Foo/',
  creation_steps: 'Step 1...\nStep 2...',
  when_to_use: 'Used by scenario-01.',
  env_info: { url: 'https://x', user: 'admin' },
}

describe('buildObjectCreatorRequest — credential contract', () => {
  it('declares the credentials its session bootstrap references', () => {
    const req = buildObjectCreatorRequest(obj, '/runs/R', 0, { strategyTestRunDir: '/st' })
    expect(req.openclaw.requires_env)
      .toEqual(expect.arrayContaining(['QA_LIBRARY_DEFAULT_USER', 'QA_LIBRARY_DEFAULT_PASS']))
  })

  it('never serializes the credential value', () => {
    const prior = process.env.QA_LIBRARY_DEFAULT_PASS
    process.env.QA_LIBRARY_DEFAULT_PASS = 'SUPERSECRET-do-not-serialize'
    try {
      const req = buildObjectCreatorRequest(obj, '/runs/R', 0, { strategyTestRunDir: '/st' })
      expect(JSON.stringify(req)).not.toContain('SUPERSECRET-do-not-serialize')
    } finally {
      if (prior === undefined) delete process.env.QA_LIBRARY_DEFAULT_PASS
      else process.env.QA_LIBRARY_DEFAULT_PASS = prior
    }
  })
})

describe('buildObjectCreatorRequest (per-unit rework)', () => {
  it('writes result.json into the unit container, not at run-dir root', () => {
    const req = buildObjectCreatorRequest(obj, '/runs/R', 0, { strategyTestRunDir: '/st' })
    expect(req.openclaw.args.output_file).toBe('/runs/R/objects/QA-Foo-Dashboard/result.json')
  })

  it('emits env block with QA_BROWSER_SCREENSHOT_DIR / QA_BROWSER_USAGE_PATH / QA_BROWSER_UNIT_ID', () => {
    const req = buildObjectCreatorRequest(obj, '/runs/R', 0, { strategyTestRunDir: '/st' })
    expect(req.openclaw.env).toMatchObject({
      QA_BROWSER_SCREENSHOT_DIR: '/runs/R/objects/QA-Foo-Dashboard/screenshots',
      QA_BROWSER_USAGE_PATH: '/runs/R/objects/QA-Foo-Dashboard/usage.json',
      QA_BROWSER_UNIT_ID: 'QA-Foo-Dashboard',
    })
  })

  it('prompt includes the Screenshot Location block', () => {
    const prompt = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/## Screenshot Location/)
    expect(prompt).toMatch(/\$QA_BROWSER_SCREENSHOT_DIR/)
    expect(prompt).toMatch(/3-digit prefix/)
  })

  it('prompt does NOT include the Usage Sidecar block (orchestrator handles usage now)', () => {
    const prompt = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).not.toMatch(/## Usage Sidecar/)
    expect(prompt).not.toMatch(/\$QA_BROWSER_USAGE_PATH/)
    expect(prompt).not.toMatch(/input_tokens/)
  })

  it('prompt does NOT include the markdown ## Usage block instruction', () => {
    const prompt = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).not.toMatch(/Usage reporting \(REQUIRED\)/)
  })

  it('prompt failure example uses status:partial/failed and errors[] with screenshot field', () => {
    const prompt = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/"status": "partial"/)
    expect(prompt).toMatch(/"errors":/)
    expect(prompt).toMatch(/"screenshot":/)
  })

  it('emits QA_BROWSER_PW_SESSION derived from runDir', () => {
    const req = buildObjectCreatorRequest(obj, '/runs/BCIN-2681', 0, { strategyTestRunDir: '/st' })
    expect(req.openclaw.env.QA_BROWSER_PW_SESSION).toBe('qa-BCIN-2681')
  })

  it('prompt embeds the session bootstrap block', () => {
    const md = buildObjectCreatorPrompt(obj, '/runs/BCIN-2681', { strategyTestRunDir: '/st' })
    expect(md).toMatch(/## Browser session/)
    expect(md).toMatch(/\$QA_BROWSER_PW_SESSION/)
    // attach --cdp is allowed only inside the bootstrap "Do NOT call" warning
    const cdpMatches = md.match(/attach\s+--cdp/g) || []
    expect(cdpMatches.length).toBeLessThanOrEqual(1)
    if (cdpMatches.length === 1) {
      expect(md).toMatch(/Do NOT call[^.]*attach\s+--cdp/i)
    }
  })

  it('threads headless=false into the bootstrap block (--no-headless emitted)', () => {
    const md = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st', headless: false })
    expect(md).toMatch(/--no-headless/)
  })

  it('defaults headless=true when not provided (--no-headless absent)', () => {
    const md = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(md).not.toMatch(/--no-headless/)
  })
})

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join as pjoin } from 'node:path'
import { buildPageBuilderRequest } from '../../lib/object-provisioning/objectCreatorBuilder.mjs'
import { parseMatrix, pageBuildUnits } from '../../lib/test-plan/subObjectV1.mjs'

const HERE_OCB = dirname(fileURLToPath(import.meta.url))
const matrixModel = () => parseMatrix(JSON.parse(readFileSync(pjoin(HERE_OCB, '..', 'fixtures', 'subObjectV1', 'matrix.json'), 'utf8')))

describe('buildPageBuilderRequest (matrix per-page build)', () => {
  it('targets qa-object-creator, page container dir, and lists objects in build order', () => {
    const model = matrixModel()
    const unit = pageBuildUnits(model).find(u => u.pageId === '1.2')
    const req = buildPageBuilderRequest(unit, model, '/run', 1, { strategyTestRunDir: '/st' })
    expect(req.openclaw.agentName).toBe('qa-object-creator')
    expect(req.openclaw.args.label).toContain('1.2')
    expect(req.openclaw.args.output_file).toBe('/run/objects/1.2/result.json')
    expect(req.openclaw.env.QA_BROWSER_UNIT_ID).toBe('1.2')
    // prompt names the dashboard, the page, build-order ids, parent containment, and save
    const task = req.openclaw.args.task
    expect(task).toContain('QA-BCED4819-TestBench')
    expect(task).toContain('PS1_2')
    expect(task).toMatch(/parent/i)
    expect(task).toMatch(/PS1_2.*before|build order|containment order/i)
    expect(task).toMatch(/save/i)
  })
  it('throws without strategyTestRunDir', () => {
    const model = matrixModel()
    const unit = pageBuildUnits(model)[0]
    expect(() => buildPageBuilderRequest(unit, model, '/run', 0, {})).toThrow(/strategyTestRunDir/)
  })
})
