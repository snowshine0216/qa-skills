// A campaign's execution route follows its MASTER SURFACE, never a hardcoded default.
//
// BCIN-8194 shipped all 23 units `route: browser`, including 6 Android and 3 iOS masters
// whose `master.surface` literally reads `Android-Subscription` / `iOS-Subscription`.
// `resolveRoute` fell through to a hardcoded `'browser'` because no fixture row carried an
// `execution_route`, and nothing cross-checked the route against the surface. The route
// cannot come from the fixture row at all: `DSH_SnapshotCapable` backs the Library, the
// Android AND the iOS campaigns of that run — the route is a property of the surface, not
// of the object under test.
//
// The platform-segment rule mirrors ADR 0015, which qa-browser-test already applies at
// `lib/test-plan/matrixExpansion.mjs`. The table itself is NOT re-declared in either tree:
// it is registry data at `references/platform-execution-routes.json`, loaded by
// `lib/execution/platformRoutes.mjs`. That keeps a new delivery client an edit to
// references/ rather than a code change, and keeps the platform names out of `scripts/lib/`,
// which the noFeatureCoupling governance guard forbids them from entering.
import { describe, it, expect } from 'vitest'
import {
  platformOf, routeForSurface, resolveCampaignRoute, unknownRoutesIn,
} from '../../lib/execution/executionRouteInference.mjs'
import { PLATFORM_ROUTES } from '../../lib/execution/platformRoutes.mjs'

describe('platformOf', () => {
  it('is the token first "-" segment, exactly as the surface-coordinate grammar defines it', () => {
    expect(platformOf('Library-Dashboard-ModernGridViz')).toBe('Library')
    expect(platformOf('Android-Subscription')).toBe('Android')
    expect(platformOf('BIWeb-Report')).toBe('BIWeb')
  })

  it('answers a bare, segment-less token as itself rather than empty', () => {
    expect(platformOf('Library')).toBe('Library')
  })

  it('answers null-ish input as an empty platform instead of throwing', () => {
    expect(platformOf(undefined)).toBe('')
    expect(platformOf(null)).toBe('')
  })
})

describe('routeForSurface', () => {
  it('routes every browser platform to browser', () => {
    expect(routeForSurface('Library-Subscription', PLATFORM_ROUTES)).toBe('browser')
    expect(routeForSurface('BIWeb-Report', PLATFORM_ROUTES)).toBe('browser')
  })

  it('routes the Library mobile apps to mobile — the BCIN-8194 defect', () => {
    expect(routeForSurface('Android-Subscription', PLATFORM_ROUTES)).toBe('mobile')
    expect(routeForSurface('iOS-Subscription', PLATFORM_ROUTES)).toBe('mobile')
    expect(routeForSurface('Android-Dashboard', PLATFORM_ROUTES)).toBe('mobile')
    expect(routeForSurface('iOS-Document', PLATFORM_ROUTES)).toBe('mobile')
  })

  it('separates the Workstation desktop client from the Webstation browser SPA', () => {
    // ADR 0015's own distinction: `Webstation` is the browser SPA at
    // /MicroStrategyLibrary/apps/workstation; `Workstation` is the desktop client.
    expect(routeForSurface('Webstation-Application', PLATFORM_ROUTES)).toBe('browser')
    expect(routeForSurface('Workstation-Dashboard', PLATFORM_ROUTES)).toBe('workstation_native_editor')
  })

  it('routes the Developer parity baseline to manual', () => {
    expect(routeForSurface('Developer-Report', PLATFORM_ROUTES)).toBe('manual')
  })

  it('answers an unregistered platform with null rather than guessing browser', () => {
    expect(routeForSurface('Wearable-Dashboard', PLATFORM_ROUTES)).toBeNull()
    expect(routeForSurface('', PLATFORM_ROUTES)).toBeNull()
  })

  it('only ever names routes the contract accepts', () => {
    expect(unknownRoutesIn(PLATFORM_ROUTES)).toEqual([])
  })
})

describe('resolveCampaignRoute', () => {
  const master = (surface) => ({ surface, mode: 'authoring' })

  it('lets an explicitly declared route win over the surface', () => {
    // A plan author who writes `Route: api` against a Library surface means it.
    expect(resolveCampaignRoute('api', master('Library-Subscription'), PLATFORM_ROUTES)).toBe('api')
  })

  it('infers from the master surface when nothing was declared', () => {
    expect(resolveCampaignRoute(null, master('Android-Subscription'), PLATFORM_ROUTES)).toBe('mobile')
    expect(resolveCampaignRoute('', master('Library-Subscription'), PLATFORM_ROUTES)).toBe('browser')
  })

  it('follows the MASTER, not a canary, on a mixed-platform campaign', () => {
    // BCIN-8194's CMP-8: master Android-Subscription/consumption, canary
    // Library-Subscription/consumption. The master is what v3 dispatches first and what
    // the canaries unlock behind, so it is the master that decides the route.
    expect(resolveCampaignRoute(null, master('Android-Subscription'), PLATFORM_ROUTES)).toBe('mobile')
  })

  it('fails loudly on an unregistered platform instead of defaulting to browser', () => {
    expect(() => resolveCampaignRoute(null, master('Wearable-Dashboard'), PLATFORM_ROUTES)).toThrow(
      /Wearable-Dashboard.*has no route in references\/platform-execution-routes\.json/s,
    )
  })

  it('fails loudly when there is no master coordinate to infer from', () => {
    expect(() => resolveCampaignRoute(null, null, PLATFORM_ROUTES)).toThrow(/no master coordinate/)
  })

  it('names the registered platforms in its failure, so the fix is obvious', () => {
    expect(() => resolveCampaignRoute(null, master('Wearable-Dashboard'), PLATFORM_ROUTES)).toThrow(/Android/)
  })
})
