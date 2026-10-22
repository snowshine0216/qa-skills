import { describe, expect, it } from 'vitest'
import { reconcileUnits } from '../../lib/edited-plan/state.mjs'

const unit = (id, digest) => ({ id, title: id, sourceDigest: digest, excluded: false })
const paths = { outputFile: (id, attempt) => `/run/scenarios/${id}/edited-plan/attempts/${attempt}/result.json` }

describe('reconcileUnits history', () => {
  it('tombstones absent ids and allocates a fresh attempt when changed prose is reintroduced', () => {
    const prior = [{
      scenario_id: 'scenario-a', title: 'A', source_digest: 'digest-a1',
      status: 'pass', attempt: 1, output_file: '/old/result.json', result: { status: 'pass' },
    }]
    const withB = reconcileUnits([unit('scenario-b', 'digest-b')], prior, paths)
    expect(withB.find((row) => row.scenario_id === 'scenario-a')).toMatchObject({
      status: 'tombstoned', attempt: 1,
    })
    const reintroduced = reconcileUnits([unit('scenario-a', 'digest-a2')], withB, paths)
    expect(reintroduced.find((row) => row.scenario_id === 'scenario-a')).toMatchObject({
      status: 'pending', attempt: 2,
      output_file: '/run/scenarios/scenario-a/edited-plan/attempts/2/result.json',
    })
  })
})
