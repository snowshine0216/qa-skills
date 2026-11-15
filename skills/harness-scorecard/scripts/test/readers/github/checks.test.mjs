import { describe, expect, it } from 'vitest'
import { firstCiGreen } from '../../../lib/readers/github/checks.mjs'

// Shapes recorded from `gh pr view --json statusCheckRollup` (mstr-kiai/web-dossier, sanitized).
const run = (conclusion, status = 'COMPLETED') => ({ __typename: 'CheckRun', name: 'Analyze', status, conclusion })
const context = (state) => ({ __typename: 'StatusContext', context: 'automated-wdio-e2e-tests', state })

describe('firstCiGreen', () => {
  it('is true when every completed check on the head commit succeeded', () => {
    expect(firstCiGreen([run('SUCCESS'), run('NEUTRAL'), run('SKIPPED'), context('SUCCESS')])).toBe(true)
  })

  it('is false when any check failed, even next to a pending one', () => {
    expect(firstCiGreen([run('SUCCESS'), context('FAILURE')])).toBe(false)
    expect(firstCiGreen([run('TIMED_OUT'), run(null, 'IN_PROGRESS')])).toBe(false)
    expect(firstCiGreen([context('ERROR')])).toBe(false)
  })

  it('is null while a check is still pending', () => {
    expect(firstCiGreen([run('SUCCESS'), run(null, 'IN_PROGRESS')])).toBeNull()
    expect(firstCiGreen([run('SUCCESS'), context('PENDING')])).toBeNull()
  })

  it('is null when there are no checks at all', () => {
    expect(firstCiGreen([])).toBeNull()
    expect(firstCiGreen(null)).toBeNull()
  })
})
