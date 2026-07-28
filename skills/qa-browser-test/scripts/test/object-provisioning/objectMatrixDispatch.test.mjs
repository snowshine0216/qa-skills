// Unit coverage for objectMatrixDispatch.mjs's pure decisions. The F6
// zero-object-page rule was previously asserted only by RESTATING the logic in
// subObjectV1.test.mjs ("the runObjectCreation pageDone logic: ..."), because the
// real predicate was a closure inside runObjectCreation. It is now importable,
// so that restatement can be replaced by a call to the production function.
import { describe, it, expect } from 'vitest'
import {
  pageIsDone,
  matrixAnyCreated,
  buildMatrixSpawnManifest,
} from '../../lib/object-provisioning/objectMatrixDispatch.mjs'

const unit = (pageId, objects, extra = {}) => ({ pageId, label: `${pageId} label`, chapter: 1, objects, ...extra })

describe('pageIsDone', () => {
  it('F6: a zero-object page is done — there is no work to do on it', () => {
    expect(pageIsDone(unit('p1', []))).toBe(true)
  })

  it('is done when every object carries created:true', () => {
    expect(pageIsDone(unit('p1', [{ id: 'a', created: true }, { id: 'b', created: true }]))).toBe(true)
  })

  it('is not done when any object is uncreated', () => {
    expect(pageIsDone(unit('p1', [{ id: 'a', created: true }, { id: 'b' }]))).toBe(false)
    expect(pageIsDone(unit('p1', [{ id: 'a', created: false }]))).toBe(false)
  })
})

describe('matrixAnyCreated', () => {
  it('is true as soon as one object on one page was created', () => {
    expect(matrixAnyCreated([unit('p1', [{ id: 'a' }]), unit('p2', [{ id: 'b', created: true }])])).toBe(true)
  })

  it('is false when nothing was created anywhere', () => {
    expect(matrixAnyCreated([unit('p1', [{ id: 'a' }]), unit('p2', [])])).toBe(false)
    expect(matrixAnyCreated([])).toBe(false)
  })

  it('keys on created:true ALONE — a status-only "created" does not count', () => {
    // Deliberately narrower than the legacy path's anyItemTerminal, which also
    // counts created/partial/failed/out_of_scope statuses. Pinned so the two
    // are not silently reconciled.
    expect(matrixAnyCreated([unit('p1', [{ id: 'a', status: 'created' }])])).toBe(false)
    expect(matrixAnyCreated([unit('p1', [{ id: 'a', status: 'partial' }])])).toBe(false)
  })
})

describe('buildMatrixSpawnManifest', () => {
  it('tags the manifest sub-object-v1 and carries the requests through unchanged', () => {
    const requests = [{ agentName: 'qa-object-creator' }]
    const manifest = buildMatrixSpawnManifest({ orchestratorPreamble: 'PRE', requests, pendingUnits: [] })
    expect(manifest.schema).toBe('sub-object-v1')
    expect(manifest.orchestrator_preamble).toBe('PRE')
    expect(manifest.requests).toBe(requests)
  })

  it('projects each pending unit to page_id/label/chapter plus its object ids', () => {
    const manifest = buildMatrixSpawnManifest({
      orchestratorPreamble: 'PRE',
      requests: [],
      pendingUnits: [unit('page-1', [{ id: 'o1' }, { id: 'o2' }], { layout: 'freeform', placement: 'x' })],
    })
    expect(manifest.pending_pages).toEqual([
      { page_id: 'page-1', label: 'page-1 label', chapter: 1, object_ids: ['o1', 'o2'] },
    ])
  })

  it('the pending_pages projection carries NO other unit field — layout/placement stay out', () => {
    const [page] = buildMatrixSpawnManifest({
      orchestratorPreamble: 'PRE',
      requests: [],
      pendingUnits: [unit('page-1', [], { layout: 'freeform', placement: 'x', operations: ['op'] })],
    }).pending_pages
    expect(Object.keys(page).sort()).toEqual(['chapter', 'label', 'object_ids', 'page_id'])
  })
})
