// Unit coverage for objectFreshnessReconcile.mjs's persist decision. This rule
// existed only as a seven-line comment inside runObjectCreation explaining why
// identity comparison would be wrong; it is now a reachable function, so the
// trap it describes can be demonstrated rather than asserted in prose.
import { describe, it, expect } from 'vitest'
import { reconcileNeedsPersist } from '../../lib/object-provisioning/objectFreshnessReconcile.mjs'

const manifest = () => ({
  schema_version: 'v1',
  strategy_objects: [{ name: 'alpha', status: 'pending' }, { name: 'beta', status: 'created' }],
  standalone_files: [{ name: 'data.csv', status: 'created' }],
})

describe('reconcileNeedsPersist', () => {
  it('is false for a fresh object graph with identical content — the whole point of the rule', () => {
    const current = manifest()
    // reconcileObjectsToCreate ALWAYS returns a new top-level object for a v3
    // manifest, spreading strategy_objects/standalone_files through .map()
    // unconditionally. So the naive identity check IS true here...
    const reconciled = structuredClone(current)
    expect(reconciled !== current).toBe(true)
    // ...and would force a commit-lock write on every v3 resume. Value comparison does not.
    expect(reconcileNeedsPersist(reconciled, current)).toBe(false)
  })

  it('is true when a single nested status actually changed', () => {
    const current = manifest()
    const reconciled = structuredClone(current)
    reconciled.strategy_objects[0].status = 'out_of_scope'
    expect(reconcileNeedsPersist(reconciled, current)).toBe(true)
  })

  it('is true when an entry is added or dropped', () => {
    const current = manifest()
    const added = structuredClone(current)
    added.strategy_objects.push({ name: 'gamma', status: 'pending' })
    expect(reconcileNeedsPersist(added, current)).toBe(true)

    const dropped = structuredClone(current)
    dropped.standalone_files = []
    expect(reconcileNeedsPersist(dropped, current)).toBe(true)
  })

  it('is reflexive on the very same reference', () => {
    const current = manifest()
    expect(reconcileNeedsPersist(current, current)).toBe(false)
  })
})
