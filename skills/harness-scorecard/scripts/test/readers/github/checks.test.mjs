import { describe, expect, it } from 'vitest'
import { firstCiGreen, restChecks } from '../../../lib/readers/github/checks.mjs'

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

// Shapes recorded from GET repos/{repo}/commits/{sha}/check-runs and /status (web-dossier, sanitized):
// a PR's first commit whose final commit was all green.
describe('restChecks', () => {
  const checkRuns = { total_count: 2, check_runs: [{ name: 'Dependency Review', status: 'completed', conclusion: 'success' }, { name: 'Analyze (ruby)', status: 'completed', conclusion: 'success' }] }
  const status = (state) => ({ state, statuses: [{ context: 'Is valid Jira item in the PR title?', state }, { context: 'automated-wdio-e2e-tests', state: 'success' }] })

  it('maps REST check runs and commit statuses onto the rollup shape firstCiGreen reads', () => {
    expect(firstCiGreen(restChecks(checkRuns, status('failure')))).toBe(false)
    expect(firstCiGreen(restChecks(checkRuns, status('success')))).toBe(true)
    expect(firstCiGreen(restChecks({ check_runs: [{ status: 'in_progress', conclusion: null }] }, { statuses: [] }))).toBeNull()
  })

  it('a commit with no check runs and no statuses has no checks', () => {
    expect(restChecks({ total_count: 0, check_runs: [] }, { state: 'pending', statuses: [] })).toEqual([])
  })
})
