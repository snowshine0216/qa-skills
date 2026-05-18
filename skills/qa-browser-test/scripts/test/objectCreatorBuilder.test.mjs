import { describe, it, expect } from 'vitest'
import { buildObjectCreatorPrompt, buildObjectCreatorRequest } from '../lib/objectCreatorBuilder.mjs'

const obj = {
  name: 'QA-Foo-Dashboard',
  object_type: 'dashboard',
  target_location: '/Shared/Foo/',
  creation_steps: 'Step 1...\nStep 2...',
  when_to_use: 'Used by scenario-01.',
  env_info: { url: 'https://x', user: 'admin' },
}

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
