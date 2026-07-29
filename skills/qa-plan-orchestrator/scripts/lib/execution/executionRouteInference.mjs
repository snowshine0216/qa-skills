// A campaign's execution route, derived from the surface it is actually exercised on.
//
// Until BCIN-8194 this did not exist: executionCampaignGrouping's `resolveRoute` ended in a
// hardcoded `return 'browser'`, so a plan whose fixture rows carried no `execution_route`
// silently declared every campaign browser-executable — including 6 Android and 3 mobile-Apple
// masters. Nine units were never dispatchable, five of them P1, and closing the run took two
// human-approved run-accounting gate waivers.
//
// The route cannot be read off the fixture row. `DSH_SnapshotCapable` was the fixture for the
// Library, the Android AND the Apple-mobile campaigns of that same run; one object, three
// routes. What varies is the SURFACE, so that is what the route is derived from.
//
// The platform -> route table is DATA, not logic: it lives in
// references/platform-execution-routes.json (loaded by ./platformRoutes.mjs) so a new delivery
// client gets a route the same way it gets a surface token — an edit to references/, no code
// change. Keeping the names out of scripts/lib/ is also what the noFeatureCoupling guard
// requires. Every function here is pure and takes the map as an argument.
import { EXECUTION_ROUTES } from './fixtureFeasibilityContract.mjs'

/** Pure: the platform segment of a surface coordinate token, or '' for null-ish input. */
export function platformOf(surface) {
  return String(surface ?? '').split('-')[0]
}

/**
 * Pure: the route a surface implies under `platformRoutes`, or null when its platform is
 * unregistered.
 *
 * null rather than a default is the whole point — an unregistered platform is a coordinate the
 * surface registry has grown past this table, which a caller must be told about rather than
 * silently handed the most convenient route.
 */
export function routeForSurface(surface, platformRoutes) {
  const platform = platformOf(surface)
  return Object.hasOwn(platformRoutes ?? {}, platform) ? platformRoutes[platform] : null
}

/**
 * Pure: one campaign's route. An explicitly declared route always wins; otherwise the MASTER
 * coordinate's surface decides.
 *
 * The master, specifically, and not the union of the campaign's coordinates: v3 dispatches the
 * master first and unlocks canaries only on `master_pass`, so the master is the coordinate the
 * route has to be able to reach. BCIN-8194's CMP-8 is the live case — an Android master with a
 * Library canary, which is mobile work with a browser follow-up, not the reverse.
 *
 * Throws rather than defaults. A campaign with no master has already failed the contract schema
 * (`master must declare surface...`); a campaign on an unregistered platform is a new coordinate
 * that needs a deliberate routing decision. Either way, silence is what produced nine
 * undispatchable units.
 */
export function resolveCampaignRoute(declaredRoute, master, platformRoutes) {
  const declared = String(declaredRoute ?? '').trim()
  if (declared) return declared
  const surface = String(master?.surface ?? '').trim()
  if (!surface) {
    throw new Error(
      'cannot resolve an execution route: the campaign declares none and has no master coordinate '
      + 'to infer one from',
    )
  }
  const inferred = routeForSurface(surface, platformRoutes)
  if (!inferred) {
    throw new Error(
      `cannot resolve an execution route for master surface "${surface}": its platform `
      + `"${platformOf(surface)}" has no route in references/platform-execution-routes.json `
      + `(known: ${Object.keys(platformRoutes ?? {}).join(', ') || 'none'}). Declare the route on the `
      + `scenario, or add the platform to that file — never let it fall through to browser, which `
      + `is how BCIN-8194 shipped 9 undispatchable mobile units.`,
    )
  }
  return inferred
}

/** Pure: every route in the table that the execution contract does not accept. */
export function unknownRoutesIn(platformRoutes) {
  return [...new Set(Object.values(platformRoutes ?? {}))].filter((r) => !EXECUTION_ROUTES.includes(r))
}
