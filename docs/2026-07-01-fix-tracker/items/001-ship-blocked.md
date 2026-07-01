# Ship blocked — pre-landing review (steps 8+9) surfaced blockers

Source: `/ship` steps 8+9 — three reviewers on `feat/fix-tracker-design...HEAD`:
pr-review-toolkit:code-reviewer, pr-review-toolkit:silent-failure-hunter, adversarial (general-purpose).

Adversarial verdict: **BREAKS**. Two independent reviewers converged on the version-match correctness bugs. Fixing before the PR opens (autodev: fix P0s, don't ask).

---

## BLOCKERS (must fix before PR)

### B1 — `terminalHop` ignores `versionMatch` (spec §5.1.2 violation; wrong "Built" shown)
`skills/fix-tracker/scripts/lib/resolve.mjs:76-79` — `commits.find(c => parseAutoBumpCommitMessage(c.message, mod) !== null)` picks the **first** `update <mod> version from X to Y` commit for ANY X/Y; it never checks the parsed `to` equals the upstream (report-editor) published version. web-dossier bumps report-editor repeatedly (…→1.2607.21, then …→1.2607.22); newest-first history can attribute the wrong commit → correlate the wrong build → show a fix as **Built when it isn't**. `aggregatorHop` already checks `versionMatch`; terminalHop must too.
**Fix:** pass `upstreamVersion` into `terminalHop` and change the predicate to `b !== null && versionMatch(b.to, upstreamVersion)`. Regression test: two bump commits in the fixture, assert the resolver picks the one matching the target version.

### B2 — `aggregatorHop` hardcodes PR number `0` (report-editor hop broken in production)
`skills/fix-tracker/scripts/lib/resolve.mjs:56,61` — `github.prView(cursor.repo, 0)` / `github.prDiff(cursor.repo, 0)`. The comment admits it's "out of scope." `gh pr view 0` 404s against the real CLI; every test stubs `prView` to ignore the number, so it's never exercised. The report-editor hop (and every downstream classification) breaks in prod.
**Fix (Option A — version-match authority, symmetric with terminalHop, no PR number needed):**
- Add `github.commitDiff(repo, sha, run)` → `gh api repos/<repo>/commits/<sha>` diff, OR reuse a per-commit patch fetch, so the aggregator's dep-bump diff can be inspected.
- Rewrite `aggregatorHop` to walk `github.commitsForPath(cursor.repo, cursor.manifest, releaseLine)`, and for each commit check its diff via `parseDiffDepBump(commitDiff, upstreamPkg)` with `versionMatch(bump.to, upstreamVersion)`. First match = the bump commit. `merged:false` (waiting_on) when no matching commit exists yet. Published version = `parsePackageVersion(fileAtRef(repo, manifest, matchCommit))`. Preserve `kind: 'human'` (drives needs-push stall).
- Extend `commitsForPath` to also return the commit date (`commit.committer.date`), and set the hop's `merged_at` from it (needed for human-gated stall thresholds and terminal staleness B6).
- Amend `items/001-plan.md` Task 8 note to reflect Option A (version-match commit-history walk) replacing the PR-number-seeding assumption.
Regression test: aggregator resolves via version-matched commit (not `prView(_,0)`); unmerged case returns `merged:false` + `waiting_on`.

### B3 — `seedFromJql` per-entry loop is unguarded; one Jira failure crashes the whole sweep
`skills/fix-tracker/scripts/lib/sweep.mjs:47-56` — `botFn(e.key)` (wraps `jira.botPrEvents` → real `execFileSync`) and `addEntry` run uncaught inside the `for` loop, called from `runSweep` **before** any fix resolves or `snapshot.json` is written. One Jira-CLI failure on a queued key throws out of `runSweep` → no snapshot at all. Contradicts spec §9 "per-fix failures isolated; whole-sweep exception keeps the previous snapshot."
**Fix:** wrap the per-entry body in try/catch (log + leave the entry Queued on failure); a failing queued probe must not abort the sweep. Regression test: `botFn` throws for one key → sweep still returns a snapshot with the other fixes + that key still Queued.

### B4 — Path traversal via unvalidated `owner/repo/number` into state-file paths
`skills/fix-tracker/scripts/lib/paths.mjs::stateKey` builds `${owner}__${repo}__${number}` with zero validation → `stateFilePath` → `join(outputDir,'state',…)`. `cli.mjs::parsePrUrl` regex `github.com/([^/]+)/([^/]+)/pull/(\d+)` allows `..`. A crafted `add https://github.com/../../etc/x/pull/1` escapes `output/fix-tracker/state/`.
**Fix:** validate in `stateKey` (and reject in `parsePrUrl`): each component must match `^[A-Za-z0-9._-]+$`, contain no `..`, no path separators; `number` must be a positive integer. Throw a clear error on violation. Regression test in `paths.test.mjs`: traversal inputs rejected; valid inputs pass.

### B5 — `processFix` swallows every error with no log; systemic failure looks like one broken fix
`skills/fix-tracker/scripts/lib/sweep.mjs:33-35` — catch maps ALL errors to `stall_reason:'broken'` and writes nothing to stderr. From a cron, `gh` auth expiry (hitting every fix) is indistinguishable from one genuinely broken fix.
**Fix:** `console.error(\`[fix-tracker] resolve failed for <key>: <err>\`)` in the catch (cron captures stderr per `fixtracker-cron.sh`). Keep the isolation behavior. Optionally add a sweep-level broken count to the snapshot for a systemic-failure signal.

## SHOULD-FIX (latent / spec-relevant / cheap — fix this round)

### B6 — Terminal staleness: a stuck build shows as "Building" forever (spec §5.4 / §6.1)
`resolve.mjs::resolveTerminal:96` always sets `since: null`. When web-dossier is bumped (`seen:true`) but war/image are `null` (commit outside the 60-build window, or Jenkins never built it), `classifyFix` stays `building` with no escalation. Spec §5.4 requires "never silently 'done'" and a `built (beyond window)` surfacing; §6.1 requires broken (red) when a terminal build is absent past `autoStallHours`.
**Fix:** set `since` = web-dossier bump `merged_at` (from B2's commit date). In `model.mjs`, add a rule: web-dossier bumped + no war/image result + `since` older than `autoStallHours` → `stalled`/`broken` (distinct from within-threshold `building`). Regression test in `model.test.mjs`.

### B7 — `parseApplicationVersion` BUILD_TAG fallback indistinguishable from a real version on the board
`discovery.mjs` `parseApplicationVersion` collapses `APPLICATION_VERSION → envMap → BUILD_TAG` to a bare string; the card renders a `BUILD_TAG` as if it were a real APPLICATION_VERSION on config drift.
**Fix:** return `{ value, source: 'params'|'envMap'|'build_tag' }` (or a parallel field) and surface non-`params` sources on the card/drill-down so a misconfigured job is visible. Keep the existing value for equality use. Update jenkins/resolve consumers + tests.

### B8 — `/api/fix/:key` 500s pre-first-sweep instead of a graceful state
`server.mjs` `fixByKey` throws if `registry.json` doesn't exist yet (pre-first-sweep) → route try/catch returns 500, unlike `/api/snapshot`'s `initializing` state.
**Fix:** handle missing registry → return `{ error: 'not found' }` 404 (or an initializing marker), not 500. Test in `server.smoke.test.mjs`.

### B9 — discarded `jqlFn` error not logged
`sweep.mjs:43` — `const { keys } = jqlFn(config.jql)` drops the `error` field. Per spec JQL errors are advisory, but log it (`console.warn`) since it's already computed.

### B10 — dead indirection `require_registry_path`
`sweep.mjs:60-62` — a wrapper that just calls `registryPath`. Inline it; remove the confusing name.

## NOTE ONLY (document as known limitation — do NOT fix this round)

- **Registry read-modify-write race:** concurrent `sweep` (JQL seed write) and a human `cli.mjs add` both do read-modify-write on `registry.json` with no lock → last-writer-wins can drop a manual add if the cron overlaps. Add a "known limitation" line to `README.md` (locking deferred; low frequency at 15-min cadence).
- **No `fsync` before `rename`:** atomic vs. durable — fine for a local dashboard cache; note only.

---

## Verdict routing
This file is the triage input for the pre-PR fix round. After fixes land and the three reviews re-run clean, the PR opens and the clean review is captured to `items/001-review.md`.
