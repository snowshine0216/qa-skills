import { expect, test } from 'vitest'
import { retainPendingManifest } from '../../lib/cli/io.mjs'

test('artifact retention bypasses complete/missing snapshots without observing files', async () => {
  for (const result of [{ id: 'report', snapshot: { phase: 'draft' } }, { id: 'report' }]) {
    expect(await retainPendingManifest(result, '/unused')).toBe(result)
  }
})
