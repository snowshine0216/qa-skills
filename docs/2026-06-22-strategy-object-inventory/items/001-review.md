Verdict: PASS-WITH-NITS
Source: /ship steps 8+9 (pr-review-toolkit:code-reviewer + silent-failure-hunter + adversarial), three review rounds
PR: https://github.com/xuyin_mstr/qa-skills/pull/282

The two latent P1 bugs from round 1 are FIXED and independently re-confirmed resolved by all three
reviewers in the final round. Remaining items are nits / documented follow-ups — zero blockers, zero
latent bugs for the actual deployment.

## Resolved (were the round-1 FAIL blockers)
1. **Feature-tag wiring gap (created objects un-queryable by feature).** FIXED at every write path:
   `featureTagsFromFolder` now derives tags in `verbs.mjs` (`contextIndex` for sync-run + new
   `withDerivedFeatureTags` at the `recordVerb` boundary) and in `inventorySyncHook.readManifestContext`;
   a trailing-slash bug in `scanParser.featureTagsFromFolder` was also fixed. Behaviorally re-verified
   (see items/001-verify.md: query --feature now returns both record-path and sync-run-path created objects).
   Round-trip + explicit-tags-win + trailing-slash regression tests added.
2. **Concurrent-writer lost-update race.** FIXED: new `inventoryLock.mjs` (O_EXCL lockfile, release-in-finally,
   stale-break + bounded retry) wraps the load→merge→save in `recordVerb`/`syncRunVerb`. Reviewers confirmed:
   lock released-on-throw, hook stays non-fatal (a LOCK_TIMEOUT cannot escape into commitUnit), O_EXCL is the
   sole ownership grant (stale-break only unlinks; no double-acquire), merge-key injectivity unchanged.
   Follow-up round cut the stale-recovery window 5min→30s (+60s wait ceiling, invariant-tested), added holder
   pid/ts to the LOCK_TIMEOUT message, and a malformed-manifest breadcrumb in readManifestContext.

## Nits / documented follow-ups (do NOT block merge)
- **Time-based lock staleness vs. a slow live writer (adversarial, low on local disk).** With the 30s window,
  a legitimately-slow writer stalled mid-rename past 30s could have its lock stolen. Cannot manifest for the
  actual store (a local in-repo file, same-host writers, sub-second writes); only a hypothetical NFS-hosted
  store is at risk. Documented in TODOS.md as a P3 hardening (add same-host pid-liveness before stale-break).
- **inventoryStore atomic write leaves an orphan .tmp on crash-between-steps** (pr-review nit) — standard
  tmp+rename pattern, no action required.
- **scanAdapter conflates "not implemented" with "browser unavailable"** (exit 3) — documented v1 stub;
  TODOS follow-up to give the live walk a distinct error/exit.
- **foldOne capabilities narrowing** edge; **recordVerb bumps last_scanned_at** loose semantics — TODOS / low priority.
