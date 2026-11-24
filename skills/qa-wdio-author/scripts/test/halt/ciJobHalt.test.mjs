import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isOperatorAskHalt } from '../../../../../lib/run-trace/operatorHalt.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import { ciHaltIdentity } from '../../lib/ci/ciIdentity.mjs'
import { ciJobHaltMarkdown, formatCiJobHalt } from '../../lib/halt/ciJobHalt.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const HALT_DOC = resolve(SKILL_ROOT, 'references', 'halt.md')
const IDENTITY = ciHaltIdentity(loadContractFixture('tc-shape'))

describe('formatCiJobHalt', () => {
  const halt = formatCiJobHalt({
    feature: 'BCIN-9122',
    runId: '20260824T000000Z-abcd1234',
    errors: ['--ci-job is required (no default)'],
    identity: IDENTITY,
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
    const markdown = ciJobHaltMarkdown(halt, IDENTITY)
    expect(markdown).toContain('leaf')
    expect(markdown).toContain('LibraryWeb_')
    expect(markdown).toMatch(/MultiJob/)
    expect(markdown).toContain(IDENTITY.configFile)
    expect(markdown).toContain(IDENTITY.storedBranch)
    expect(markdown).toContain(IDENTITY.triggerHead)
    expect(markdown).not.toContain('ItemInfo_Description')
    expect(markdown).not.toContain('BCED-5250')
    expect(markdown).toMatch(/Tester/)
    expect(markdown).toMatch(/TestURL/)
    expect(markdown).toMatch(/Password are not compared|Password is not compared|not compared/)
  })

  it('explains the stored Tester rule and both fixes', () => {
    const markdown = ciJobHaltMarkdown(halt, IDENTITY)
    expect(markdown).not.toMatch(/Stored Tester \/ TestURL \/ Password are not compared/)
    expect(markdown).toMatch(/Stored TestURL \/ Password are not compared/)
    expect(markdown).toMatch(/resets .*Tester.* every run/)
    expect(markdown).toMatch(/tests\/wdio\/constants\//)
  })
})

describe('references/halt.md ci-job-unconfirmed', () => {
  it('tells the operator stored ConfigFile can reset after a pipeline run', () => {
    const doc = readFileSync(HALT_DOC, 'utf8')
    expect(doc).toContain('ci-job-unconfirmed')
    expect(doc).toMatch(/contract `ci\.config_file`/)
    expect(doc).not.toMatch(/contract config basename/i)
    expect(doc).not.toContain('ItemInfo_Description.config.xml')
    expect(doc).toContain('CustomApp')
  })
})
