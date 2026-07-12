import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPhase4aDescription } from '../lib/phaseDescriptions/phase4a.mjs'

const REF = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'references')

describe('phase 4a/4b contract carries matrix + roll-up-ban + common-setup rules', () => {
  it('the 4a prompt names the Applies-to matrix, the roll-up ban, and Common Setup', () => {
    const p = buildPhase4aDescription({ featureId: 'X', runDir: '/r', paths: { outputDraftPath: '/r/d.md' }, task: { priority_budget: { budget: 40 } }, featureTokenBlock: '' })
    expect(p).toMatch(/Applies to:/)
    expect(p).toMatch(/consistent across surfaces/i)  // the banned roll-up phrasing, referenced as banned
    expect(p).toMatch(/Common Setup|CS-1/)
  })
  it('the contract references select from platform_matrix verbatim', () => {
    expect(readFileSync(join(REF, 'phase4a-contract.md'), 'utf8')).toMatch(/platform_matrix/)
  })
})
