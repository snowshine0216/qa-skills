import { describe, expect, it } from 'vitest'
import { inspectSource } from '../functional-size-gate.mjs'

describe('functional size gate', () => {
  it('rejects modules over 200 lines and functions over 50 lines', () => {
    const moduleResult = inspectSource('large.mjs', Array.from({ length: 201 }, (_, index) => `const x${index} = 1`).join('\n'))
    const functionResult = inspectSource('fn.mjs', `function oversized() {\n${Array.from({ length: 51 }, () => '  work()').join('\n')}\n}`)
    expect(moduleResult.violations[0].kind).toBe('module')
    expect(functionResult.violations.some(({ kind }) => kind === 'function')).toBe(true)
  })
})
