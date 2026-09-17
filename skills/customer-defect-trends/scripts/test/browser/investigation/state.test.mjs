import { describe, expect, it } from 'vitest'
import { transitionView } from '../../../../static/navigation/state.mjs'
import {
  initialInvestigationState,
  sameCaseRequest,
  shouldApplyDetail,
  transitionInvestigation,
} from '../../../../static/investigation/state.mjs'

const CONTEXT = Object.freeze({
  snapshotId: 'snap-s34',
  reviewRevision: 2,
  lineageRevision: 'b'.repeat(64),
  featureRelease: null,
  bundleVersion: null,
  caseRevision: null,
  definitionVersion: 'customer-origins/v1',
})

const packet = (caseKey, extra = {}) => ({
  schemaVersion: 'customer-defect-trends-case/v1',
  caseKey,
  context: { ...CONTEXT, caseRevision: extra.caseRevision ?? 'a'.repeat(64) },
  availability: extra.availability ?? 'captured',
  complaint: { summary: extra.summary ?? `${caseKey} complaint`, reportBuild: '25.12' },
  source: extra.source ?? null,
  nodes: extra.nodes ?? [],
})

describe('investigation workspace state', () => {
  it('node detail and browser back retain case selection and queue position', () => {
    const opened = transitionInvestigation(initialInvestigationState(), {
      type: 'open-node',
      selectedNode: 'change',
      queueScroll: 240,
      activatingNode: 'change',
      selectedCase: 'BCIN-6936',
    })
    expect(opened.selectedNode).toBe('change')
    expect(opened.queueScroll).toBe(240)
    expect(opened.activatingNode).toBe('change')
    const closed = transitionInvestigation(opened, { type: 'close-detail' })
    expect(closed.selectedNode).toBeNull()
    expect(closed.queueScroll).toBe(240)
    const restored = transitionInvestigation(closed, {
      type: 'restore-history',
      selectedNode: 'change',
      queueScroll: 240,
    })
    expect(restored.selectedNode).toBe('change')
    expect(restored.queueScroll).toBe(240)
    const popped = transitionView({
      location: '/?view=investigation&reportBuild=25.12&case=BCIN-6936',
      previous: {
        view: 'investigation', reportBuild: '25.12', featureRelease: null,
        sourceRelease: null, origin: null, selectedCase: 'BCIN-6936',
      },
      intent: 'popstate',
      historyState: {
        view: 'investigation', reportBuild: '25.12', selectedCase: 'BCIN-6936',
        selectedNode: null, queueScroll: 240,
      },
    })
    expect(popped.history.type).toBe('none')
    expect(popped.selection.selectedCase).toBe('BCIN-6936')
    expect(popped.selection.selectedNode ?? null).toBeNull()
    expect(popped.selection.queueScroll).toBe(240)
    const legacy = transitionView({
      location: '/?view=investigation&case=BCDA-9507',
      intent: 'popstate',
      historyState: { view: 'investigation', selectedCase: 'BCDA-9507' },
    })
    expect(legacy.selection.selectedCase).toBe('BCDA-9507')
    expect(legacy.selection.selectedNode ?? null).toBeNull()
  })

  it('current case read failure retains explicit stale identity', () => {
    const ready = transitionInvestigation(initialInvestigationState(), {
      type: 'detail-ready',
      packet: packet('BCIN-6936', { summary: 'filter chip does not apply' }),
      requestedCaseKey: 'BCIN-6936',
    })
    expect(ready.displayedCaseKey).toBe('BCIN-6936')
    expect(ready.stale).toBe(false)
    const failed = transitionInvestigation(ready, {
      type: 'detail-error',
      requestedCaseKey: 'BCIN-6936',
      status: 503,
      message: 'case_materialization_corrupt',
    })
    expect(failed.displayedCaseKey).toBe('BCIN-6936')
    expect(failed.packet.caseKey).toBe('BCIN-6936')
    expect(failed.packet.complaint.summary).toContain('filter chip')
    expect(failed.stale).toBe(true)
    expect(failed.requestedCaseKey).toBe('BCIN-6936')
    expect(failed.detailStatus).toMatchObject({ kind: 'unavailable', message: 'case_materialization_corrupt' })
    const missing = transitionInvestigation(ready, {
      type: 'detail-error', requestedCaseKey: 'TEST-4040', status: 404, message: 'not_found',
    })
    expect(missing.requestedCaseKey).toBe('TEST-4040')
    expect(missing.displayedCaseKey).toBe('BCIN-6936')
    const stalePin = transitionInvestigation(ready, {
      type: 'detail-error', requestedCaseKey: 'BCIN-6936', status: 409, message: 'stale_context',
    })
    expect(stalePin.refreshNeeded).toBe(true)
    expect(stalePin.displayedCaseKey).toBe('BCIN-6936')
  })

  it('superseded case response cannot overwrite selected ticket', () => {
    const requestedA = { caseKey: 'BCIN-6936', context: { ...CONTEXT, caseRevision: 'a'.repeat(64) } }
    const requestedB = { caseKey: 'BCDA-9507', context: { ...CONTEXT, caseRevision: 'c'.repeat(64) } }
    expect(shouldApplyDetail({
      generation: 1, current: 2, requested: requestedA, actual: requestedA,
    })).toBe(false)
    expect(shouldApplyDetail({
      generation: 2, current: 2, requested: requestedB, actual: requestedA,
    })).toBe(false)
    expect(shouldApplyDetail({
      generation: 2, current: 2, requested: requestedB, actual: requestedB,
    })).toBe(true)
    expect(sameCaseRequest(requestedA, {
      caseKey: 'BCIN-6936', context: { ...CONTEXT, caseRevision: 'd'.repeat(64) },
    })).toBe(false)
    const showingB = transitionInvestigation(initialInvestigationState(), {
      type: 'detail-ready',
      packet: packet('BCDA-9507', { summary: 'iframe never paints' }),
      requestedCaseKey: 'BCDA-9507',
    })
    const ignored = transitionInvestigation(showingB, {
      type: 'detail-ready',
      packet: packet('BCIN-6936', { summary: 'late arrival' }),
      requestedCaseKey: 'BCIN-6936',
      stale: true,
    })
    expect(ignored.displayedCaseKey).toBe('BCDA-9507')
    expect(ignored.packet.complaint.summary).toContain('iframe')
    expect(ignored.packet.complaint.summary).not.toContain('late arrival')
  })

  it('direct investigation reload resolves queue and selected case without origin filters', () => {
    const boot = transitionView({
      location: '/?view=investigation&reportBuild=25.12&case=BCIN-6936',
      intent: 'boot',
    })
    expect(boot.selection.view).toBe('investigation')
    expect(boot.selection.selectedCase).toBe('BCIN-6936')
    expect(boot.selection.origin).toBeNull()
    expect(boot.selection.sourceRelease).toBeNull()
    expect(boot.load.caseQueue).toBe(true)
    expect(boot.load.members).toBe(false)
    expect(boot.load.casePreview).toBe(true)
    const bare = transitionView({ location: '/?view=investigation', intent: 'boot' })
    expect(bare.load.caseQueue).toBe(true)
    expect(bare.load.members).toBe(false)
    expect(bare.selection.origin).toBeNull()
  })

  it('case versions are pinned across publication', () => {
    const first = packet('BCIN-6936', { caseRevision: 'a'.repeat(64), summary: 'revision alpha' })
    const second = packet('BCIN-6936', { caseRevision: 'f'.repeat(64), summary: 'revision beta' })
    const pinned = transitionInvestigation(initialInvestigationState(), {
      type: 'detail-ready', packet: first, requestedCaseKey: 'BCIN-6936',
    })
    const kept = transitionInvestigation(pinned, {
      type: 'detail-ready',
      packet: second,
      requestedCaseKey: 'BCIN-6936',
      requestedContext: first.context,
    })
    expect(kept.packet.context.caseRevision).toBe('a'.repeat(64))
    expect(kept.packet.complaint.summary).toContain('alpha')
    expect(kept.packet.complaint.summary).not.toContain('beta')
  })
})
