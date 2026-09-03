import { describe, it, expect } from 'vitest'
import { silentInMenuCoordinates } from '../../lib/clarification/applicability.mjs'
import { COMPOSE, CONSUME, overlaySpine, proposal } from './fixtures.mjs'

describe('silentInMenuCoordinates', () => {
  it('treats in-menu silence as an applicability gap', () => {
    const silent = silentInMenuCoordinates(
      overlaySpine(['compose', 'consume']),
      [proposal({ coverage_coordinates: [{ ...COMPOSE }] })],
    )
    expect(silent).toEqual([CONSUME])
  })

  it('does not re-ask coordinates already marked not-applicable, out-of-scope, or deferred', () => {
    const spine = overlaySpine(['compose', 'consume'], {
      'not-applicable': [{ token: 'Overlay-Canvas', mode: 'consume' }],
    })
    expect(silentInMenuCoordinates(spine, [proposal({ coverage_coordinates: [{ ...COMPOSE }] })])).toEqual([])
  })
})
