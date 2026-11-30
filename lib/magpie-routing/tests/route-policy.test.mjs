import { execFile } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'

import { NODE_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'
import { resolveRoute } from '../route-policy.mjs'

const execFileAsync = promisify(execFile)
const testDir = dirname(fileURLToPath(import.meta.url))
const cli = resolve(testDir, '../cli/route.mjs')

const cases = [
  ['qa-wdio-author', 'analyze', 'group/qa-opus-high'],
  ['qa-wdio-author', 'author', 'group/qa-opus-high'],
  ['qa-wdio-fix-jobs', 'hard-diagnosis', 'group/qa-opus-high'],
  ['qa-wdio-fix-jobs', 'standard-fix', 'group/qa-opus-high'],
  ['qa-wdio-fix-jobs', 'possible-assertion-change', 'group/qa-opus-high'],
  ['qa-wdio-fix-jobs', 'assertion-change', 'group/qa-opus-high'],
  ['qa-wdio-fix-jobs', 'approved-locator', 'group/qa-sonnet-high'],
  ['qa-wdio-fix-jobs', 'approved-interaction', 'group/qa-sonnet-high'],
  ['automation-review', 'judge', 'group/qa-judge'],
  ['automation-review', 'judge-repair', 'group/qa-judge'],
  ['automation-review', 'synth', 'group/qa-sonnet-medium'],
  ['automation-review', 'pattern-notes', 'group/qa-sonnet-medium'],
  ['automation-review', 'synth-repair', 'group/qa-sonnet-medium'],
  ['automation-review', 'hand', 'group/qa-sonnet-high'],
  ['automation-review', 'hand-retry', 'group/qa-sonnet-high'],
  ['automation-review', 'file-handoff', 'group/qa-sonnet-medium'],
  ['automation-review', 'jira-handoff', 'group/qa-sonnet-medium'],
  ['automation-review', 'approved-locator-fix', 'group/qa-sonnet-high'],
  ['automation-review', 'approved-interaction-fix', 'group/qa-sonnet-high'],
  ['defect-verify', 'build-inclusion', 'group/qa-sonnet-medium'],
  ['defect-verify', 'case-list', 'group/qa-opus-medium'],
  ['defect-verify', 'browser-confirm', 'group/qa-sonnet-high'],
  ['qa-test-plan', 'draft', 'group/qa-opus-medium'],
  ['qa-test-plan', 'regular-scope', 'group/qa-sonnet-high'],
  ['qa-test-plan', 'merge-hard-scope', 'group/qa-opus-medium'],
  ['qa-test-run', 'execute-approved-plan', 'group/qa-sonnet-high'],
  ['qa-test-run', 'strategy-browser', 'group/qa-sonnet-high'],
  ['qa-test-run', 'defect-write-up', 'group/qa-opus-medium'],
  ['build-inclusion', 'prove-merged-pr', 'group/qa-sonnet-medium'],
  ['jira-cli', 'search', 'group/qa-sonnet-medium'],
  ['jira-cli', 'transition', 'group/qa-sonnet-medium'],
  ['jira-cli', 'evidence-comment', 'group/qa-sonnet-medium'],
  ['strategy-test', 'browser', 'group/qa-sonnet-high'],
  ['strategy-test', 'hard-authoring', 'group/qa-opus-medium'],
]

describe('Magpie route policy', () => {
  it.each(cases)('maps %s %s to %s', (skill, stage, expected) => {
    expect(resolveRoute({ skill, stage })).toBe(expected)
  })

  it.each([
    ['qa-wdio-author', 'fix'],
    ['qa-wdio-fix-jobs', 'fix'],
    ['automation-review', 'repair'],
    ['strategy-test', 'strategy-browser'],
  ])('rejects unknown or ambiguous stage %s %s', (skill, stage) => {
    expect(() => resolveRoute({ skill, stage })).toThrow(
      `No Magpie route for skill "${skill}" at explicit stage "${stage}"`,
    )
  })
})

describe('route CLI', () => {
  it('prints the selected group reference', async () => {
    const result = await execFileAsync(process.execPath, [cli, 'qa-wdio-author', 'author'], {
      timeout: NODE_TIMEOUT_MS,
    })
    expect(result.stdout).toBe('group/qa-opus-high\n')
    expect(result.stderr).toBe('')
  })

  it('prints a usage error when the stage is missing', async () => {
    const error = await execFileAsync(process.execPath, [cli, 'qa-wdio-author'], {
      timeout: NODE_TIMEOUT_MS,
    }).catch((caught) => caught)
    expect(error.code).toBe(2)
    expect(error.stderr).toContain('Usage: route.mjs <skill> <explicit-stage>')
  })

  it('reports an unknown stage without selecting a fallback', async () => {
    const error = await execFileAsync(process.execPath, [cli, 'qa-wdio-fix-jobs', 'fix'], {
      timeout: NODE_TIMEOUT_MS,
    }).catch((caught) => caught)
    expect(error.code).toBe(2)
    expect(error.stdout).toBe('')
    expect(error.stderr).toContain(
      'No Magpie route for skill "qa-wdio-fix-jobs" at explicit stage "fix"',
    )
  })
})

describe('MATRIX_ROWS', () => {
  it('lists each skill row with its stages and group, matching resolveRoute', async () => {
    const { MATRIX_ROWS, resolveRoute: resolve } = await import('../route-policy.mjs')
    expect(MATRIX_ROWS.length).toBeGreaterThan(10)
    expect(MATRIX_ROWS[0]).toEqual({ skill: 'qa-wdio-author', stages: ['analyze', 'author'], group: 'group/qa-opus-high' })
    MATRIX_ROWS.forEach(({ skill, stages, group }) =>
      stages.forEach((stage) => expect(resolve({ skill, stage })).toBe(group)),
    )
    expect(Object.isFrozen(MATRIX_ROWS)).toBe(true)
    expect(Object.isFrozen(MATRIX_ROWS[0].stages)).toBe(true)
  })
})
