import { describe, it, expect } from 'vitest'
import { PILOT_SEGMENT, pilotFolderName, isPilotDir } from '../../lib/pilot/pilotDir.mjs'
import { isVerifyRunDir } from '../../lib/verify/runDir.mjs'

const DIR = '/main/output/defect-verify/_pilot/20261125T0310Z-claude'

describe('pilotFolderName', () => {
  it('names the run <yyyymmddThhmmZ>-<runtime> in UTC', () => {
    expect(pilotFolderName({ now: new Date('2026-11-25T03:10:59Z'), runtime: 'claude' })).toBe('20261125T0310Z-claude')
  })
  it('rejects a bad runtime or date', () => {
    expect(() => pilotFolderName({ now: new Date('x'), runtime: 'claude' })).toThrow(/now/)
    expect(() => pilotFolderName({ now: new Date(), runtime: '../x' })).toThrow(/runtime/)
  })
})

describe('isPilotDir', () => {
  it('accepts an absolute path ending in output/defect-verify/_pilot/<run>', () => {
    expect(PILOT_SEGMENT).toBe('_pilot')
    expect(isPilotDir(DIR)).toBe(true)
    expect(isPilotDir(`${DIR}-2`)).toBe(true)
  })
  it('rejects relative, traversal, per-defect and nested paths', () => {
    for (const bad of ['output/defect-verify/_pilot/20261125T0310Z-claude', `${DIR}/x`, '/main/output/defect-verify/BCVE-1/20261125T0310Z-claude', '/m/output/defect-verify/_pilot/../20261125T0310Z-claude', undefined]) {
      expect(isPilotDir(bad)).toBe(false)
    }
  })
  it('is never a per-defect run folder', () => {
    expect(isVerifyRunDir(DIR)).toBe(false)
  })
})
