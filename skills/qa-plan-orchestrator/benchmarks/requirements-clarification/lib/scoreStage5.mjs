import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { prepareContextDir } from '../../../../qa-browser-test/scripts/lib/pipeline/initScaffold.mjs'
import { resolveExecutionContractForRun } from '../../../../qa-browser-test/scripts/lib/coverage-contract/manifestGeneration.mjs'
import { buildV3Manifest } from '../../../../qa-browser-test/scripts/lib/coverage-contract/executionContractV3.mjs'
import { confirmInputs } from '../../../../qa-wdio-author/scripts/lib/inputs/confirmInputs.mjs'
import { parseArgs } from '../../../../qa-wdio-author/scripts/lib/cli/parseArgs.mjs'
import { loadAuthorConfig } from '../../../../qa-wdio-author/scripts/lib/cli/loadConfig.mjs'
import { defaultTask } from '../../../../qa-wdio-author/scripts/lib/pipeline/runState.mjs'
import { e2eSuggestionsExtractPath } from '../../../../qa-wdio-author/scripts/lib/contract/paths.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PUBLISHED = join(HERE, '../fixtures/published')
const CONFIG = loadAuthorConfig()

function fixtureDir(name) {
  return join(PUBLISHED, name)
}

async function scoreBrowser(planDir, flags) {
  const runDir = mkdtempSync(join(tmpdir(), 'qpo-s5-browser-'))
  try {
    await prepareContextDir({ runDir, qaPlan: join(planDir, 'qa_plan_final.md') })
    const env = {
      QA_EXECUTION_CONTRACT_MODE: flags.execution_mode || 'enforce',
      ...(flags.legacy ? { QA_CLARIFICATION_LEGACY: '1' } : {}),
    }
    let ok = true
    try {
      await resolveExecutionContractForRun(runDir, env)
    } catch {
      ok = false
    }
    const copied = existsSync(join(runDir, 'context', 'qa_clarification_closure.json'))
    let stamped = false
    let closure = null
    let manifest = null
    if (copied && ok) {
      closure = JSON.parse(readFileSync(join(runDir, 'context', 'qa_clarification_closure.json'), 'utf8'))
      manifest = buildV3Manifest({
        execution_contract_schema_version: 4,
        feature_id: closure.feature_id,
        plan_sha256: closure.plan_sha256,
        clarification_sha256: closure.clarification_sha256,
        campaigns: [],
        manual_gates: [],
      })
      stamped = manifest.clarification_sha256 === closure.clarification_sha256
    }
    return { ok, copied, stamped, runDir, closure, manifest }
  } catch (error) {
    rmSync(runDir, { recursive: true, force: true })
    throw error
  }
}

async function scoreWdio(planDir, flags) {
  const runDir = mkdtempSync(join(tmpdir(), 'qpo-s5-wdio-'))
  const argv = [
    'WIDGET-1',
    '--qa-plan', join(planDir, 'qa_plan_final.md'),
    '--automation-user', 'eligible',
    ...(flags.legacy ? ['--legacy-plan'] : []),
  ]
  const parsed = parseArgs(argv, CONFIG)
  const result = await confirmInputs({
    task: defaultTask('WIDGET-1', parsed),
    parsed,
    mainRoot: runDir,
    feature: 'WIDGET-1',
    runDir,
  })
  return {
    ok: result.missing.length === 0,
    table: existsSync(e2eSuggestionsExtractPath(runDir)),
    missing: result.missing,
    runDir,
  }
}

export async function scoreStage5(kase) {
  const flags = kase.input.consumer || {}
  const planDir = mkdtempSync(join(tmpdir(), 'qpo-s5-plan-'))
  let browser
  let wdio
  try {
    cpSync(fixtureDir(flags.fixture), planDir, { recursive: true })
    browser = await scoreBrowser(planDir, flags)
    wdio = await scoreWdio(planDir, flags)
    return {
      consumer_ok: browser.ok && wdio.ok,
      wdio_input_ok: wdio.ok,
      fallback_used: Boolean(flags.legacy) && !browser.copied && browser.ok,
      table_fallback_used: wdio.table,
      clarification_required_under_mode_off: flags.execution_mode === 'off',
      stamped_digest_matches: browser.stamped,
    }
  } finally {
    rmSync(planDir, { recursive: true, force: true })
    if (browser?.runDir) rmSync(browser.runDir, { recursive: true, force: true })
    if (wdio?.runDir) rmSync(wdio.runDir, { recursive: true, force: true })
  }
}
