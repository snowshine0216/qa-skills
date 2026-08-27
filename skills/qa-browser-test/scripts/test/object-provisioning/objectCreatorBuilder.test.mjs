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
    const req = buildObjectCreatorRequest(obj, '/runs/R', 0, { strategyTestRunDir: '/st', sessionOwnerDir: '/checkout' })
    expect(req.dispatch.requires_env)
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

  it('tells a dispatched creator how to load credentials without serializing values', () => {
    const req = buildObjectCreatorRequest(obj, '/runs/R', 0, {
      strategyTestRunDir: '/st',
      credentials: { path: '/repo/.env', defines: true },
    })
    expect(req.dispatch.args.task).toContain('. "/repo/.env"')
    expect(req.dispatch.args.task).toContain('QA_LIBRARY_DEFAULT_PASS is still unset')
    expect(req.dispatch.args.task).not.toContain('SUPERSECRET-do-not-serialize')
  })
})

describe('buildObjectCreatorRequest (per-unit rework)', () => {
  const ownerOpts = { strategyTestRunDir: '/st', sessionOwnerDir: '/checkout' }
  it('stamps the exact object attempt identity before spawn', () => {
    const req = buildObjectCreatorRequest(obj, '/runs/R', 0, { ...ownerOpts, generation: 2 })
    expect(req.dispatch_identity).toMatchObject({
      kind: 'object', unit_id: obj.name, generation: 2,
    })
  })
  it('keeps the Stage 5 operational-finding capture obligation in the compact preflight', () => {
    const prompt = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st' })
    const preflight = prompt.slice(prompt.indexOf('## Preflight'), prompt.indexOf('## Browser session'))
    expect(preflight).toMatch(/Stage 5.*capture operational findings/i)
    expect(preflight).toMatch(/selectors?.*iframe.*input patterns?/i)
  })

  it('writes generation 1 into its managed attempt container', () => {
    const req = buildObjectCreatorRequest(obj, '/runs/R', 0, { strategyTestRunDir: '/st' })
    expect(req.dispatch.args.output_file).toBe('/runs/R/objects/QA-Foo-Dashboard/attempts/1/result.json')
  })

  it('emits env block with QA_BROWSER_SCREENSHOT_DIR / QA_BROWSER_USAGE_PATH / QA_BROWSER_UNIT_ID', () => {
    const req = buildObjectCreatorRequest(obj, '/runs/R', 0, {
      strategyTestRunDir: '/st', sessionOwnerDir: '/checkout',
    })
    expect(req.dispatch.env).toMatchObject({
      QA_BROWSER_SCREENSHOT_DIR: '/checkout/.playwright-cli/QA-Foo-Dashboard',
      QA_BROWSER_USAGE_PATH: '/runs/R/objects/QA-Foo-Dashboard/usage.json',
      QA_BROWSER_UNIT_ID: 'QA-Foo-Dashboard',
    })
  })

  // The block names the literal directory rather than `$QA_BROWSER_SCREENSHOT_DIR`, which
  // a Claude-runtime dispatch never sets — the manifest declares it, but `task` is all
  // that reaches the subagent. Pinning the prompt's path to the manifest's own env value
  // is what keeps the two descriptions of one directory from drifting.
  it('prompt names the literal screenshots dir the manifest pins, not the env var', () => {
    const prompt = buildObjectCreatorPrompt(obj, '/runs/R', ownerOpts)
    const { env } = buildObjectCreatorRequest(obj, '/runs/R', 0, ownerOpts).dispatch
    expect(prompt).toMatch(/## Screenshot Location/)
    expect(prompt).toContain('/checkout/.playwright-cli/QA-Foo-Dashboard/001-login.png')
    expect(prompt).toContain('objects/QA-Foo-Dashboard/screenshots/001-login.png')
    expect(prompt).not.toContain('/runs/R/objects/QA-Foo-Dashboard/screenshots/001-login.png')
    expect(prompt).not.toMatch(/mkdir -p|test -f|\bmv\b|outside allowed roots|audit sweep/i)
    expect(env.QA_BROWSER_SCREENSHOT_DIR).toBe('/checkout/.playwright-cli/QA-Foo-Dashboard')
    expect(prompt).not.toMatch(/QA_BROWSER_SCREENSHOT_DIR/)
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
    expect(req.dispatch.env.QA_BROWSER_PW_SESSION).toBe('qa-BCIN-2681')
  })

  // Object-creator units are dispatched the same way scenario executors are, so they hit the
  // same defect: the env var the block used to name is never set, and its `${VAR:?}` guard
  // aborted the unit. Stage 5 is always serial, so the literal is the run's base session —
  // byte-equal to this request's own QA_BROWSER_PW_SESSION above.
  it('prompt embeds the session bootstrap block naming the literal session', () => {
    const md = buildObjectCreatorPrompt(obj, '/runs/BCIN-2681', { strategyTestRunDir: '/st' })
    expect(md).toMatch(/## Browser session/)
    expect(md).toContain('export PLAYWRIGHT_CLI_SESSION="qa-BCIN-2681"')
    expect(md).not.toMatch(/QA_BROWSER_PW_SESSION/)
    // attach --cdp is allowed only inside the bootstrap "Do NOT call" warning
    const cdpMatches = md.match(/attach\s+--cdp/g) || []
    expect(cdpMatches.length).toBeLessThanOrEqual(1)
    if (cdpMatches.length === 1) {
      expect(md).toMatch(/Do NOT call[^.]*attach\s+--cdp/i)
    }
  })

  // `--headed`, not `--no-headless` — the latter is not a playwright-cli option, and it opens
  // nothing while exiting 0 (measured against the binary).
  it('threads headless=false into the bootstrap block (--headed emitted)', () => {
    const md = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st', headless: false })
    expect(md).toContain('open --headed')
    expect(md).not.toMatch(/--no-headless/)
  })

  it('defaults headless=true when not provided (no headed flag)', () => {
    const md = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(md).not.toMatch(/--headed/)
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

// Checklist 2 / Task 6 (fix A4) — component-scoped retry: an object whose persisted
// components[] already carries a 'failed' entry gets a prompt scoped to ONLY that
// component; a fresh (non-retry) object never gets this section.
function componentEntry(id, status, overrides = {}) {
  return {
    component_id: id,
    status,
    verification: {
      component_id: id,
      verified_field: 'title',
      observed_value: 'Foo',
      verified_at: '2026-05-04T00:00:30Z',
      status,
      evidence_ref: `objects/X/screenshots/001-${id}.png`,
      ...overrides,
    },
  }
}

describe('buildObjectCreatorPrompt / buildObjectCreatorRequest — component-scoped retry (checklist 2, Task 6)', () => {
  const retryObj = {
    ...obj,
    status: 'partial',
    components: [componentEntry('panel', 'ready'), componentEntry('grid', 'failed')],
    errors: [{ component: 'grid', code: 'OTHER', detail: 'row count mismatch', message: 'observed 86 rows' }],
  }

  it('adds a Retry Scope section naming ready (skip) vs failed (redo) components', () => {
    const prompt = buildObjectCreatorPrompt(retryObj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/## Retry Scope/)
    expect(prompt).toMatch(/DO NOT recreate:[^\n]*panel/)
    expect(prompt).toMatch(/Re-create and re-verify ONLY:[^\n]*grid/)
    expect(prompt).toMatch(/row count mismatch/)
    // the ready component is named only for exclusion, never inside the redo list
    expect(prompt).not.toMatch(/Re-create and re-verify ONLY:[^\n]*panel/)
  })

  it('a fresh (non-retry) object never gets the Retry Scope section (regression pin)', () => {
    const prompt = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).not.toMatch(/Retry Scope/)
  })

  it('an all-ready ("created") object never gets the Retry Scope section either', () => {
    const createdObj = {
      ...obj,
      status: 'created',
      components: [componentEntry('panel', 'ready'), componentEntry('grid', 'ready')],
    }
    const prompt = buildObjectCreatorPrompt(createdObj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).not.toMatch(/Retry Scope/)
  })

  it('buildObjectCreatorRequest embeds generation: 1 by default', () => {
    const req = buildObjectCreatorRequest(obj, '/runs/R', 0, { strategyTestRunDir: '/st' })
    expect(req.generation).toBe(1)
  })

  it('buildObjectCreatorRequest threads a caller-supplied generation through', () => {
    const req = buildObjectCreatorRequest(retryObj, '/runs/R', 0, { strategyTestRunDir: '/st', generation: 2 })
    expect(req.generation).toBe(2)
    expect(req.dispatch.args.output_file).toBe('/runs/R/objects/QA-Foo-Dashboard/attempts/2/result.json')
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
  it('stamps a stable page-object dispatch identity', () => {
    const model = matrixModel()
    const unit = pageBuildUnits(model).find(u => u.pageId === '1.2')
    const req = buildPageBuilderRequest(unit, model, '/run', 1, {
      strategyTestRunDir: '/st', generation: 2,
    })
    expect(req.dispatch_identity).toMatchObject({
      kind: 'object', unit_id: unit.pageId, generation: 2,
    })
  })
  it('uses owner staging for writes and canonical object citations', () => {
    const model = matrixModel()
    const unit = pageBuildUnits(model).find(u => u.pageId === '1.2')
    const req = buildPageBuilderRequest(unit, model, '/run', 1, {
      strategyTestRunDir: '/st', sessionOwnerDir: '/checkout',
    })
    const task = req.dispatch.args.task
    expect(req.dispatch.env.QA_BROWSER_SCREENSHOT_DIR).toBe('/checkout/.playwright-cli/1.2')
    expect(task).toContain('--filename="/checkout/.playwright-cli/1.2/001-login.png"')
    expect(task).toContain('objects/1.2/screenshots/001-login.png')
    expect(task).not.toMatch(/mkdir -p[^\n]*screenshots|test -f|\bmv\b|outside allowed roots|audit sweep/i)
  })
  it('targets qa-object-creator, page container dir, and lists objects in build order', () => {
    const model = matrixModel()
    const unit = pageBuildUnits(model).find(u => u.pageId === '1.2')
    const req = buildPageBuilderRequest(unit, model, '/run', 1, { strategyTestRunDir: '/st' })
    expect(req.dispatch.agentName).toBe('qa-object-creator')
    expect(req.dispatch.args.label).toContain('1.2')
    expect(req.dispatch.args.output_file).toBe('/run/objects/1.2/attempts/1/result.json')
    expect(req.dispatch.env.QA_BROWSER_UNIT_ID).toBe('1.2')
    // prompt names the dashboard, the page, build-order ids, parent containment, and save
    const task = req.dispatch.args.task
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
    const task = req.dispatch.args.task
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
    expect(req.dispatch.args.task).toMatch(/verified_at.*calendar-valid ISO-8601/i)
  })

  it('tells a dispatched page builder where to source credentials without serializing values', () => {
    const model = matrixModel()
    const unit = pageBuildUnits(model)[0]
    const req = buildPageBuilderRequest(unit, model, '/run', 0, {
      strategyTestRunDir: '/st', credentials: { path: '/repo/.env', defines: true },
    })
    expect(req.dispatch.args.task).toContain('. "/repo/.env"')
    expect(req.dispatch.args.task).toContain('QA_LIBRARY_DEFAULT_PASS is still unset')
  })
})

// Checklist 2 / Task 6 (fix A4) — matrix (sub-object-v1) per-page prompt: page granularity is
// retained (the whole page still redispatches when any object on it lacks created:true), but a
// retryable object on the page names its own ready/failed component scope so the subagent
// doesn't blindly redo already-verified work for the rest of the page.
describe('buildPageBuilderPrompt — component-scoped retry, page granularity retained (checklist 2, Task 6)', () => {
  const model = { dashboard: { id: 'DB1', name: 'QA-BCED4819-TestBench', target_location: '/Shared/X/' } }
  const retryObject = {
    id: 'S1_2', name: 'C1.2 Element/Value Filter', type: 'selector', kind: 'Element / Value Filter',
    parent: 'PS1_2', status: 'partial', notes: 'source/target bind',
    components: [componentEntry('bind', 'ready'), componentEntry('source-bind', 'failed')],
    errors: [{ component: 'source-bind', code: 'OTHER', detail: 'source not bound', message: 'drag failed' }],
  }
  const freshObject = {
    id: 'V1_2', name: 'C1.2 Grid', type: 'viz', kind: 'Grid', parent: 'PS1_2', status: 'planned', notes: 'target grid',
  }
  const pageUnit = {
    pageId: '1.2', label: 'Page 1.2', chapter: 1, placement: 'This Panel', layout: 'auto',
    operations: ['Duplicate'], objects: [freshObject, retryObject],
  }

  it("names the retryable object's own component scope inline, leaving a fresh object's line untouched", () => {
    const req = buildPageBuilderRequest(pageUnit, model, '/run', 0, { strategyTestRunDir: '/st' })
    const task = req.dispatch.args.task
    expect(task).toMatch(/RETRY.*DO NOT recreate:[^\n]*bind/)
    expect(task).toMatch(/Re-create and re-verify ONLY:[^\n]*source-bind/)
    expect(task).toMatch(/source not bound/)
    const freshLine = task.split('\n').find((l) => l.includes('V1_2 —'))
    expect(freshLine).toBeDefined()
    expect(freshLine).not.toMatch(/RETRY/)
  })

  it('a page with no retryable objects gets no RETRY markers at all (regression pin)', () => {
    const cleanPageUnit = { ...pageUnit, objects: [freshObject] }
    const req = buildPageBuilderRequest(cleanPageUnit, model, '/run', 0, { strategyTestRunDir: '/st' })
    expect(req.dispatch.args.task).not.toMatch(/RETRY/)
  })
})
