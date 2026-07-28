// B3 — the trace's own reason codes, and the boundary between them and the
// product's defect taxonomy.
//
// Decision 10: defect-detection/errorCodes.mjs describes what the PRODUCT did —
// PRODUCT_GAP, UI_CONTROL_ABSENT. These describe what the PIPELINE did. Merging
// the two makes "6 errors" unreadable, because you cannot tell a crashed stage
// from a missing UI control.
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TRACE_REASON_CODES, reasonFor } from '../../lib/trace/reasonCodes.mjs'
import { outcomeCodeOf } from '../../../../../lib/run-trace/errorAnalysis.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const TRACE_LIB = join(HERE, '..', '..', 'lib', 'trace')

describe('TRACE_REASON_CODES', () => {
  // errorAnalysis.mjs groups a step by its reason's LEADING TOKEN, matched with
  // /^([a-z][a-z0-9_]*):\s/. A code that does not match groups under `null`
  // alongside every uncoded prose reason in the run — the exact flattening the
  // taxonomy exists to prevent.
  it('every code is shaped so errorAnalysis can read it back', () => {
    for (const code of TRACE_REASON_CODES) {
      expect(outcomeCodeOf(reasonFor(code, 'some detail'))).toBe(code)
    }
  })

  it('has no duplicates', () => {
    expect(new Set(TRACE_REASON_CODES).size).toBe(TRACE_REASON_CODES.length)
  })

  it('is frozen', () => {
    expect(Object.isFrozen(TRACE_REASON_CODES)).toBe(true)
  })
})

describe('reasonFor', () => {
  it('formats code and detail so the code is the leading token', () => {
    expect(reasonFor('session_close_failed', 'EACCES')).toBe('session_close_failed: EACCES')
  })

  // An unknown code would silently produce an ungrouped reason, which is the
  // silence this step removes reappearing one level up.
  it('refuses a code that is not in the enum', () => {
    expect(() => reasonFor('made_up_code', 'x')).toThrow(/made_up_code/)
  })

  it('refuses an empty detail — a coded shrug is still a shrug', () => {
    expect(() => reasonFor('session_close_failed', '')).toThrow(/detail/)
    expect(() => reasonFor('session_close_failed', null)).toThrow(/detail/)
  })
})

describe('taxonomy boundary (decision 10)', () => {
  const traceModules = readdirSync(TRACE_LIB)
    .filter((name) => name.endsWith('.mjs') && statSync(join(TRACE_LIB, name)).isFile())

  it('has trace modules to check', () => {
    expect(traceModules.length).toBeGreaterThan(0)
  })

  it('no trace module imports the product defect taxonomy', () => {
    for (const name of traceModules) {
      const source = readFileSync(join(TRACE_LIB, name), 'utf8')
      expect(source, `${name} imports defect-detection/errorCodes.mjs`).not.toMatch(/from\s+['"].*defect-detection\/errorCodes\.mjs['"]/)
    }
  })

  it('no trace reason code collides with a product defect code', async () => {
    const { ERROR_CODES } = await import('../../lib/defect-detection/errorCodes.mjs')
    const product = new Set(ERROR_CODES.map((code) => String(code).toLowerCase()))
    expect(product.size).toBeGreaterThan(0)
    for (const code of TRACE_REASON_CODES) expect(product.has(code)).toBe(false)
  })
})
