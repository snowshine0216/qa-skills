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

// Checklist 2 / Task 2 (fix A4) — the creator prompt must instruct LIVE per-component
// verification (re-open/re-read the created artifact) and emit the component-aware
// `components[]` contract, while explicitly labeling cached values without such
// verification as advisory-only, and keeping the legacy single-component contract
// documented as the fallback.
describe('buildObjectCreatorPrompt — component verification contract (checklist 2, Task 2)', () => {
  it('instructs live re-verification (re-open/re-read, never a cached value) after creation', () => {
    const prompt = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/## Component Verification/)
    expect(prompt).toMatch(/re-open|re-read/i)
    expect(prompt).toMatch(/live/i)
  })

  it('names every field of the Task-1 verification record', () => {
    const prompt = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/verified_field/)
    expect(prompt).toMatch(/observed_value/)
    expect(prompt).toMatch(/verified_at/)
    expect(prompt).toMatch(/evidence_ref/)
  })

  it('emits the components[] result contract with a nested verification record', () => {
    const prompt = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/"components":/)
    expect(prompt).toMatch(/"verification":/)
    expect(prompt).toMatch(/"component_id":/)
  })

  it('states cached IDs/locations without live re-verification are advisory only', () => {
    const prompt = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/advisory only/i)
  })

  it('keeps the legacy single-component result contract documented as the fallback', () => {
    const prompt = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/single-component/i)
    expect(prompt).toMatch(/"status": "created"/)
    expect(prompt).toMatch(/"location":/)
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

  // Checklist 2 / Task 2 (fix A4): the matrix per-page prompt gets the same live-verification
  // extension per object entry as the single-object contract above.
  it('extends the per-object contract with the same live-verification instructions', () => {
    const model = matrixModel()
    const unit = pageBuildUnits(model).find(u => u.pageId === '1.2')
    const req = buildPageBuilderRequest(unit, model, '/run', 1, { strategyTestRunDir: '/st' })
    const task = req.openclaw.args.task
    expect(task).toMatch(/## Component Verification/)
    expect(task).toMatch(/re-open|re-read/i)
    expect(task).toMatch(/advisory only/i)
    expect(task).toMatch(/"components":/)
  })

  // Review follow-up (fix A4 review, finding 5): the matrix section's `verified_at` instruction
  // said "ISO-8601" without the "calendar-valid" qualifier the single-object contract already
  // carries (buildObjectCreatorPrompt, "record a calendar-valid ISO-8601 `verified_at`
  // timestamp") — componentReadiness.mjs's validateComponentRecord rejects calendar-invalid
  // timestamps (e.g. "2026-02-30") even though they match the ISO-8601 REGEX, so "ISO-8601"
  // alone understates the requirement.
  it('qualifies verified_at as calendar-valid ISO-8601 (matching the single-object contract)', () => {
    const model = matrixModel()
    const unit = pageBuildUnits(model).find(u => u.pageId === '1.2')
    const req = buildPageBuilderRequest(unit, model, '/run', 1, { strategyTestRunDir: '/st' })
    expect(req.openclaw.args.task).toMatch(/verified_at.*calendar-valid ISO-8601/i)
  })
})
