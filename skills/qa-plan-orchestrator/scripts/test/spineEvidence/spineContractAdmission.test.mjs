import { describe, expect, it } from 'vitest'
import { resolveSpineCoverageContractVersion } from '../../lib/spineEvidence/spineContractAdmission.mjs'

describe('strict spine contract admission', () => {
  it.each([undefined, null, 0])('stamps fresh version %s to v1', (version) => {
    expect(resolveSpineCoverageContractVersion({ wasFinalized: false, version })).toBe(1)
  })

  it('rejects unsupported fresh versions', () => {
    expect(() => resolveSpineCoverageContractVersion({ wasFinalized: false, version: 2 })).toThrow(/unsupported.*2/i)
  })

  it('grandfathers only already-finalized unstamped legacy runs', () => {
    expect(resolveSpineCoverageContractVersion({ wasFinalized: true, version: undefined })).toBe(null)
    expect(() => resolveSpineCoverageContractVersion({ wasFinalized: true, version: 0 })).toThrow(/unsupported/i)
    expect(resolveSpineCoverageContractVersion({ wasFinalized: true, version: 1 })).toBe(1)
  })
})
