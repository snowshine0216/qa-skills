// skills/qa-browser-test/scripts/lib/pipeline/stageOptsBuilder.mjs
// The profile-threading opts every stage handler receives, extracted from
// pipeline/stageDispatch.mjs's main during its decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Pure.

import { defaultProfileRegistryPath } from '../environment/profileRegistry.mjs'

/**
 * Pure. Threads the profile opts envParserCli parsed through to the stage handlers,
 * flattening `opts.profiles.*` onto the top level under the names the handlers read.
 *
 * The registryPath precedence here is the OPPOSITE of profileVerbRegistryPath's:
 * envParserCli's parsed value outranks the raw `--profile-registry` flag, because
 * envParserCli has already folded that flag in (and defaulted it) by the time a
 * stage runs. The flag can therefore only win when envParserCli did not run at all.
 * The two orders are pinned against each other in stageOptsBuilder.test.mjs.
 */
export function buildStageOpts(opts) {
  const profileOpts = opts.profiles || {}
  return {
    ...opts,
    registryPath: profileOpts.registryPath || opts.profileRegistry || defaultProfileRegistryPath(),
    cliDefault: profileOpts.cliDefault || opts.profileCliDefault || null,
    flagOverrides: profileOpts.overrides || {},
    supportingOverrides: profileOpts.supporting || {},
    // runtimeProfiles intentionally mirrors flagOverrides: CLI flag-overrides are the
    // only runtime source available here, so they serve double duty — filling in missing
    // fields (via flagOverrides in mergeLayered) and driving conflict detection against
    // the registry (via runtimeProfiles in detectConflicts).
    runtimeProfiles: profileOpts.overrides || {},
  }
}
