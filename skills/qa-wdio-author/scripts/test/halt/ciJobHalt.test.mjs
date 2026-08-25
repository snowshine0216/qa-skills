import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isOperatorAskHalt } from '../../../../../lib/run-trace/operatorHalt.mjs'
import { WDIO_BRANCH } from '../../lib/plan/authoringTargets.mjs'
import { ciJobHaltMarkdown, formatCiJobHalt } from '../../lib/halt/ciJobHalt.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const HALT_DOC = resolve(SKILL_ROOT, 'references', 'halt.md')

describe('formatCiJobHalt', () => {
  const halt = formatCiJobHalt({
    feature: 'BCED-5250',
    runId: '20260824T000000Z-abcd1234',
    errors: ['--ci-job is required (no default)'],
  })

  it('packs missing and must-match fail under ci-job-unconfirmed', () => {
    expect(halt).toContain('HALT_REASON: ci-job-unconfirmed')
    expect(halt).toContain('PHASE: ci_job')
    expect(halt).toContain('NEXT_ACTION:')
    expect(halt).toContain('--ci-job')
    expect(halt).toContain('--resume')
    expect(halt).toContain('--run-id 20260824T000000Z-abcd1234')
    expect(isOperatorAskHalt(halt)).toBe(true)
  })

  it('tells the operator to copy a leaf job and not to compare stored secrets', () => {
    const markdown = ciJobHaltMarkdown(halt)
    expect(markdown).toContain('leaf')
    expect(markdown).toContain('LibraryWeb_')
    expect(markdown).toMatch(/MultiJob/)
    expect(markdown).toContain('ItemInfo_Description.config.xml')
    expect(markdown).toContain('m2021')
    expect(markdown).toContain(WDIO_BRANCH)
    expect(markdown).toMatch(/Tester/)
    expect(markdown).toMatch(/TestURL/)
    expect(markdown).toMatch(/Password are not compared|Password is not compared|not compared/)
  })
})

describe('references/halt.md ci-job-unconfirmed', () => {
  it('tells the operator stored ConfigFile can reset to CustomApp after a pipeline run', () => {
    const doc = readFileSync(HALT_DOC, 'utf8')
    expect(doc).toContain('ci-job-unconfirmed')
    expect(doc).toContain('ItemInfo_Description.config.xml')
    expect(doc).toContain('CustomApp')
  })
})
