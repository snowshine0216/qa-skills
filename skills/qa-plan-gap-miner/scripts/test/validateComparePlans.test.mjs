import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, statSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as fs from 'node:fs'
import { validateComparePlans } from '../lib/validateComparePlans.mjs'

function tmp() { return mkdtempSync(join(tmpdir(), 'vcp-')) }

describe('validateComparePlans', () => {
  it('ok=true when both plans exist with content', () => {
    const d = tmp()
    const a = join(d, 'a.md'); const b = join(d, 'b.md')
    writeFileSync(a, '# A'); writeFileSync(b, '# B')
    const out = validateComparePlans({ planAPath: a, planBPath: b }, fs)
    expect(out.ok).toBe(true)
    expect(out.warnings).toEqual([])
  })

  it('fails with clear error when plan A is missing', () => {
    const d = tmp()
    const b = join(d, 'b.md'); writeFileSync(b, '# B')
    const out = validateComparePlans({ planAPath: join(d, 'missing.md'), planBPath: b }, fs)
    expect(out.ok).toBe(false)
    expect(out.error).toMatch(/plan A not found/)
  })

  it('fails with clear error when plan B is missing', () => {
    const d = tmp()
    const a = join(d, 'a.md'); writeFileSync(a, '# A')
    const out = validateComparePlans({ planAPath: a, planBPath: join(d, 'missing.md') }, fs)
    expect(out.ok).toBe(false)
    expect(out.error).toMatch(/plan B not found/)
  })

  it('warns when a plan is empty but still returns ok=true', () => {
    const d = tmp()
    const a = join(d, 'a.md'); writeFileSync(a, '')
    const b = join(d, 'b.md'); writeFileSync(b, '# B')
    const out = validateComparePlans({ planAPath: a, planBPath: b }, fs)
    expect(out.ok).toBe(true)
    expect(out.warnings.some(w => /plan A.*empty/.test(w))).toBe(true)
  })
})
