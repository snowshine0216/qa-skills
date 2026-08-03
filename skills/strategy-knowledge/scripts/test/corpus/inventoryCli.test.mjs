import { describe, expect, it } from 'vitest'
import { parseInventoryArgs } from '../../lib/corpus/inventoryCli.mjs'

describe('release inventory CLI arguments', () => {
  it('does not reinterpret --release as the knowledge root when --knowledge is omitted', () => {
    expect(parseInventoryArgs(['--release', '26.08', '--evidence', 'report.json'])).toEqual({
      release: '26.08', knowledge: 'knowledge', evidence: 'report.json', help: false,
    })
  })

  it('rejects missing option values', () => {
    expect(() => parseInventoryArgs(['--release'])).toThrow('requires a value')
  })
})
