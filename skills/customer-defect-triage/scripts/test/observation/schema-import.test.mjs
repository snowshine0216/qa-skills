import { expect, it } from 'vitest'
import { validateObservationBatch } from '../../lib/observation/schema.mjs'

it('exposes the observation schema from its structured domain path', () => {
  expect(validateObservationBatch({})).toEqual({ ok: false, errors: ['INVALID_DOCUMENT_KEYS'] })
})
