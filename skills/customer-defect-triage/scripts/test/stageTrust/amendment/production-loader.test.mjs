import { expect, it } from 'vitest'
import { stage2AmendmentAuthority } from '../../../stage-trust.mjs'

it('reads immutable transition, v1, and v2 authority before rejecting only absent v3 authority', async () => {
  await expect(stage2AmendmentAuthority()).rejects.toThrow('AMENDMENT_V3_INVALID')
})
