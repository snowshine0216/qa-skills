import { expect, it } from 'vitest'
import { stage2AmendmentAuthority } from '../../../stage-trust.mjs'

it('reads immutable transition through v5 authority before rejecting only absent v6 authority', async () => {
  await expect(stage2AmendmentAuthority()).rejects.toThrow('AMENDMENT_V6_INVALID')
}, 120000)
