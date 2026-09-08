import { describe, expect, it } from 'vitest'
import { implementationTokenSpineValueFailures } from '../../lib/spine/spineValueProductLanguage.mjs'

function spineWithValues(values) {
  return { dimensions: [{ id: 'template-prompt-save-as', values }] }
}

describe('implementationTokenSpineValueFailures', () => {
  it('passes product-language values including single PascalCase type names', () => {
    const spine = spineWithValues([
      'keep existing template prompt',
      'Integer',
      'HTML',
      'DateTime',
    ])
    expect(implementationTokenSpineValueFailures(spine)).toEqual([])
  })

  it('fails skip SetTemplate and SetTemplate from grid', () => {
    const spine = spineWithValues(['skip SetTemplate', 'SetTemplate from grid'])
    const failures = implementationTokenSpineValueFailures(spine)
    expect(failures.some((failure) => failure.includes('skip SetTemplate'))).toBe(true)
    expect(failures.some((failure) => failure.includes('SetTemplate from grid'))).toBe(true)
  })

  it('fails a value that contains an IMPLEMENTATION_TOKENS substring', () => {
    const spine = spineWithValues(['call internal api'])
    expect(implementationTokenSpineValueFailures(spine).some((failure) => failure.includes('call internal api'))).toBe(true)
  })

  it('reads object-form spine values without mutating the source', () => {
    const spine = { dimensions: [{ id: 'x', values: [{ value: 'skip SetTemplate', source: 'resolver' }] }] }
    expect(implementationTokenSpineValueFailures(spine).some((failure) => failure.includes('skip SetTemplate'))).toBe(true)
    expect(spine).toEqual({ dimensions: [{ id: 'x', values: [{ value: 'skip SetTemplate', source: 'resolver' }] }] })
  })
})
