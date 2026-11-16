// lib/strategy-test/tests/accountGateContract.test.mjs
// strategy-test must tell every run to gate its accounts before the browser opens.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'skills', 'strategy-test')
const read = (p) => readFileSync(join(SKILL, p), 'utf8')

describe('strategy-test account gate contract', () => {
  it('requires the gate in the credential contract and login topic', () => {
    for (const text of [read('SKILL.md'), read('interaction-skills/login.md')]) {
      expect(text).toContain('bin/strategy-test-account-gate')
      expect(text).toMatch(/Bypass all object security access checks/)
    }
  })

  it('carves the gate out of the no-REST rule explicitly', () => {
    const rule = read('SKILL.md').split('\n').find((l) => l.startsWith('- **REST API is forbidden'))
    expect(rule).toContain('strategy-test-account-gate')
  })
})
