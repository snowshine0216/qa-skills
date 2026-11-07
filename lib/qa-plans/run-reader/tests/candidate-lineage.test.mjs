import { expect, it } from 'vitest'
import { candidateLineage } from '../candidate-lineage.mjs'

const origin = run => JSON.stringify({ candidateOrigins: { 'DC-1': { run, id: 'DC-1' } } })

it.each(['BCIN-1140/20261107-1616', 'BCIN-1140-authoring/20261107-1616', 'BCIN-1140-web/run.a_1'])
('accepts the candidate origin run %s', run => {
  expect(candidateLineage(origin(run), 'DC-1')).toMatchObject({ code: null, originalCandidate: { run, id: 'DC-1' } })
})

it.each(['BCIN-1140-Web/r', 'BCIN-1140-2/r', 'BCIN-1140_web/r', '../x/r', 'BCIN-1140-web/../r', 'BCIN-1140-web', 'BCIN-1140-web/r/s'])
('rejects the malformed candidate origin run %s', run => {
  expect(candidateLineage(origin(run), 'DC-1')).toEqual({ code: 'CANDIDATE_ORIGIN_INVALID', originalCandidate: null })
})
