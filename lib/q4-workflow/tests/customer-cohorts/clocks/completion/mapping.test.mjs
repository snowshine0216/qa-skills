import { describe, expect, it } from 'vitest'
import { STATUS_MAPPING_VERSION, defaultStatusMapping } from '../../../../customer-cohorts/clocks/completion/mapping.mjs'

describe('defaultStatusMapping', () => {
  it('returns a versioned mapping whose only Done display name is Done', () => {
    expect(STATUS_MAPPING_VERSION).toBe('customer-defect-trends-status-mapping/v1')
    expect(defaultStatusMapping()).toEqual({
      schemaVersion: STATUS_MAPPING_VERSION,
      id: 'status-mapping-v1',
      doneStatusNames: ['Done'],
    })
    expect(defaultStatusMapping().doneStatusNames).not.toContain('Closed')
    expect(defaultStatusMapping().doneStatusNames).not.toContain('Resolved')
  })

  it('returns a fresh mapping object each call', () => {
    expect(defaultStatusMapping()).not.toBe(defaultStatusMapping())
    const first = defaultStatusMapping()
    first.doneStatusNames = ['Closed']
    expect(defaultStatusMapping().doneStatusNames).toEqual(['Done'])
  })
})
