import { it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SCRIPT = fileURLToPath(new URL('../phase2.sh', import.meta.url))
const SKILL_ROOT = fileURLToPath(new URL('../..', import.meta.url))

const VALID_PLAN = JSON.stringify({
  errorType: 'xpath_text_mismatch',
  strategy: 'update_label',
  targetFile: 'regression/login.spec.js',
  locatorSnippet: "await $('//div[@text=\"Login\"]').waitForDisplayed()",
  oldValue: 'Login',
  newValue: 'Sign In',
  rationale: 'UI label renamed',
  confidence: 0.9,
})

async function makeRunDir(iter = 0) {
  const runDir = await mkdtemp(join(tmpdir(), 'fix-phase2-'))
  await mkdir(join(runDir, 'context'), { recursive: true })

  const init = {
    tcId: 'TC-101',
    safeTc: 'TC-101',
    specFile: 'regression/login.spec.js',
    errorMsg: "element ('//div[@text=\"Login\"]') not found",
    baseUrl: 'https://example.com',
    branch: 'fix/TC-101',
    specRepo: '/tmp/spec-repo',
  }
  await writeFile(join(runDir, 'context', 'init.json'), JSON.stringify(init))
  await writeFile(
    join(runDir, 'context', 'iteration.json'),
    JSON.stringify({ current: iter, max: 3, history: [] }),
  )

  if (iter > 0) {
    await writeFile(
      join(runDir, 'context', 'retry_error.json'),
      JSON.stringify({
        iteration: iter,
        failedSummary: 'element not found after fix',
        failedDetail: 'Expected element at line 45',
      }),
    )
  }

  return runDir
}

// --- iter=0: reads init.json, builds manifest, outputs SPAWN_MANIFEST ---
it('iter=0: reads init.json and outputs SPAWN_MANIFEST', async () => {
  const runDir = await makeRunDir(0)

  const result = spawnSync('bash', [SCRIPT, runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT },
  })

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('SPAWN_MANIFEST:')

  const manifestPath = result.stdout.match(/SPAWN_MANIFEST:\s*(.+)/)?.[1]?.trim()
  expect(manifestPath).toBeTruthy()

  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  expect(manifest.requests).toHaveLength(1)

  const args = manifest.requests[0].dispatch.args
  expect(args.task).toContain('TC-101')
  expect(args.task).toContain('element')
  expect(args.output_file).toContain('fix_plan')
  expect(args.output_format).toBe('json')
  expect(manifest.requests[0].dispatch.agentName).toBe('wdio-fix-planner')

  await rm(runDir, { recursive: true, force: true })
}, 65000)

// --- spec block resolution: bare SPEC_FILE finds spec under specs/<specKind>/ ---
// Regression for: phase2 dropped specKind from SPEC_PATH and silently failed
// to load the spec block, degrading planner context.
it('iter=0: bare SPEC_FILE resolves to specs/<specKind>/ and loads spec block', async () => {
  const runDir = await makeRunDir(0)
  const specRepo = await mkdtemp(join(tmpdir(), 'fix-phase2-specrepo-'))
  // Real on-disk layout: $SPEC_REPO/tests/wdio/specs/regression/reportEditor/properties.spec.js
  const specPath = join(specRepo, 'tests', 'wdio', 'specs', 'regression', 'reportEditor', 'properties.spec.js')
  await mkdir(join(specRepo, 'tests', 'wdio', 'specs', 'regression', 'reportEditor'), { recursive: true })
  const specBody = [
    "describe('reportEditor properties', () => {",
    "  it('TC-303 should render properties panel', async () => {",
    "    await $('//div[@id=\"props\"]').waitForDisplayed()",
    "  })",
    "})",
    "",
  ].join('\n')
  await writeFile(specPath, specBody)

  // Overwrite init.json: specFile is BARE (no `regression/` prefix), specRepo points to real repo
  await writeFile(
    join(runDir, 'context', 'init.json'),
    JSON.stringify({
      tcId: 'TC-303',
      safeTc: 'TC-303',
      specFile: 'reportEditor/properties.spec.js',
      errorMsg: 'element not found',
      baseUrl: 'https://example.com',
      branch: 'fix/TC-303',
      specRepo,
    }),
  )

  const result = spawnSync('bash', [SCRIPT, runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT, SPEC_KIND: 'regression' },
  })

  expect(result.status).toBe(0)
  const manifestPath = result.stdout.match(/SPAWN_MANIFEST:\s*(.+)/)?.[1]?.trim()
  expect(manifestPath).toBeTruthy()
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  const task = manifest.requests[0].dispatch.args.task
  // Spec block loaded → planner sees the actual it() body
  expect(task).toContain('TC-303 should render properties panel')
  expect(task).toContain("await $('//div[@id=\"props\"]')")

  await rm(runDir, { recursive: true, force: true })
  await rm(specRepo, { recursive: true, force: true })
}, 65000)

// --- iter>0: reads retry_error.json, iteration history visible to planner ---
it('iter>0: reads retry_error.json and includes iteration history in task', async () => {
  const runDir = await makeRunDir(1)
  // Add prior history
  await writeFile(
    join(runDir, 'context', 'iteration.json'),
    JSON.stringify({
      current: 1,
      max: 3,
      history: [{ iteration: 0, plan: { strategy: 'update_label' }, error: 'still failing' }],
    }),
  )

  const result = spawnSync('bash', [SCRIPT, runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT },
  })

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('SPAWN_MANIFEST:')

  const manifestPath = result.stdout.match(/SPAWN_MANIFEST:\s*(.+)/)?.[1]?.trim()
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  const task = manifest.requests[0].dispatch.args.task

  // Must include retry error context
  expect(task).toContain('element not found after fix')
  // Must include prior iteration history
  expect(task).toContain('update_label')

  await rm(runDir, { recursive: true, force: true })
}, 65000)

// --- --post: validates all required fields, writes fix_plan.json ---
it('--post: validates plan and writes fix_plan.json', async () => {
  const runDir = await makeRunDir(0)
  await writeFile(join(runDir, 'context', 'fix_plan_raw.json'), VALID_PLAN)

  const result = spawnSync('bash', [SCRIPT, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT },
  })

  expect(result.status).toBe(0)

  const plan = JSON.parse(await readFile(join(runDir, 'context', 'fix_plan.json'), 'utf8'))
  expect(plan.errorType).toBe('xpath_text_mismatch')
  expect(plan.strategy).toBe('update_label')
  expect(plan.locatorSnippet).toBeTruthy()
  expect(plan.confidence).toBe(0.9)

  // iteration.json history appended
  const iter = JSON.parse(await readFile(join(runDir, 'context', 'iteration.json'), 'utf8'))
  expect(iter.history).toHaveLength(1)
  expect(iter.history[0].plan.strategy).toBe('update_label')

  await rm(runDir, { recursive: true, force: true })
}, 65000)

// --- --post: malformed plan (missing required field) → clear error ---
it('--post: missing required field gives clear error', async () => {
  const runDir = await makeRunDir(0)
  const badPlan = JSON.stringify({ errorType: 'test', strategy: 'test' }) // missing fields
  await writeFile(join(runDir, 'context', 'fix_plan_raw.json'), badPlan)

  const result = spawnSync('bash', [SCRIPT, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT },
  })

  expect(result.status).not.toBe(0)
  expect(result.stderr + result.stdout).toMatch(/missing.*field|required.*field|locatorSnippet|targetFile/i)

  await rm(runDir, { recursive: true, force: true })
}, 65000)

// --- --post: sentinel <VERIFY_IN_BROWSER> passes validation, sets requiresBrowserVerification ---
it('--post: sentinel VERIFY_IN_BROWSER passes validation and tags plan', async () => {
  const runDir = await makeRunDir(0)
  const sentinelPlan = JSON.stringify({
    errorType: 'xpath_text_mismatch',
    strategy: 'update_label',
    targetFile: 'regression/login.spec.js',
    locatorSnippet: "await $('//div').waitForDisplayed()",
    oldValue: 'Login',
    newValue: '<VERIFY_IN_BROWSER>',
    rationale: 'Browser will confirm new label',
    confidence: 0.85,
  })
  await writeFile(join(runDir, 'context', 'fix_plan_raw.json'), sentinelPlan)

  const result = spawnSync('bash', [SCRIPT, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT },
  })

  expect(result.status).toBe(0)

  const plan = JSON.parse(await readFile(join(runDir, 'context', 'fix_plan.json'), 'utf8'))
  expect(plan.newValue).toBe('<VERIFY_IN_BROWSER>')
  expect(plan.requiresBrowserVerification).toBe(true)

  await rm(runDir, { recursive: true, force: true })
}, 65000)

// --- --post: malformed JSON from planner → clear error, not opaque crash ---
it('--post: invalid JSON from planner gives clear error', async () => {
  const runDir = await makeRunDir(0)
  await writeFile(join(runDir, 'context', 'fix_plan_raw.json'), 'not valid json {{{')

  const result = spawnSync('bash', [SCRIPT, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT },
  })

  expect(result.status).not.toBe(0)
  expect(result.stderr + result.stdout).toMatch(/invalid json|parse|malformed|invalid/i)

  await rm(runDir, { recursive: true, force: true })
}, 65000)

// --- --post: raw 0x0A in fix_plan_raw.json is re-encoded by validate-plan ---
it('--post: raw 0x0A in locatorSnippet is cleaned, fix_plan.json round-trips', async () => {
  const runDir = await makeRunDir(0)
  // Hand-build invalid JSON: raw 0x0A inside locatorSnippet
  const bad = '{"errorType":"xpath_text_mismatch","strategy":"update_label",' +
              '"targetFile":"regression/login.spec.js",' +
              '"locatorSnippet":"await $(\'//div\').click()\nawait $(\'//btn\').click()",' +
              '"oldValue":"Login","newValue":"Sign In",' +
              '"rationale":"renamed","confidence":0.9}'
  await writeFile(join(runDir, 'context', 'fix_plan_raw.json'), bad)

  const result = spawnSync('bash', [SCRIPT, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT },
  })

  expect(result.status).toBe(0)

  // fix_plan.json must round-trip through strict JSON parsing
  const fixPlanRaw = await readFile(join(runDir, 'context', 'fix_plan.json'), 'utf8')
  const parsed = JSON.parse(fixPlanRaw)
  expect(parsed.locatorSnippet).toContain('\n')        // post-parse JS string has 0x0A
  expect(parsed.locatorSnippet).toContain('//div')
  expect(parsed.locatorSnippet).toContain('//btn')

  await rm(runDir, { recursive: true, force: true })
}, 65000)
