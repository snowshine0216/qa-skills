// Pure: resolve the FQPO_EXHAUSTIVE_DRAFT flag at the I/O edge (spec item 003,
// criterion 1). '1' -> true; unset / empty / anything else -> false. The boolean
// is threaded into the phase builders and phase driver as DATA — pure builders
// never read process.env themselves. Highest-reversal-cost row in the run: the
// whole inversion reverts by unsetting this one env var (until item 005 flips the
// default). Mirrors xfAuditEnv.mjs's single-flag resolver shape.
export function resolveExhaustiveDraft(env = process.env) {
  return String(env?.FQPO_EXHAUSTIVE_DRAFT ?? '').trim() === '1'
}

// Item 003 fix round 1 (finding 1 — adversarial 1+5): mode is no longer decided by re-reading
// live env at every mode-sensitive site. It is stamped ONCE, into task.drafting_mode, the first
// time phase 4a is entered for a run, and every other site reads that STICKY stamp — never
// process.env again — so a transient flag flip mid-run (or across a --resume) can no longer
// corrupt phase4b's before-baseline / phase4a's shard-output enumeration / the phase5a lens
// demotion. A task.json with no stamp (pre-003 runs, or any read before the stamp point) is
// legacy — the safe, backward-compatible default.
export function resolveDraftingMode(task) {
  return task?.drafting_mode === 'exhaustive' ? 'exhaustive' : 'legacy'
}

export function isExhaustiveMode(task) {
  return resolveDraftingMode(task) === 'exhaustive'
}

// Pure: the value to persist into task.drafting_mode on THIS call. An existing valid stamp wins
// unconditionally — mode is sticky for the life of the run. Live env is consulted ONLY to seed
// the very first stamp (no stamp yet).
export function nextDraftingModeStamp(task, env = process.env) {
  const existing = task?.drafting_mode
  if (existing === 'exhaustive' || existing === 'legacy') return existing
  return resolveExhaustiveDraft(env) ? 'exhaustive' : 'legacy'
}

// Pure: true when an EXISTING stamp disagrees with the CURRENT env boolean — the resume-time
// loud-warning trigger. No prior stamp means there is nothing yet to contradict.
export function draftingModeContradictsEnv(task, env = process.env) {
  const existing = task?.drafting_mode
  if (existing !== 'exhaustive' && existing !== 'legacy') return false
  return (existing === 'exhaustive') !== resolveExhaustiveDraft(env)
}
