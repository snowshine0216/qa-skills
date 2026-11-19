// SPEC-scorecard-areview success criterion 2 (T21): `status --metric areview.prod-precision
// --breakdown layer` separates rule, LLM and guardrail calls. The example run is collected with its
// three POSSIBLE PROD calls decided by each layer, then `run.sh status` runs as a real process over
// that data root.
import { readFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { collectCommand } from '../../lib/collector/collect.mjs'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { CASE, handRecord, makeRoot, runDir, withExampleRun, writeJson } from '../readers/areview/fixtureRoot.mjs'

const RUN_SH = join(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'), 'run.sh')
const status = (root, args) => spawnSync('bash', [RUN_SH, 'status', ...args], {
  env: { ...process.env, QA_SKILLS_MAIN_ROOT: root }, encoding: 'utf8', timeout: BASH_TIMEOUT_MS,
})

// The example run's SCRIPT call decided by a guardrail and its KNOWN call by a rule, both POSSIBLE PROD.
const threeLayers = (root) => {
  const path = join(runDir(root), 'review-summary.json')
  const summary = JSON.parse(readFileSync(path, 'utf8'))
  const edit = (c) => {
    if (c.caseId === CASE.script) return { ...c, class: 'POSSIBLE PROD', decidedBy: 'guardrail:G-PROD-FLOOR', handTo: 'qa-test' }
    if (c.caseId === CASE.known) return { ...c, class: 'POSSIBLE PROD', knownRef: null, decidedBy: 'rule:R-SERVER-ERR', handTo: 'qa-test' }
    return c
  }
  writeJson(path, { ...summary, cases: summary.cases.map(edit) })
}

describe('status --metric areview.prod-precision --breakdown layer (CLI)', () => {
  let root

  beforeEach(async () => {
    root = withExampleRun(makeRoot())
    threeLayers(root)
    writeJson(join(runDir(root), 'hand', 'prod.json'), handRecord(CASE.prod, 'FAIL PRODUCT', { class: 'PRODUCT' }))
    writeJson(join(runDir(root), 'hand', 'guard.json'), handRecord(CASE.script, 'PASS'))
    expect(await collectCommand(dataPaths(root), ['--sources', 'areview'])).toMatchObject({ exitCode: 0, rejected: 0 })
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('one group per layer: the LLM call confirmed, the guardrail call refuted, the rule call pending', () => {
    const out = status(root, ['--metric', 'areview.prod-precision', '--breakdown', 'layer', '--as-of', '2026-11-23'])
    expect(out.status).toBe(0)
    const groups = Object.fromEntries(JSON.parse(out.stdout).breakdown.map((g) => [g.key, g.result]))
    expect(Object.keys(groups).sort()).toEqual(['guardrail', 'llm', 'rule'])
    expect(groups.llm).toMatchObject({ k: 1, n: 1, pending: 0 })
    expect(groups.guardrail).toMatchObject({ k: 0, n: 1, pending: 0 })
    expect(groups.rule).toMatchObject({ n: 0, pending: 1 })
  }, 2 * BASH_TIMEOUT_MS)

  it('--breakdown rule groups by rule id; calls without one are —', () => {
    const out = status(root, ['--metric', 'areview.prod-precision', '--breakdown', 'rule', '--as-of', '2026-11-23'])
    expect(JSON.parse(out.stdout).breakdown.map((g) => g.key).sort()).toEqual(['R-SERVER-ERR', '—'])
  }, 2 * BASH_TIMEOUT_MS)
})
