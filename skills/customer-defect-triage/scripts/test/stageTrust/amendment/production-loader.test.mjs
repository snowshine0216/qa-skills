import { expect, it } from 'vitest'
import { stage2AmendmentAuthority } from '../../../stage-trust.mjs'

it('reads immutable transition, v1, v2, and v3 authority before rejecting only absent v4 authority', async () => {
  await expect(stage2AmendmentAuthority()).rejects.toThrow('AMENDMENT_V4_INVALID')
})
