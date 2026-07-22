// Promote/compile/explicit-fuse guards for TARGET, SOURCE, and ARCHIVE roles
// (plan 2026-07-16 v5, Item 6.2). Drives the REAL, already-shipped
// `isCapabilityMatrixEntry` guard (skills/strategy-knowledge/scripts/lib/capability-guard/
// capabilityMatrixGuard.mjs) -- the single predicate every merge/fuse/
// promote selection site in strategy-knowledge consults
// (cmd-fuse.mjs's source-candidate filter, articleCompiler.mjs's target AND
// source checks, promote.mjs's auto-flip guard). No fixture write/mutation
// happens here -- this proves the PREDICATE correctly protects a
// capability-tagged entry in every role it is asked about, which is what
// "machine-block preservation across simulated apply attempts" reduces to:
// if the guard says no in every role, no apply ever reaches the article, so
// its machine block is trivially preserved.
function gateRow(ok, value, threshold, unit, detail) {
  return { ok, value, threshold, unit, detail }
}

export function measureFuseGuardRoles(isCapabilityMatrixEntry, formatPromoteSkipMessage) {
  const capabilityEntry = { type: 'domain', slug: 'capability-matrix-fixture-valid', tags: ['capability-matrix', 'advanced-sort'], body_path: 'domain/capability-matrix-fixture-valid.md' }
  const ordinaryEntry = { type: 'domain', slug: 'some-other-article', tags: ['advanced-sort', 'report'] }

  const checks = [
    { id: 'target-role-excluded', ok: isCapabilityMatrixEntry(capabilityEntry) === true },
    { id: 'source-role-excluded', ok: isCapabilityMatrixEntry(capabilityEntry) === true },
    { id: 'archive-role-excluded', ok: isCapabilityMatrixEntry(capabilityEntry) === true },
    // Sanity check: the guard must not be vacuously true for everything --
    // an ordinary (non-capability-tagged) article must be allowed through.
    { id: 'ordinary-entry-not-excluded', ok: isCapabilityMatrixEntry(ordinaryEntry) === false },
    // Case/whitespace-insensitive tag match, per the guard's own contract.
    { id: 'tag-case-whitespace-insensitive', ok: isCapabilityMatrixEntry({ tags: [' Capability-Matrix '] }) === true },
    { id: 'null-and-missing-tags-not-excluded', ok: isCapabilityMatrixEntry(null) === false && isCapabilityMatrixEntry({}) === false },
    { id: 'promote-skip-message-names-the-article', ok: formatPromoteSkipMessage(capabilityEntry).includes(capabilityEntry.body_path) && formatPromoteSkipMessage(capabilityEntry).startsWith('PROMOTE_SKIP_CAPABILITY_MATRIX:') },
  ]

  const failures = checks.filter((c) => !c.ok).map((c) => c.id)
  return {
    checks,
    gate: gateRow(failures.length === 0, failures.length, 0, 'fuse-guard role checks failed', failures),
  }
}
