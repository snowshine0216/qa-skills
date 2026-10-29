import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { buildAdmissionResult, stableDigest } from '../lib/suite.mjs'
import { runGoldenSuite } from '../lib/goldenSuite.mjs'
import { renderHtmlReport } from '../lib/reportBuilder.mjs'

const corpusRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const suiteScript = join(corpusRoot, 'scripts', 'run-suite.mjs')
const runSuiteCli = suite => {
  const output = mkdtempSync(join(tmpdir(), 'knowledge-corpus-suite-'))
  try {
    const command = spawnSync(process.execPath, [suiteScript, '--suite', suite, '--offline', '--output', output], {
      encoding: 'utf8',
      timeout: NODE_TIMEOUT_MS,
    })
    return { ...command, json: command.stdout ? JSON.parse(command.stdout) : null }
  } finally {
    rmSync(output, { recursive: true, force: true })
  }
}

const caseRecord = (id, status = 'approved') => ({
  case_id: id,
  status,
  as_of: '2026-08-03T00:00:00.000Z',
  source: { artifact_id: `${id}-source`, digest: 'sha256:abc', source_kind: 'xmindmark' },
  leaves: [{ id: 'leaf', path: 'A > leaf' }],
  dispositions: status === 'approved'
    ? [{ leaf_id: 'leaf', disposition: 'mapped', obligation_id: 'O-LEAF', scenario_id: 'S-LEAF', evidence: 'A > leaf' }]
    : [],
  referencePlan: `Feature QA Plan (${id})\n\n## Pre-Requisites\n\n> No additional fixtures required.\n\n- Functional\n    * <P1> Scenario\n        - Act\n            - Outcome\n`,
})

describe('admission suite', () => {
  it('renders not-evaluated candidates with a neutral result class', () => {
    const html = renderHtmlReport([{
      suite: 'golden',
      cases: [{ case_id: 'BCIN-1', status: 'candidate', passed: null, metrics: {}, failures: [] }],
    }], [], [])

    expect(html).toContain('class="not-evaluated">NOT EVALUATED</td>')
    expect(html).not.toContain('class="pass">NOT EVALUATED</td>')
  })

  it('reports unadjudicated Golden candidates as not evaluated rather than passed', async () => {
    const result = await runGoldenSuite(corpusRoot)

    expect(result.summary).toMatchObject({
      total: 8, evaluated: 0, passed: 0, failed: 0, not_evaluated: 8,
    })
    expect(result.cases.every(record => record.evaluation_status === 'not_evaluated')).toBe(true)
    expect(result.cases.every(record => record.scored === false && record.passed === null)).toBe(true)
  })

  it('keeps approved and candidate counts distinct', () => {
    const result = buildAdmissionResult([caseRecord('BCIN-1'), caseRecord('BCIN-2', 'candidate')])
    expect(result.summary).toEqual({ approved: 1, admitted: 1, candidates: 1, rejectedApproved: 0 })
  })

  it('produces stable digests independent of object key insertion order', () => {
    expect(stableDigest({ a: 1, b: 2 })).toBe(stableDigest({ b: 2, a: 1 }))
  })

  it('accepts retrieval-all in the CLI and reports retrieval suites only', () => {
    const command = runSuiteCli('retrieval-all')

    expect(command.stderr).toBe('')
    expect(command.status).toBe(0)
    expect(command.json.suites.map(({ suite }) => suite)).toEqual(['phase0', 'phase45'])
  })

  it('includes Golden in all but fails closed while Golden candidates are not evaluated', () => {
    const command = runSuiteCli('all')

    expect(command.stderr).toBe('')
    expect(command.status).toBe(1)
    expect(command.json.passed).toBe(false)
    expect(command.json.suites.map(({ suite }) => suite)).toEqual(['phase0', 'phase45', 'golden'])
  })
})
