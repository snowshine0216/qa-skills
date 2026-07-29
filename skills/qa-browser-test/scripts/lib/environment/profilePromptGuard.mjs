// skills/qa-browser-test/scripts/lib/environment/profilePromptGuard.mjs
// Whether the profile_collection stage needs to prompt an operator, and what to say
// when it needs to but may not. Split out of
// environment/profileCollectionStage.mjs's runProfileCollection under the
// qa-browser-test size ratchet. Pure.

/** Pure: does any profile still need an operator to supply or resolve something? */
export function needsProfilePrompt(manifest) {
  return manifest.profiles.some((p) => p.missing.length > 0 || p.conflicts.length > 0)
}

/**
 * Pure: the operator-facing summary of what is missing, one entry per incomplete
 * profile. This is the whole value of the --skip-confirm failure — an unattended run
 * that cannot prompt must say exactly which fields to populate, not merely that it
 * gave up.
 */
export function describeIncompleteProfiles(manifest) {
  return manifest.profiles
    .filter((p) => p.missing.length > 0 || p.conflicts.length > 0)
    .map((p) => `${p.name}: missing [${p.missing.join(', ')}]${p.conflicts.length ? `, conflicts on [${p.conflicts.map((c) => c.field).join(', ')}]` : ''}`)
    .join('; ')
}

/**
 * Pure: throws when a prompt is needed but --skip-confirm forbids one. A plain Error,
 * never a SpawnSignal — this is a run-ending failure, not a handoff.
 */
export function assertPromptAllowed(manifest, task) {
  if (!needsProfilePrompt(manifest) || !task.flags?.skip_confirm) return
  throw new Error(
    `profile_collection: cannot prompt under --skip-confirm. Missing fields — ${describeIncompleteProfiles(manifest)}. Populate the registry or pass --profile-* flags.`,
  )
}
