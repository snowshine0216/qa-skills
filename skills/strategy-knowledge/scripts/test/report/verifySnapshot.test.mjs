import { describe, expect, it } from 'vitest'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { verifyPreviousSnapshot } from '../../verify-snapshot.mjs'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')

describe('snapshot rollback rehearsal', () => {
  it('loads the prior evaluation twice without mutating its digest', async () => {
    const result = await verifyPreviousSnapshot(repoRoot)
    expect(result.valid).toBe(true)
    expect(result.immutable).toBe(true)
    expect(result.unchanged).toBe(true)
    expect(result.network_attempts).toBe(0)
  })
})
