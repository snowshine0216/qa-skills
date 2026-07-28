// Unit coverage for objectPendingSelection.mjs — the Stage-5 "what still needs
// dispatching" seam extracted from runObjectCreation. Every predicate here used
// to be a closure inside that 268-line body, reachable only by driving the whole
// stage through a real run directory, so none of these rules had a direct pin.
import { describe, it, expect } from 'vitest'
import {
  TERMINAL_STATUSES,
  buildAttemptCounter,
  isRetryableComponentFailure,
  isPendingObject,
  allManifestItems,
  anyItemTerminal,
  splitPendingItems,
} from '../../lib/object-provisioning/objectPendingSelection.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../../lib/pipeline/stageLimits.mjs'

// A structurally valid failed component record — hasFailedComponent rejects
// anything that does not validate, so a hand-built stub cannot stand in.
const failedComponent = (id = 'c1') => ({
  component_id: id,
  verified_field: 'row_count',
  status: 'failed',
  verified_at: '2026-07-28T00:00:00.000Z',
  evidence_ref: 'screenshots/alpha-01.png',
})

const objectStart = (name, stage = 'object_creation') => ({ kind: 'object_start', stage, object_name: name })

describe('buildAttemptCounter', () => {
  it('counts only object_start events of the object_creation stage, per object name', () => {
    const { attemptCount } = buildAttemptCounter([
      objectStart('alpha'),
      objectStart('alpha'),
      objectStart('beta'),
    ])
    expect(attemptCount('alpha')).toBe(2)
    expect(attemptCount('beta')).toBe(1)
    expect(attemptCount('gamma')).toBe(0)
  })

  it('ignores object_start events belonging to another stage', () => {
    const { attemptCount } = buildAttemptCounter([
      objectStart('alpha', 'execution'),
      objectStart('alpha', 'object_creation'),
    ])
    expect(attemptCount('alpha')).toBe(1)
  })

  it('ignores events of another kind that name the same object', () => {
    const { attemptCount } = buildAttemptCounter([
      { kind: 'object_end', stage: 'object_creation', object_name: 'alpha' },
      objectStart('alpha'),
    ])
    expect(attemptCount('alpha')).toBe(1)
  })

  it('generationFor is the next generation — one past the attempts already made', () => {
    const { generationFor } = buildAttemptCounter([objectStart('alpha'), objectStart('alpha')])
    expect(generationFor('alpha')).toBe(3)
    expect(generationFor('fresh')).toBe(1)
  })
})

describe('isRetryableComponentFailure', () => {
  const zero = () => 0

  it('is true for a partial entry carrying a validated failed component, under budget', () => {
    expect(isRetryableComponentFailure({ name: 'a', status: 'partial', components: [failedComponent()] }, zero)).toBe(true)
  })

  it('is true for a failed entry carrying a validated failed component', () => {
    expect(isRetryableComponentFailure({ name: 'a', status: 'failed', components: [failedComponent()] }, zero)).toBe(true)
  })

  it('is false for a component-less partial entry — the pre-component-aware regression pin', () => {
    expect(isRetryableComponentFailure({ name: 'a', status: 'partial' }, zero)).toBe(false)
    expect(isRetryableComponentFailure({ name: 'a', status: 'partial', components: [] }, zero)).toBe(false)
  })

  it('is false once the object_start budget is exhausted', () => {
    const entry = { name: 'a', status: 'failed', components: [failedComponent()] }
    expect(isRetryableComponentFailure(entry, () => MAX_SPAWN_ATTEMPTS - 1)).toBe(true)
    expect(isRetryableComponentFailure(entry, () => MAX_SPAWN_ATTEMPTS)).toBe(false)
  })

  it('is false for a non-partial/failed status even with a failed component', () => {
    expect(isRetryableComponentFailure({ name: 'a', status: 'created', components: [failedComponent()] }, zero)).toBe(false)
  })
})

describe('isPendingObject', () => {
  const zero = () => 0

  it('every terminal status is not pending', () => {
    for (const status of TERMINAL_STATUSES) {
      expect(isPendingObject({ name: 'a', status }, zero)).toBe(false)
    }
  })

  it('a non-terminal status is pending — including off-enum values like "planned"', () => {
    expect(isPendingObject({ name: 'a', status: 'pending' }, zero)).toBe(true)
    expect(isPendingObject({ name: 'a', status: 'in_progress' }, zero)).toBe(true)
    expect(isPendingObject({ name: 'a', status: 'planned' }, zero)).toBe(true)
    expect(isPendingObject({ name: 'a' }, zero)).toBe(true)
  })

  it('the legacy created:true boolean makes a status-less entry non-pending', () => {
    expect(isPendingObject({ name: 'a', created: true }, zero)).toBe(false)
  })

  it('a retryable component failure re-opens an otherwise terminal entry', () => {
    expect(isPendingObject({ name: 'a', status: 'partial', components: [failedComponent()] }, zero)).toBe(true)
  })

  it('the two disjuncts are mutually exclusive: a retry candidate is always a TERMINAL status', () => {
    // partial/failed are the only statuses isRetryableComponentFailure accepts, and
    // both are in TERMINAL_STATUSES — so the first disjunct is false whenever the
    // second is true, and isPendingObject can never be satisfied by both at once.
    for (const status of ['partial', 'failed']) {
      const entry = { name: 'a', status, components: [failedComponent()] }
      expect(TERMINAL_STATUSES.has(status)).toBe(true)
      expect(isRetryableComponentFailure(entry, zero)).toBe(true)
    }
  })
})

describe('anyItemTerminal', () => {
  it('is driven by TERMINAL_STATUSES itself — every member counts as real work landed', () => {
    for (const status of TERMINAL_STATUSES) {
      expect(anyItemTerminal([{ name: 'a', status }])).toBe(true)
    }
  })

  it('counts the legacy created:true boolean', () => {
    expect(anyItemTerminal([{ name: 'a', created: true }])).toBe(true)
  })

  it('is false when every item is non-terminal — a first entry that was never pending', () => {
    expect(anyItemTerminal([{ name: 'a', status: 'pending' }, { name: 'b', status: 'planned' }])).toBe(false)
    expect(anyItemTerminal([])).toBe(false)
  })

  it('created:false does not count', () => {
    expect(anyItemTerminal([{ name: 'a', status: 'pending', created: false }])).toBe(false)
  })
})

describe('allManifestItems', () => {
  it('lists standalone files before strategy objects', () => {
    const items = allManifestItems({
      strategy_objects: [{ name: 'obj' }],
      standalone_files: [{ name: 'file' }],
    })
    expect(items.map((i) => i.name)).toEqual(['file', 'obj'])
  })

  it('tolerates either collection being absent', () => {
    expect(allManifestItems({})).toEqual([])
    expect(allManifestItems({ strategy_objects: [{ name: 'obj' }] }).map((i) => i.name)).toEqual(['obj'])
  })
})

describe('splitPendingItems', () => {
  it('keeps each collection separate and in manifest order', () => {
    const { standaloneFiles, strategyObjects } = splitPendingItems({
      standalone_files: [{ name: 'f1', status: 'created' }, { name: 'f2', status: 'pending' }],
      strategy_objects: [{ name: 'o1', status: 'pending' }, { name: 'o2', created: true }],
    }, () => 0)
    expect(standaloneFiles.map((f) => f.name)).toEqual(['f2'])
    expect(strategyObjects.map((o) => o.name)).toEqual(['o1'])
  })

  it('returns empty collections when the manifest carries neither key', () => {
    expect(splitPendingItems({}, () => 0)).toEqual({ standaloneFiles: [], strategyObjects: [] })
  })
})
