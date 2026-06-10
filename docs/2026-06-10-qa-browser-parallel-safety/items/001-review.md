Verdict: PASS-WITH-NITS

Source: /ship steps 8+9 (pre-landing parallel review + adversarial), captured inline after the pre-push fix round.

## How this verdict was reached
The first review pass FAILed with 9 findings (full detail in `items/001-ship-blocked.md`), surfaced by
three parallel reviewers (pr-review-toolkit:code-reviewer, pr-review-toolkit:silent-failure-hunter, and
an adversarial general-purpose reviewer). Per references/ship.md, the PR was NOT opened on the broken
lock — all blockers were fixed pre-push, then a focused adversarial re-review confirmed the fixes.

## Findings — all resolved (commits 0014c17f / 345938f7 / d7f7ce05)
- **F1 (blocker, 3 reviewers)** `commitLock.mjs` — lock escape: `open('wx')` success + non-EEXIST
  `writeFile` failure bypassed the `try/finally`, leaking the fd + stranding the lockfile.
  FIXED: writeFile failure now closes+unlinks the just-created lock before rethrowing. (test added)
- **F2 (blocker — the C4 keystone)** stale-reclaim `maxAge` (60s) was shorter than the in-lock
  `runFindingsSync` ceiling (30 min), so a healthy slow committer's LIVE lock could be judged
  `expired` and stolen → two writers in the critical section. FIXED: `DEFAULT_MAX_AGE_MS` =
  `DEFAULT_TIMEOUT_MS` = 35 min (= 30-min ceiling + 5-min margin), `staleLockDecision` reordered so a
  same-host dead pid is reclaimed immediately regardless of age. Invariant comment added. (tests added)
- **F3 (blocker)** `tryReclaim` swallowed non-ENOENT stat/unlink errors (silent deadlock on an
  NFS read-only run dir). FIXED: ENOENT benign; other errors warned + surfaced.
- **F4 (blocker)** `finally` close/unlink failures swallowed with no diagnostic. FIXED: logged, no rethrow.
- **F5 (blocker, data loss)** per-scenario `findings.jsonl` finding_id stamp used non-atomic
  `writeFile`. FIXED: `writeFileAtomic` (temp+rename, reused from `lib/json-io.mjs`).
- **F6 (blocker, false confidence)** inter-process concurrency test used `spawnSync` back-to-back
  (sequential). FIXED: async `spawn`, both started before await → genuine contention.
- **F7** `mintFindingId` didn't validate `generation`. FIXED: `assertGeneration`. (tests added)
- **F8** `findingsSynced = sync.syncedFiles` could be undefined. FIXED: `?? []`.
- **F9** silent per-line `JSON.parse` drop. FIXED: `console.warn` with unitId + truncated line.

Re-review (focused adversarial on the fix diff): **CLEAN** — all 9 fixes correct, no new bug,
back-compat serial path preserved, non-goal guardrails intact (screenshotAuditor untouched, no
`captured_at` matcher reintroduced). 52/52 lock + concurrency + findingId tests pass.

## Remaining NIT (deferred — not a bug in shipped code)
- The other `eventsLogger` wrappers (`appendStartEvent`/`appendProgressEvent`/`appendSpawnEvent`/
  `appendObjectStartEvent`/`appendScenarioStartEvent`) don't accept an `opts`/`{locked}` arg. None
  are called from inside the lock today, so there is no active deadlock — but a future Plan C caller
  that emits one of these while holding the lock would self-deadlock. Forward-consistency nit for
  Plan C; tracked, not blocking.

Blocker bugs: 0 open. Latent bugs: 0 open. Nits: 1 deferred (above).
