// skills/qa-browser-test/scripts/lib/pipeline/profileRegistryVerbs.mjs
// The two profile-registry CLI verbs (--profiles-list, --profiles-delete),
// extracted from pipeline/stageDispatch.mjs's main during its decomposition
// (see docs/2026-07-27-qa-browser-test-runstage-decomposition/). They are
// dispatched before the <stage> <runDir> usage guard because neither needs
// either: both operate on the registry file alone and return without ever
// opening a run directory.

import { loadRegistry, saveRegistry, deleteProfile, defaultProfileRegistryPath } from '../environment/profileRegistry.mjs'

/**
 * Pure. The registry path these two verbs read, from parsed opts.
 *
 * The precedence is deliberate and is NOT the one buildStageOpts uses for stage
 * handlers: here an explicit `--profile-registry` (opts.profileRegistry) outranks
 * envParserCli's parsed `opts.profiles.registryPath`, and there the two are tried
 * in the opposite order. The asymmetry survives because envParserCli always fills
 * opts.profiles.registryPath — falling back to defaultProfileRegistryPath itself
 * when no flag was passed — so on the stage path an explicit flag can only win
 * when envParserCli did not run at all. stageOptsBuilder.test.mjs pins both
 * orders against each other rather than leaving the difference to inspection.
 */
export function profileVerbRegistryPath(opts) {
  return opts.profileRegistry || opts.profiles?.registryPath || defaultProfileRegistryPath()
}

/**
 * Runs whichever profile-registry verb opts selects. Returns true when one ran —
 * the caller must then return immediately — and false when opts selects neither,
 * which is the ordinary "this invocation is a real stage" case.
 */
export async function runProfileRegistryVerb(opts) {
  if (opts.profilesListMode) {
    const registry = await loadRegistry(profileVerbRegistryPath(opts))
    process.stdout.write(JSON.stringify(registry, null, 2) + '\n')
    return true
  }
  if (opts.profilesDeleteMode) {
    const path = profileVerbRegistryPath(opts)
    const registry = await loadRegistry(path)
    await saveRegistry(path, deleteProfile(registry, opts.profilesDeleteMode))
    process.stdout.write(`Deleted profile: ${opts.profilesDeleteMode}\n`)
    return true
  }
  return false
}
