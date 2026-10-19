import { describe, expect, it } from 'vitest'
import { resolveValidationContext } from '../../lib/progress-tracking/progressContext.mjs'

describe('explicit progress validation context', () => {
  it('preserves explicit null access and object context without hidden configuration reads', async () => {
    const explicit = { coverageManifest: { coverage_contract_version: 2 }, envInfo: { project: 'SYNTHETIC' }, objectsAggregate: null, planAccess: null }
    expect(await resolveValidationContext('/nonexistent-synthetic-run', explicit)).toEqual(explicit)
  })
})
