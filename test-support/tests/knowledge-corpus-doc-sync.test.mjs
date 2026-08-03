import { describe, expect, it } from 'vitest'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { verifyDocumentation } from '../knowledge-corpus-doc-sync.mjs'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

describe('knowledge corpus documentation sync', () => {
  it('keeps commands, ownership contracts, runbooks, and local links synchronized', async () => {
    const result = await verifyDocumentation(repoRoot)
    expect(result.valid, result.errors.join('\n')).toBe(true)
    expect(result.checked_contracts).toBeGreaterThanOrEqual(8)
    expect(result.broken_links).toEqual([])
  })
})
