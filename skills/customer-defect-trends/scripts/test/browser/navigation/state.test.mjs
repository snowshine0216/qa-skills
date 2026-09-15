import { describe, expect, it } from 'vitest'
import {
  parseViewLocation,
  serializeViewLocation,
  transitionView,
} from '../../../../static/navigation/state.mjs'

const snapshot = (value) => JSON.stringify(value)

const parsedOf = (href) => parseViewLocation(href)

describe('navigation location contract', () => {
  it('URL round trip', () => {
    const href = '/?view=origins&reportBuild=25.12&release=25.11&origin=earlier-release&case=BCDA-9507'
    const parsed = parsedOf(href)
    expect(parsed.ok).toBe(true)
    expect(parsed.selection).toEqual({
      view: 'origins',
      reportBuild: '25.12',
      featureRelease: '25.11',
      sourceRelease: null,
      origin: 'earlier-release',
      selectedCase: 'BCDA-9507',
    })
    expect(serializeViewLocation(parsed.selection)).toBe(href)
    expect(parsedOf(serializeViewLocation(parsed.selection))).toEqual(parsed)
    const omitted = parsedOf('/')
    expect(omitted.ok).toBe(true)
    expect(omitted.selection.view).toBe('statistics')
    expect(omitted.selection.reportBuild).toBeNull()
    expect(serializeViewLocation(omitted.selection)).toBe('/')
    expect(serializeViewLocation({
      view: 'statistics', reportBuild: null, featureRelease: null,
      sourceRelease: null, origin: null, selectedCase: null,
    })).toBe('/')
  })

  it('sourceRelease and origin are exclusive and feature release is independent', () => {
    const both = parsedOf('/?origin=earlier-release&sourceRelease=25.08')
    expect(both.ok).toBe(false)
    expect(both.reason).toBe('invalid-selection')
    const origin = parsedOf('/?view=origins&reportBuild=25.12&release=25.11&origin=earlier-release')
    const cleared = transitionView({
      location: { view: 'origins', reportBuild: '25.12', featureRelease: '25.11', sourceRelease: '25.08' },
      previous: origin.selection,
      intent: 'user',
    })
    expect(cleared.selection.origin).toBeNull()
    expect(cleared.selection.sourceRelease).toBe('25.08')
    expect(cleared.selection.featureRelease).toBe('25.11')
    expect(cleared.selection.reportBuild).toBe('25.12')
    const retained = transitionView({
      location: { view: 'origins', reportBuild: '25.12', featureRelease: '25.08', origin: 'earlier-release' },
      previous: origin.selection,
      intent: 'user',
    })
    expect(retained.selection.origin).toBe('earlier-release')
    expect(retained.selection.reportBuild).toBe('25.12')
    expect(retained.selection.featureRelease).toBe('25.08')
  })

  it('invalid selection never requests origins or cases', () => {
    const before = snapshot({ href: '/?view=nope&reportBuild=2025.12&origin=bogus&case=not-a-key' })
    const cases = [
      parsedOf('/?view=nope'),
      parsedOf('/?reportBuild=2025.12'),
      parsedOf('/?origin=bogus'),
      parsedOf('/?case=not-a-key'),
      parsedOf('/?view=statistics&view=origins'),
      parsedOf('/?sourceRelease=25.08&origin=same-release'),
    ]
    expect(before).toBe(snapshot({ href: '/?view=nope&reportBuild=2025.12&origin=bogus&case=not-a-key' }))
    for (const parsed of cases) {
      expect(parsed.ok).toBe(false)
      expect(parsed.reason).toBe('invalid-selection')
      const next = transitionView({ location: parsed, intent: 'user', previous: parsedOf('/').selection })
      expect(next.selection.invalidSelection).toBe('invalid-selection')
      expect(next.load).toEqual({
        origins: false, members: false, casePreview: false, caseQueue: false,
      })
    }
  })

  it('boot replaces, user actions push, popstate does not push', () => {
    const boot = transitionView({ location: '/?view=statistics', intent: 'boot' })
    expect(boot.history).toEqual({ type: 'replace', url: '/', state: expect.any(Object) })
    expect(boot.selection.view).toBe('statistics')
    expect(boot.load.origins).toBe(false)
    const pushed = transitionView({
      location: '/?view=origins&reportBuild=25.12&origin=earlier-release',
      previous: boot.selection,
      intent: 'user',
    })
    expect(pushed.history.type).toBe('push')
    expect(pushed.history.url).toBe('/?view=origins&reportBuild=25.12&origin=earlier-release')
    expect(pushed.load).toEqual({
      origins: true, members: true, casePreview: false, caseQueue: false,
    })
    const cased = transitionView({
      location: '/?view=investigation&reportBuild=25.12&origin=earlier-release&case=BCDA-9507',
      previous: pushed.selection,
      intent: 'user',
    })
    expect(cased.history.type).toBe('push')
    expect(cased.load.casePreview).toBe(true)
    const popped = transitionView({
      location: '/',
      previous: cased.selection,
      intent: 'popstate',
      historyState: { originContext: { snapshotId: 'snap-old' } },
    })
    expect(popped.history.type).toBe('none')
    expect(popped.load.origins).toBe(false)
    const reload = transitionView({
      location: '/?view=origins&origin=earlier-release&case=BCDA-9507',
      intent: 'boot',
      historyState: { originContext: { snapshotId: 'snap-old' } },
    })
    expect(reload.history.type).toBe('replace')
    expect(reload.load).toEqual({
      origins: true, members: true, casePreview: true, caseQueue: false,
    })
    expect(reload.selection.originContext).toBeNull()
  })
})
