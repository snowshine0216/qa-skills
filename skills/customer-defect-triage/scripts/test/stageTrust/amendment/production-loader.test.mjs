import { expect, it } from 'vitest'
import { stage2AmendmentAuthority } from '../../../stage-trust.mjs'

it('reads immutable transition through v4 authority before rejecting only absent v5 authority', async () => {
  await expect(stage2AmendmentAuthority()).rejects.toThrow('AMENDMENT_V5_INVALID')
}, 120000)
