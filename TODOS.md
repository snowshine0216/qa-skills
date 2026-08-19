# TODOS

## Customer defect triage KeepAlive after reboot (v0.17.1.14)

- [ ] **After merge, pull primary checkout and reinstall launchd wrappers.** `git -C /Users/xuyin/Documents/Repository/qa-skills pull` then `bash skills/customer-defect-triage/deploy/install-refresh.sh` so Application Support matches Git.
- [ ] **`serve-live.mjs` still calls Jira `/myself` before listen.** KeepAlive can crash-loop for 10s intervals until network/Jira is up; stock `run.sh serve` listened from disk without that gate.

## Customer defect triage LAN HTTP assign (v0.17.1.12)

- [ ] **Pull `main` on the launchd checkout and restart `:4319`.** Assign & comment used `crypto.randomUUID`, which is missing on `http://10.197.104.237:4319/`. After merge, pull `/Users/xuyin/Documents/Repository/qa-skills` and run `bash skills/customer-defect-triage/deploy/refresh-and-serve.sh`.

## Customer defect triage BCSA overlay follow-ups (v0.17.1.7)

- [x] **Ingest `processedBy` for BCSA / nwang.** Hour ingest uses `approveLiveEligibleRoster`. Ning comments on BCSA-5391 count as processed.
- [x] **Assign eligibility on BCSA.** Every live candidate `issueRestrictions` includes `BCSA`. Fake-Jira lizhu on BCSA-4944 no longer throws.
- [x] **Point launchd `QA_SKILLS_HOME` at a checkout that has this overlay.** Primary `/Users/xuyin/Documents/Repository/qa-skills` merged `origin/main` (`cfb901dc7`) and is serving `run-2026-08-18T11-13` (47 rows, 5 BCSA). Plist still points at that tree.

## Customer defect triage live filters (v0.17.1.9)

- [x] **Land last-update Shanghai match and the 8-column filter row.** After this ships, pull `main` on the launchd checkout (`/Users/xuyin/Documents/Repository/qa-skills`) and restart `:4319` so disk matches GitHub.

## Copied-run path rebase follow-ups (v0.17.1.8)

- [ ] **Renamed copies whose folder name is not the recorded run id.** Rebase keys on `basename(runDir)`. A tree moved to `/tmp/inspect` whose traces still say `/runs/20260817T050707Z-24a6b8f8/` is a silent no-op.

## Main-root managed clones follow-ups (v0.17.1.6)

- [ ] **Codex/Claude standalone source-repo adapter.** Those prefixes are classified as managed and fail closed unless `QA_SKILLS_MAIN_ROOT` is set. Add a registry walk only if those runtimes start shipping standalone clones.
- [ ] **Load node before `qa_skills_main_repo_root` on a managed clone.** Bash delegates to `cli/resolveMainRoot.mjs` before `load_node_runtime`; a Grok session with node only via nvm can fail at `REPO_ROOT=`.

## Customer defect triage 30-minute refresh follow-ups (v0.17.1.5)

- [ ] **Log a parse miss to the refresh `.log`, not only `.err`.** If `projectionPath` is absent, tee already wrote a green ingest to `.log` and `:4319` stays on the prior hour.

## Dynamic-template-v5 product replacement (v0.17.1.11)

- [x] **Chart a wayfinder map** to replace production Current QPO generation with Dynamic-template-v5 under a locked replacement-boundary. Start from `docs/handoffs/2026-08-18-qpo-v5-product-replace.md`. Do not treat the Replay Similarity-bar miss on BCVE-6124 as a pass.
- [ ] **Post-ship matcher / v5 draft retune.** Later effort after `simplified` is live. Do not rewrite Replay bars as a pass.
- [ ] **`run.sh` simplified-arm stamp read.** The post-2.5 reader is `node -e` + `2>/dev/null || true`. Add a subprocess test that `generator: simplified` actually enters the v5 arm.
- [ ] **4.5 / 5b / 7 consume a real v5-aliased draft.** Current consume tests use Current QPO-shaped bodies.
- [ ] **Clear `FQPO_GENERATOR_CLI` when the CLI omits `--generator`.** A leftover export in the same shell can one-shot-stamp a later key.

## Customer defect triage 30-minute refresh follow-ups (v0.17.1.4)

- [ ] **Fail loudly when launchd’s pinned Node is missing.** The wrapper still `source`s `lib/bash/nodeRuntime.sh` from Documents if `node` is not on PATH; under launchd that is TCC 126, so ingest never runs and the old page stays up.

## Customer defect triage 30-minute refresh follow-ups (v0.17.1.3)

- [ ] **Carry End-of-day `summaryArchive` from the latest hour.** `refresh-hour.mjs` still reseeds from pinned `run-2026-08-15T15`, so later days never accumulate.
- [ ] **Do not throw when mid-hour `runOnce` skips ingest.** `unusedRunId` plus an empty `captured` map makes `buildProjection` throw `overlay missing live bundles` until the Shanghai hour rolls.

## Customer defect triage assign-pending follow-ups (v0.17.1.1)

- [ ] **Replay skipped `load`/`paint` after an in-flight assign ends.** Browser Back during Commenting writes `state.query` then no-ops `load()`; a late pre-busy fetch can also paint a stale snapshot after busy clears.
- [ ] **Distinguish throw-after-Jira-write from a local 500.** A non-JSON 200 or dropped connection after the POST applies currently closes the modal and invites a second command id.

## Customer defect analysis follow-ups (v0.17.1.0)

- [ ] **Accept the absolute `--file` path that `init` prints.** `assertSafeFilenames` rejects `isAbsolute`, so an agent that copies the printed workspace path cannot publish without `cd`.
- [ ] **Keep Jira error bodies on failed attach/comment.** `curl … >/dev/null` drops `errorMessages` (permission, missing issue, wiki too large), so a 400 looks like a generic curl blip.
- [ ] **Disambiguate colliding attachment basenames.** Wiki `!file|thumbnail!` uses basename only; two `--file`s that share a name collide on the ticket.

## Human-only linked skills follow-ups (v0.17.0.0)

- [ ] **Codex implicit invocation.** `disable-model-invocation` is honored by Grok and Claude Code. If Codex still topic-matches campaign skills from `.agents/skills` descriptions, add a Codex-side deny (or unlink those campaigns from the Codex registry) rather than relying on the Claude flag.
- [ ] **Stale `ci-batch-report` mention in `android-jobs-analyze`.** That skill's SKILL.md still tells operators they may have set up `ci-batch-report`; point at `jenkins` / env vars only.
- [ ] **Instruction-layer lock-in.** The human-only contract test covers frontmatter + registries, not `CLAUDE.md`. Restoring “ALWAYS invoke qa-plan-orchestrator” would not fail CI.

## Customer defect triage follow-ups (v0.16.47.0)

- [ ] **Bound bulk Jira hydration and add rate-limit retry before scheduled rollout.** Stage 1 bounds each HTTP request and fails closed on malformed pagination, but `fetchCompleteIssues` currently hydrates all distinct issue keys concurrently and does not retry Jira 429 responses. Add an explicit concurrency policy plus `Retry-After` handling before Stage 7 enables unattended scheduled runs.
- [ ] **Prune stale source records when a Jira issue leaves the active snapshot.** Reconciliation currently overwrites returned keys without proving that records absent from the new search were removed; publish from a complete staged key set so zero-mismatch evidence cannot retain an out-of-scope issue.
- [ ] **Fence Jira search and hydration to one declared as-of snapshot.** An issue can enter or leave scope between search and per-issue hydration. Record a cutoff and reject or retry revisions that cross it so the roster represents one reproducible Jira view.
- [ ] **Serialize source rebuild publication and use per-run temporary result files.** Concurrent rebuilds can append competing journal suffixes and share `.result.json.tmp`; add a lock or compare-and-swap boundary plus nonce-scoped temporary output.
- [ ] **Propagate operational generation-read failures.** Treat permissions and transient I/O errors as failures rather than ordinary replay mismatches; only expected content-integrity differences should trigger repair publication.
- [ ] **Make excluded-project fixture accounting observe supplied inputs.** Define whether A3 counts rejected BCEN/BHDE fixture records or only emitted records, then add an explicit excluded-input regression so pre-filtering cannot make the count vacuously zero.
- [ ] **Strengthen local approval provenance.** The current hash binding detects byte drift but does not authenticate the human identity in locally writable approval files; define an operator-signature or protected-store trust boundary before unattended promotion.

## QPO forward-only review follow-ups (v0.16.44.3)

- [ ] **Make dashboard artifact reads descriptor-confined.** Open artifacts with
  no-follow semantics and verify the opened descriptor remains below the
  resolved run root, so a concurrent local path swap cannot escape confinement
  between validation and read. This is inherited by managed and trial sources.
- [ ] **Parse legacy migration verdicts only from explicit disposition sections.**
  Replace document-wide `- accept` / `- return phase5a` matching with the shared
  disposition parser so an unrelated bullet cannot satisfy the one-time legacy
  migration evidence contract.
- [ ] **Preserve migration integrity errors during trace-attempt resolution.**
  Do not let `resolveTraceAttempt()` convert a typed legacy migration failure
  into attempt `1`; retain the never-throws fallback only for non-critical trace
  reads, or move migration outside that helper.

## Post-campaign landmine follow-ups (v0.16.46.2)

- [ ] **Close wiki compiler on generation-state resume.** After `markWikiPending` confines paths, resume should still call `relayPendingWikiCompile` when only `wiki_generation` is set (not just legacy `wiki_pending_*`).
- [ ] **Do not rewrite invalid compile manifests as SPAWN_MANIFEST.** `relayOrThrowPending` currently turns validation/I/O failures into `OrchestratorSpawnSignal`.

## Error dashboard wiki finalization follow-ups (v0.16.46.0)

- [ ] **Close Phase 7 cost lifecycle on `runPhase.mjs` recovery.** BCIN-9122 wiki is compiled but the dashboard still shows Phase 7 `paused` (`cost+trace`) because recovery invoked `runPhase.mjs` directly and never wrote a cost `end`. Display prefers the cost fold when both channels exist.
- [ ] **Make a failed wiki compile retryable.** Terminal `failed`/`skipped` currently no-ops on `--resume` / `--force-wiki-compile`; recovering requires editing `run.json`.
- [ ] **Keep the compile-skip stamp across runs.** Staging `rawDir` is per-run, so the next finalize of the same key has `no_stamp` and recompiles.

## QPO frozen-evidence single-lane reset (v0.16.44.2)

- [ ] **Build one unified evidence package per configured ticket before relaunch.**
  In a fresh worktree, prove Design Doc, declared Figma or explicit N/A,
  cutoff-valid Jira, Jira-bounded GitHub, selected XF articles, wiki knowledge,
  and selected extra research in one hash-locked lane before the gated canary.
- [ ] **Expose recoverable relay failures without losing authorization lineage.**
  Preserve the append-only failure record in the projected operator view while
  retaining the authorized `spawn_manifest` continuation coordinate.
- [ ] **Constrain durable QPO failure diagnostics.** Preserve the coded halt
  reason from stdout without retaining arbitrary child output such as cookies,
  credential-bearing URLs, or unnamed tokens in campaign events.
- [ ] **Bound production Git recovery subprocesses.** Add explicit timeouts and
  actionable failures to worktree listing, repository resolution, and exact
  orphan-worktree removal so a hung Git process cannot hold the attempt lease
  indefinitely.

## QPO frozen-evidence backtest follow-up (v0.16.42.1)

- [ ] **Execute the approved staged backtest plan.** Continue from the unified
  Stage 1 contract in `docs/superpowers/plans/2026-08-11-qpo-golden-v1-unified-lane.md`;
  stop at every named gate and do not collect live evidence before approval.

## QPO frozen-evidence durability follow-ups (v0.16.44.1)

- [ ] **Publish mutable capture manifests atomically.** Preparation intentionally
  refreshes the relay manifest only after the preceding output and parent
  attestation are complete, but a direct write can still expose truncated JSON
  after interruption; use an atomic replace or digest-addressed dispatch file
  without weakening resumable Stage 4 ordering.
- [ ] **Preserve clean-checkout filesystem diagnostics.** Treat only `ENOENT` as
  an absent `output/` directory so permission and I/O failures cannot be
  reported as a clean checkout.

## QPO frozen-evidence Stage 3 follow-ups (v0.16.43.0)

- [ ] **Preserve subprocess signal and nonzero-exit failures before relay handling.** A terminated production QPO child can expose `code: null`, and a printed spawn manifest must not convert a crashing child into a successful pause.
- [ ] **Surface pause-persistence and lease-cleanup failures.** Do not hide a failed `qpo_paused` append or a subsequent lease-release failure behind the original work exception.
- [ ] **Make reclamation-guard cleanup observable and recoverable.** A failed guard or provisional-owner unlink must not leave later contenders blocked indefinitely without an actionable error.
- [ ] **Correct provenance regression choreography.** Make the coherent-family-omission and mid-read ancestor-change tests reach their named validation branches instead of passing through earlier fail-closed checks.
- [ ] **Split the production QPO integration boundary.** Extract focused materialization/workspace-recovery and relay-store modules from the current 306-line runtime without weakening the tested contracts.

## Knowledge Review Center follow-ups (v0.16.43.0)

- [ ] **Recover post-mutation refresh and projection failures with the original request ID.** When a durable effect commits but projection or client refresh fails, preserve the frozen attempt and idempotency key, surface the authoritative ambiguity, and provide a safe reconciliation retry instead of reporting a terminal failure.
- [ ] **Bound inline governance submission waits.** Add a request deadline or watchdog that converts a hung Promote/review request into the existing unknown-outcome retry state without trapping Inventory modal focus indefinitely.
- [ ] **Invalidate rationale when the review binding changes.** A same-digest status or version change must clear rationale and refresh the Queue row rather than enabling new actions with commentary written for an older review snapshot or leaving every action disabled without recovery.
- [ ] **Sequence concurrent Queue refresh publication.** Prevent an older action's delayed global refresh snapshot from overwriting a newer action's displayed status, journey, summary, or retained row result.
- [ ] **Keep pending and retryable rows visible through filter edits.** Changing Review Center filters must not hide exact content, frozen rationale, in-flight status, or the Retry control for an acted row.

## Knowledge Review Center follow-ups (v0.16.41.0)

- [x] **Rebuild or fail closed when the review projection is missing.** Missing state now raises a typed error and rebuilds deterministically from validated journal and inventory state under exclusive access; malformed existing state remains fail-closed.
- [ ] **Surface terminal replay degradation.** Expose a degraded or retryable terminal state when replay completion remains `activity_pending` so operators are not left with an apparently completed transition.
- [x] **Preserve inventory preview failures.** Inventory and retrieval preview failures now propagate with artifact context instead of becoming `digest: null` or disappearing from results.
- [x] **Fence projection rebuild publication.** Rebuild now holds the journal mutex across the authoritative journal read and durable projection write.
- [ ] **Deduplicate concurrent stale-review audit events.** Give GET-side `review.stale` events stable identities or transactional deduplication so concurrent requests cannot append duplicates.

## Knowledge Review Center follow-ups (v0.16.42.0)

- [ ] **Make projection duplicate validation linear.** Replace the persisted snapshot validator's repeated `findIndex()` scan with a single-pass `Set` so large projections remain O(n).
- [ ] **Preserve verifier stat diagnostics.** Propagate path and filesystem causes from `isNonemptyFile()` instead of reducing permission and I/O failures to generic missing-evidence messages.
- [ ] **Bind projection freshness to journal state.** Detect a valid but stale `current.json` after a crash between journal append and rebuild, then reconcile before exposing Inventory or Retrieval.
- [ ] **Digest-fence retrieval previews.** Compare the ranked inventory digest with the preview digest so a concurrent artifact replacement cannot inherit an older eligible status.
- [ ] **Make evidence verification single-snapshot.** Read each governed evidence file once and use the same bytes for semantic validation and receipt hashing to remove the validation/hash TOCTOU window.
- [ ] **Tolerate unrelated journal activity during processing recovery.** Resume an approved batch safely when unrelated audit events appear after prepare instead of stranding already-published output.
- [ ] **Validate source evidence-reference shape.** Reject or normalize non-array Inventory `evidence_refs` before projection merging so malformed records cannot crash summary endpoints.
- [ ] **Require zero residual path overflow.** Tighten the layout predicate so visibly wrapped text still fails when `scrollWidth` materially exceeds `clientWidth`.

## Golden corpus reliability follow-ups (v0.16.40.0)

- [ ] **Make corpus regeneration transactional.** Stage the complete candidate corpus in a sibling directory and atomically publish it, or add a builder lock plus atomic per-file replacement, so interruption and concurrent builders cannot expose a mixed old/new corpus to the dashboard or evaluation suite.

## Knowledge dashboard reliability follow-ups (v0.16.38.0)

- [ ] **Preserve Sync lock acquisition diagnostics.** Map only genuine contention to `ACTIVE_SYNC_OPERATION`; retain permission, filesystem, and process-inspection failures so operators receive an actionable cause.
- [ ] **Reconnect dashboard job polling after transient failures.** Add bounded request timeouts and retry scheduling for Sync and evaluation polls; this also closes the older v0.16.6.0 polling follow-up below.
- [ ] **Observe detached optional-load failures.** Attach a terminal rejection handler to optional dashboard-load continuations so a second failure cannot become an unhandled rejection.
- [ ] **Keep retrieval feedback out of the artifact governance projection.** Either filter schema-v2 retrieval events or project their selected-result identity explicitly so Review Feedback never renders blank stale artifacts.
- [ ] **Disable unavailable Sync actions.** When discovery returns zero targets, keep the start action disabled and explain the empty state instead of offering a deterministic `NO_SYNC_TARGETS` failure.
- [ ] **Degrade initial dashboard load when Sync discovery is unavailable.** Treat remote discovery as optional or return per-source diagnostics so a transient Confluence outage cannot block Inventory, Evaluation, and retained history.

## Phase 5a Stage 4 follow-ups (v0.16.32.0)

- [ ] **Complete live 8× paired experiment** `bcin-8194-phase5a-seed-20260806` via SPAWN_MANIFEST fills, then `verify` exit 0.
- [ ] **TDD-flip production unset `FQPO_PHASE5A_REVIEW_SEED` to true** only after verify; keep explicit `0` rollback.
- [ ] **Capture Stage 4 dashboard eyeball evidence** (treatment phase5a + relocations) after treatment runs complete.
- [ ] **Align comparison.md Verify ok with CLI attestation digests** (minor: renderComparisonMarkdown currently omits digests).

## Phase 5a Stage 3 follow-ups (v0.16.31.0)

- [ ] **Refresh stage-3-workflow-review.md counts** to cite fix-wave S3-A2 22 tests / `s3-a*-fix.log`.
- [ ] **Add e2e row for complete-valid-seed + partial-triad** (pure decision covered; shared archive path).

## Phase 5a Stage 2 follow-ups (v0.16.30.0)

- [ ] **Tighten lens hydration evidence rule to applicable rows only** if product wants parity with design §3.4 (current fail-closed requires evidence even when `applicable=no`).
- [ ] **Stage 3 must wire seed archival intentionally** — do not re-add seed keys to generic `reviewRoundPaths` without phase gating.

## Run-dashboard Stage 1 follow-ups (v0.16.29.0)

- [ ] **Log confine/hash I/O failures distinctly from missing files.** `confineExistingFile` / `sha256ExistingFile` currently collapse `EACCES`/`EMFILE`/oversize into null decoration with no server log, so operators cannot tell deleted bytes from permission errors.
- [ ] **Surface integrity drift for relocated opens when decoration SHA is stale.** L3 skips hash compare for relocated rows and may miss post-load tampering relative to stamped `served_sha256`.

## Knowledge inventory Golden Plans follow-ups (v0.16.28.0)

- [ ] **Reconcile Golden exact-reference registrations when corpus files change at runtime.** The catalog rereads manifests and components per request, while the confined reference registry is built at server startup; either snapshot both surfaces consistently or refresh registrations atomically so newly added/moved components do not produce a detail link that returns 404 and removed components do not remain readable until restart.
- [ ] **Reject ambiguous Golden manifest case identities and shared paths.** Manifest validation now requires explicit `cases` and `skips` arrays, but duplicate `case_id` rows or distinct IDs sharing one component path can still make detail selection or reference ownership ambiguous; validate unique case IDs and define whether shared paths are forbidden or deliberately shared before catalog publication.
- [ ] **Preserve bounded UTF-8 component previews at byte boundaries.** A preview cut through a multibyte code point currently renders a replacement character; carry incomplete bytes into the next bounded chunk or expose byte-safe encoding so malformed JSON and reference text remain exactly recoverable without exceeding the preview ceiling.

## Run dashboard landing follow-ups (v0.16.7.0)

- [ ] **Prevent stale feature navigation from opening the wrong run.** Rapid hash changes can let an older `openFeatureTrack()` resolution continue into `openRun()` after a newer feature selection won; bind the run-open continuation to the current navigation ticket so URL, displayed run, and annotation target cannot diverge.
- [ ] **Keep the asset-load remedy visible until styles are confirmed.** The shell guard currently hides after the JavaScript dependency graph composes; a selectively blocked revisioned stylesheet can therefore leave an unstyled dashboard without the remedy. Track the six approved stylesheet loads, or use a deterministic styled-readiness signal, before dismissing the guard.

## Knowledge inventory dashboard hardening follow-ups (v0.16.6.0)

The v0.16.6.0 adversarial landing review reproduced these risks in pre-existing sync and feedback paths. They are not introduced by the theme-console diff, which changes only static serving in `server.mjs`, but are recorded here rather than being lost in the PR discussion.

- [ ] **Make sync-run and feedback persistence crash-safe.** `syncRunRegistry.mjs` writes canonical JSON directly and `feedbackStore.mjs` can retain a stale lock after process death; use atomic temp-file replacement, recoverable trailing records, and bounded stale-lock ownership without weakening digest-chain serialization.
- [ ] **Reconnect sync polling after transient transport failures.** `pollSync()` stops scheduling after one failed or indefinitely hung status request, leaving a running sync disabled until reload; add a bounded request timeout and retry/reconnect policy with explicit operator state.
- [ ] **Make dashboard review submissions idempotent.** Approval and feedback controls remain active while a POST is pending, so a rapid double activation can append duplicate governance events; add client pending state plus a server-recognized idempotency key.
- [ ] **Make sync lock recovery resilient to PID reuse.** The canonical operation lock detects dead owners, but an unrelated live process that later receives the same PID can conservatively retain a stale lock; bind recovery to stronger process identity or a bounded operator-audited lease.
- [ ] **Rebuild sync run indexes as one recoverable projection.** Canonical `run.json` files are atomic, but a crash between the independent `index.json` and `latest-by-source-release.json` replacements can leave the two derived views momentarily inconsistent; add startup reconciliation or one generation pointer.

## Execution-contract schema follow-ups (v0.15.92.0)

- [x] **Reject completion-exempt initial campaign statuses.** Contract validation now permits only `pending` or `manual_required`; approved trims remain separate `deferred_coverage[]` metadata, and consumer-owned frozen-unit injection or priority tampering cannot replace campaign execution.
- [ ] **Validate frozen-contract surfaces against the platform route registry.** Contract building rejects an unregistered platform, but schema validation intentionally stays silent, so a hand-edited `Wearable-*` target can bypass route reachability checks.
- [ ] **Model cross-route canaries as separate campaigns or route-aware units.** A mobile-master campaign may retain a Library canary, while the v3 consumer currently assigns every canary the campaign route; changing this requires a scheduling design rather than a validator-only rejection.

## QA browser-test trace parity follow-ups (v0.15.91.0)

- [ ] **Validate post-completion artifacts structurally and distinguish absence from filesystem failure.** A truncated nonempty report currently suppresses regeneration, while permission and I/O failures are treated like a missing file.
- [ ] **Put a bounded timeout on `verifyPilotTrace.mjs` dashboard requests.** An accepted connection that stops responding can otherwise hang the required pilot exit gate.
- [ ] **Fail closed when gate tracing lacks run, stage, or gate identity.** Missing attribution currently drops the gate record silently instead of surfacing sticky trace failure.
- [ ] **Make exact-ID execution scopes dependency-aware.** Reject a selected unit whose prerequisite is excluded with an actionable error, or close the scope transitively, rather than reaching scheduler deadlock.
- [ ] **Lease post-completion handler execution across concurrent resumes.** Lifecycle JSONL rows deduplicate, but simultaneous report or GitHub-issue handlers can still repeat external side effects.

## BCIN-8194 Arm A Phase 7 follow-ups (v0.15.89.0)

- [ ] **Represent manual admin REST/I-Server campaigns with an honest non-UI execution coordinate.** Phase 7 cannot promote `CMP-2` or `CMP-6` because neither has a legal master; do not attach an unrelated Library UI coordinate merely to satisfy the contract.
- [ ] **Bind every P0/P1 campaign through a real fixture, typed environment/manual prerequisite, or explicit `none_required`.** The blocked run leaves `CMP-3`, `CMP-6`, `CMP-8`, `CMP-25`, `CMP-28`, `CMP-30`, `CMP-31`, and `CMP-34` unbound even though the classifier validates its own output.
- [ ] **Require a current human owner and evidence schema for manual P0/P1 gates before Phase 7.** Twenty campaigns are unsigned; the 2026-07-28 `xuyin@microstrategy.com` assignment is historical evidence and must not be silently renewed.
- [ ] **Make dashboard retry and failure accounting reflect the successful material round and current halt.** The live audit found stale/missing output declarations across Phases 2–7, duplicated error counts, and Phase 7 displaying an unrelated historical Phase 2.5 exception instead of its promotion refusal.

## BCIN-8194 dashboard-eyeball fixes — Stage 1 follow-ups (v0.15.86.0)

- [ ] **Claim or lock a Phase 5 review/refactor round before dispatch when two processes resume the same run concurrently.** Stage 1 makes single-process retries immutable and consistent across artifacts, cache, cost, trace, invocation, and declared I/O, but two simultaneous resumes can still both observe the same missing sentinel and dispatch duplicate paid work into one round. Resolve this at a safe local claim boundary with stale-lock recovery; do not infer exclusivity from the presence of a shared manifest alone.

## Surfaced by the BCIN-8194 annotation pass, Stage 1 (v0.15.76.0) — recorded, not fixed

- [ ] **The dashboard document scrolls sideways, and it is the "Run record" card.** At a 1280px
  viewport the document is 1449px wide; walking the tree for elements whose right edge exceeds the
  viewport puts the widest at `.card` "Run record" (right edge 1429). **Pre-existing and confirmed as
  such** by A/B against an unmodified instance on another port, where the same card is still the widest
  element — so it is not the agent-file tables added in this release, which measure at exactly their
  column width with `overflowsColumn: false`. It matters because `.tbl-wrap{overflow-x:auto}` exists
  precisely so the TABLE scrolls and the document does not: a page that scrolls sideways moves the
  header and the filter bar out of view, which is the reason that rule was written. The fix is the same
  one applied to the L1 table — bound the card and let its own content scroll — but it is a layout
  change to a component this pass did not otherwise touch, and doing it blind was the wrong call while
  screenshot verification was unavailable (below).
- [ ] **Nobody has LOOKED at the new agent-file tables.** Screenshot capture through the browser pane
  returned blank frames against this dashboard on every attempt, across two ports, two viewport sizes
  and a re-navigation. Layout was verified numerically instead — table width against column width,
  `scrollWidth` overflow, per-row heights — and the DOM text of both columns was read back from the
  live server on the real BCIN-8194 run, so the CONTENT is verified. What is not verified is how it
  looks: column balance, wrapping on a long agent name, the table's weight against the surrounding
  card. `dashboardPage.test.mjs`'s own header makes the general point better than this entry can — a
  136px column bug was found by a screenshot and by nothing else. Worth one human glance at
  `http://127.0.0.1:<port>/#qa-plan-orchestrator/BCIN-8194/20260728T034041Z-020d2b9d`, phase 1.

## Surfaced by the default-report-stamp pass (v0.15.75.0) — recorded, not fixed

The three open ones came out of that change's own pre-landing review, which also found one masking bug
that **was** fixed before landing (`provenanceBanner` no longer stays silent on a declined comparison —
see its header for the reproduction). They are deliberately left. The fourth was found by measuring
every committed report's provenance and was fixed on `main` by another session mid-review.

- [ ] **A negative run age reads as `in_progress`, so a clock-skewed run's violations are suppressed
  until wall-clock catches up.** `classifyRunStatus` ends `nowMs - activityMs > stalenessMs ? abandoned
  : in_progress`, and a negative difference is not `>` anything — so a run whose `trace.jsonl`
  timestamps are AHEAD of the clock that writes the report classifies `in_progress`, and
  `isGateEvaluable` is false for exactly that status, so every violation is suppressed. Two processes
  with skewed clocks is not hypothetical in this repo's EKS work. **It is not permanent** — the reviewer
  said permanent, and that is wrong: it self-heals once real time passes the skewed timestamp plus the
  six-hour window, so an NTP-scale skew of seconds is harmless and only a grossly wrong clock (a
  container dated next year) suppresses for long. Reachable only since the stamp defaulted, because
  `now` was previously null and a null `now` answers `abandoned`. **Not fixed here because the fix is a
  semantics choice, not a line of code:** `abandoned` matches the module's existing "unbounded age"
  precedent but reports violations against a possibly-live run, while `unknown` is the honest "no
  reading" answer but currently means "run.json was unreadable" everywhere it is explained. Picking one
  changes what a status MEANS, which this layer treats as a breaking change.
- [ ] **A run that crashes inside the staleness window now records a stood-down gate DURABLY, and
  `prune` can outlive the chance to re-reduce it.** A report written while a run is `in_progress`
  honestly records `not_yet_evaluated` with zero violations — correct at write time — and that goes into
  the durable record as well as the run directory. `runReportCli` also exits `0` rather than `1` for it.
  If nobody re-reduces after the window elapses, and `prune` later removes the run directory (the
  durable record deliberately survives it), those violations are permanently unrecorded. The dashboard
  now warns a reader looking at the run — that was the P0 fixed here — but nothing warns the durable
  tier, and `source` still falls through to `on_disk` for a declined comparison because an eighth
  `source` value would be a breaking change to a set consumers branch on exhaustively. The cheap
  mitigation is a re-reduce prompt or a re-run before `prune`; the honest fix is for the durable writer
  to mark a record as provisional when the gate stood down.
- [ ] **`writeJson` is not atomic, and the stamp makes a torn pair observable for the first time.**
  `generateRunReport` writes `run_report.json` and its durable twin with two sequential
  `writeFileSync` calls and no tmp+rename. Within one call the invariant holds — one object, two
  serializations of the same clock read — but a crash between the writes, or two sessions interleaving
  on one run directory, leaves the two copies with different `generated_at`. Previously both were
  `null`, so any race was byte-idempotent and invisible; now every write is unique and nothing verifies
  the pair. `output/` and `runs/` are a shared store multiple sessions write to, so the interleaving is
  the realistic case, not the crash.
- [x] **`qa-browser-test` had no entry in `tools/run-dashboard/skillRegistry.mjs`, so its reports were
  reduced against an EMPTY pipeline.** Measured during this pass (the qbt report on disk reduced with
  `pipeline=0`), and **fixed independently on `main` by `3fc93748` while this branch was in review** —
  the registry now carries qa-browser-test's `TRACE_PIPELINE` and its `events.jsonl` cost channel. Kept
  as a closed entry rather than deleted because the finding and the fix came from two different
  sessions on the same day, and the next reader deserves to know the measurement was real: the
  recomputed half of the provenance comparison was being computed with no reserved row set, which is a
  different completeness question than the one the committed report answered. It happened to `agree`
  for the one qbt report on disk, which was luck rather than a property.

## Surfaced by the declared-inputs / report-provenance pass (v0.15.74.0) — all three closed in v0.15.75.0

Found while filling in qa-browser-test's input tables and teaching the dashboard to check a committed
report against its own trace. None was caused by that work. All three are now fixed; kept here with
their outcomes because two of them ended somewhere the original entry did not predict.

- [x] **Nothing on the ordinary path stamped `generated_at`, so `unknown_provenance` was true of every
  report on disk and distinguished none of them.** Fixed: `generateRunReport` in
  `lib/run-trace/reportIo.mjs` now defaults the stamp to the real clock at the write boundary (that
  file is I/O, so a clock read is legal there, unlike in the pure reducer it calls), and
  `--generated-at` is the override it always meant to be. Reports already on disk were **not**
  retro-filled — stamping them with a later clock would manufacture exactly the evidence the check
  looks for.
  **It changed `status`, not only the stamp**, and in the opposite direction to the one the handoff
  predicted: `classifyRunStatus` answers `abandoned` for a null `now` (not `in_progress`), and
  `abandoned` IS gate-evaluable, so an unstamped report of a run that was live seconds ago recorded
  `abandoned` and reported its open stages as violations. With a real `now` that run reads
  `in_progress` and the gate stands down. A run quiet for longer than the six-hour window still reads
  `abandoned`.
- [x] **One committed `run_report.json` disagreed with its own trace.** The original entry said two;
  measuring all five with the dashboard's own reducer found exactly one —
  `20260727T111947Z-b9510658`, listing `missing_declared_artifact@phase5a::1` twice where the reducer
  produces it once. **Diagnosed before repairing, and the diagnosis is why the repair was cheap:** the
  trace legitimately declares that output twice (phase5a::1 was dispatched twice, `io/out` records at
  13:41:26Z and 14:04:18Z), and the reducer of the day emitted one violation per declaring record
  because `traceEvidence` collected `declaredOut` as a plain array. Commit `a3210a61` (v0.15.67.0,
  2026-07-29 16:16) made it a Map keyed by `(stage::attempt, path)`; the file's mtime was 09:43 the
  same day. **The file was simply old, not tampered with.**
  Repaired by option 3 of the handoff's table — the divergence, its cause and the repair recorded as
  an `error` annotation against the run FIRST, then `runReportCli` re-run to let the reducer win. The
  annotation store is append-only, sits outside every run directory and outlives `prune`, so the
  repair is auditable and the next reader does not re-diagnose it. No repair route was added to the
  dashboard: a control plane is out of scope for it by decision 5 of its own plan.
- [x] **`dashboard.html` had no DOM-level test, only a parse check and source greps.** Fixed rather
  than declared: `tools/run-dashboard/tests/dashboardPage.test.mjs` evaluates the real page in jsdom
  (`runScripts: 'dangerously'`, no copied fragment) and calls `provenanceBanner` and
  `headlineCallout` with fixture view models. It asserts `textContent` and STRUCTURE, never pixels —
  no screenshot-diff tool was reached for, because this repo has a whole skill for image comparison
  and its own history of false alarms from it. The 136px `dl.kv` bug is pinned by the structural
  decision its fix rests on (the differences are not in a `dl`), and that assertion was **verified by
  reintroducing the bug**: two tests fail, and pass again once it is reverted.
  The harness immediately earned itself by finding an untested corner: a STAMPED report whose
  comparison was merely DECLINED renders no banner at all, which is correct (a warning that fires on
  the passage of time is one readers dismiss) and had nothing pinning it.
  **Still true and now declared:** this is not a pixel test. A layout regression that keeps the
  structure and changes only the CSS is still found by looking.

## Surfaced by the after-S11 pass (v0.15.73.0) — recorded, not fixed

Found while giving the ratchet a trigger. None was caused by that work.

- [ ] **`skills/qa-plan-orchestrator/scripts/test/` is outside every automated scope, and that is now
  the only unfixed half of #502.** The two red tests that issue was filed for were fixed by #503 while
  it was being written, and it is closed. What stands is that nothing would have caught them: neither
  the dormant `.github/workflows/tests.yml` nor the new `.githooks/pre-push` runs that directory, so
  the next pair merges red the same way. Widening the scope needs a MEASUREMENT first — 462 files,
  many spawning subprocesses, which is the flakiness the narrow scope exists to avoid. Per the
  workflow's own header: widen only against a repeated measurement, never against a directory name.
- [ ] **`skills/qa-plan-gap-miner/scripts/test/` flakes under concurrent load.** Four runs of the full
  vitest suite while another session ran vitest in a sibling worktree: two clean, one with 7 failures,
  one with 4. Every failure was a TIMEOUT (10s / 20s / 30s / 39s) in
  `run.boundaryProposals`, `run.help` and `run.missingFindings`, and all 9 tests in those three files
  pass in 3 s when run alone. This is the documented spawn-under-load class, not a regression — but it
  is why `npm test` cannot be the pre-push gate, and it is worth a bounded fix (raise those suites'
  spawn timeouts, or route them through `test-support/spawnResilient.mjs`) before anyone proposes
  widening the scope above.
- [ ] **`/api/index` rebuilds the whole annotation digest on every request.** `digestOf` walks
  `output/.annotations/**` and parses every JSONL file so the board can tag annotated rows. One file
  today, so it is free; it is a per-request full walk regardless. If the store grows to hundreds of
  runs, cache it against the directory mtime rather than making the board slower to render than the
  index it is rendering. `routeFeatureAggregate` also computes it before the 404 check, which is
  wasted work on a wrong feature key.
- [ ] **The dashboard page's rendering is only PARTLY tested.** Narrowed in `0.15.75.0`, not closed:
  `tools/run-dashboard/tests/dashboardPage.test.mjs` now loads the real page in jsdom and calls
  `provenanceBanner` and `headlineCallout` with fixture view models, so the harness exists and the
  pattern is established. What is still verified only by opening the page is everything else in
  1800+ lines of rendering logic — the annotation panel, the severity toning, the two table layouts,
  `artifactCard`, `renderPhases`. Extending the harness to those is now a fixture problem per function,
  not a bundling problem. And it remains a `textContent`/structure harness, never a pixel one: the
  column that landed off-screen was caught by looking, and a CSS-only regression still would be.

## BCIN-8194 traced pilot — open items (v0.15.58.0)

Surfaced by the 2026-07-29 pilot. Full detail in `docs/handoffs/2026-07-29-bcin-8194-traced-pilot.md`.

- [ ] **Finish Stage 6 for run `20260728T100433Z-e4466533`** — 13 of 14 browser-executable units
      remain, so the run is not `finalized` and the PILOT's third goal is unmet.
      `campaign_303cec68:master` passed (`check_d129c715`).
- [ ] **Reconcile lane accounts with Stage-5 fixture ownership.** Stage 5 creates objects as
      `QA_LIBRARY_DEFAULT_USER`; Stage 6 lanes authenticate as `QA_LANE_<k>_USER`. Per-user objects
      (subscriptions) are then invisible from every lane — a lane sees an empty list, not an error.
      Either create fixtures per-lane, or let lanes share the fixture owner. Documented as a
      landmine in SKILL.md; not fixed.
- [ ] **`TMPDIR` clobbers the playwright socket path.** Each Stage-6 unit's manifest env re-points
      `TMPDIR` at a ~155-char scratch dir, which blows the 104-byte `sun_path` cap regardless of
      session name. Units must currently save and restore the real `TMPDIR` by hand. Fix at the
      manifest/bootstrap layer so a unit cannot get this wrong.
- [x] **`grep -qw "$QA_BROWSER_PW_SESSION"` false-positives against lane names** — `-` is not a word
      character, so `-w` matches inside `qa-BCIN-8194-w1` and a unit concludes the base session is
      open when only lanes exist. Fix the documented bootstrap guard to match the whole line.
- [ ] **Subagents cannot run the strategy-test preflight.** `qa-dep-classifier` and
      `qa-object-creator` lack the `Skill` tool, so the `Skill({skill:"strategy-test"})` step in
      every spawn manifest errors; they compensate by reading the files directly. They also do not
      inherit orchestrator credentials, so a lapsed session cannot re-authenticate mid-unit.
- [ ] **A subagent may return `result.json` as chat text instead of writing `output_file`.** That
      scenario then counts as **blocked, never pass**, silently losing a real verdict. Observed once
      this pilot. Verify the file exists after each dispatch, or make the contract enforce it.
- [ ] **Mobile units are mis-routed upstream.** qa-plan-orchestrator's execution contract routed all
      23 BCIN-8194 units `route: browser`, including 6 Android and 3 iOS units (20 of 68 checks).
      Five are P1, making the frozen `p0p1FixtureBlockMax` (0%) unsatisfiable without `waive-gate`.
      Fix belongs in the planner, not qa-browser-test.
- [ ] **Consolidate the strategy-test inbox.** `skills/strategy-test/drafts/inbox.md` was archived
      intact to `drafts/inbox-archive-2026-07-28-pre-BCIN-8194-pilot.md` (1655 lines, gitignored) to
      clear Stage 1's `LEFTOVER_INBOX` guard, and was never consolidated. It holds prior BCIN-8194
      Mailpit knowledge (the Webmail device id routing to Mailpit; "Run Now" has no toast, so the
      only reliable oracle is a Mailpit message delta).

## BCIN-8194 backtest — four upstream fixes (v0.15.57.0)

Surfaced by the 2026-07-28 gating backtest. Land all four before the stratified-5, or each is paid
five more times. Full detail in `docs/handoffs/2026-07-28-bcin-8194-backtest.md`.

**All four landed 2026-07-29** on `claude/bcin-8194-upstream-fixes`. The stratified-5
(`BCIN-8171`, `BCIN-8038`, `BCVE-8234`, `BCED-4819`, `BCIN-8337`) is no longer blocked on them;
S7 (cross-run index + eligibility floor) still comes first per
`plans/2026-07-26-run-trace-observability.md` revision 3.


## PR #458 — raised during review, deliberately not fixed (v0.15.59.0)

Three findings surfaced while landing the four fixes above. Each was left alone on purpose, and
each reason is a real trade-off rather than a deferral — read the reason before "just fixing" one.
They lived only in the PR #458 body until now.

- [ ] **`findLatestPhaseDraftPath`'s `readdir().catch(() => [])` swallows non-ENOENT errors.**
      `draftPaths/draftPathResolver.mjs:41`. The catch exists to make an absent `drafts/` read as an
      empty listing, which is correct. But it also absorbs `EACCES`, `ENOTDIR` and `EMFILE`: the
      resolver then finds no `phase4_5` draft, concludes the XF audit did not run, and silently
      reverts phase 5a's baseline to `phase4b` — **the exact vacuous no-diff pass fix 2 exists to
      prevent**, reintroduced by a permissions problem instead of a mapping bug, and with no message
      anywhere. *Not fixed because:* this is a pre-existing shared primitive with eight call sites
      across phase4a/4b/5a/5b/7 draft resolution. Narrowing the catch to ENOENT changes error
      handling for every phase at once, and a phase that currently degrades quietly would begin to
      throw. That is probably the right change; it is not a change to make as a rider on a fix whose
      evidence is about something else. Do it with its own test matrix over all eight sites.
- [ ] **A zero-token `change_id` cell is as unresolvable as a multi-id one, and is ungated.**
      `context/traceabilityRowContract.mjs:47` — `CHANGE_ID_TOKEN_RE` matches `PR-1234`, `#1234` and
      hex SHAs. Real cells like `pull/16224` or `see linked PRs` yield **zero** tokens, so
      `validateTraceabilityChangeIdCells` has nothing to call ambiguous and the row passes. Downstream
      that is identical to the multi-id case the fix now halts on: the evidence inventory has no
      resolvable id, and phase 5a fails three phases later naming the spine value. *Not fixed
      because:* widening the gate to "zero tokens is also a violation" adds false-positive surface on
      a check that **halts the run at phase 1**. A legitimately empty or `—` cell is already skipped
      by `parseFirstTableCells`, but the space of near-empty spellings is not enumerated, and the cost
      asymmetry is severe — a missed detection costs one late failure; a false positive stops a
      healthy run at the first phase. Needs a corpus of real phase-1 artifacts before widening.
- [ ] **`parseFirstTableCells` reads every `|...|` line in the artifact, not the first table.**
      Same module, `:21`. The name says "first table"; the loop does not stop at the first blank line,
      so a second table, an appendix, or an echoed example row in the agent's output is parsed as
      traceability rows and gated. This was **read-only at phase 3** before fix 1 — a spurious row
      widened a risk-gate set and nobody noticed. It is now **run-halting at phase 1**, so the same
      spurious row aborts the run. *Not fixed because:* bounding the parse to one table changes what
      the phase-3 risk gate sees as well (the parser is now shared, which is the point of moving it),
      and no fixture in the corpus currently exercises a two-table artifact. Fixing it blind risks
      trading a false halt for a silent under-read, which is worse.

## S7 cross-run index — review residuals (v0.15.60.0)

Raised by the pre-landing and adversarial reviews. The five P0s they found are FIXED and
regression-tested (`lib/run-trace/tests/indexHonesty.test.mjs`, plus the malformed-pointer and
prototype-key cases). These four are what I deliberately left.

- [ ] **`readLatestPointer` accepts a multi-line pointer.** `lib/run-trace/runRegistry.mjs:99`
      only `.trim()`s, so a pointer repaired with `>>` instead of `>` reads back as `"r2\nr1"` —
      a string equal to no run id. `prune` now refuses on it (`PRUNE_REFUSAL.LATEST_MALFORMED`),
      which closes the data-loss path, but every OTHER consumer — `resolveRunDir`,
      `runResolution`, `--resume` — still silently resolves that garbage. *Not fixed because:*
      it is a shared primitive on `resolveDefaultRunDir`'s hot path, and the 2026-07-29 session
      already has one finding of exactly this shape
      (`findLatestPhaseDraftPath`'s `readdir().catch(() => [])`). Changing a shared resolver as a
      rider on a feature PR is how the phase-5a baseline bug shipped. Fix it with its own test
      matrix over all consumers.
- [ ] **A crashed `prune` leaves permanently unprunable debris.** `rmSync(recursive)` is not
      atomic. If it removes `run.json` before the directory, the remnant re-reads as
      `finalizedAt: null` and `prune` refuses it as `unfinalized` forever; only a manual `rm`
      clears it. *Not fixed because:* the remedy is either a two-phase rename-then-delete or a
      resume path, and both add machinery to the one destructive verb in a tool whose stated
      design is "never a reaper". The failure is loud, rare, and has a one-line manual fix.
- [ ] **`prune` is three unsynchronized reads.** `listFeatureRuns` → `readLatestPointer` →
      `rmSync`. A resume that finalizes the target and rewrites `latest` between the pointer read
      and the unlink deletes what has just become the latest run. *Not fixed because:* locking a
      local operator CLI against a supervised pipeline that pauses at every `SPAWN_MANIFEST` is
      not obviously worth it — but note run directories ARE shared across worktrees (plan
      assumption 3), so this is not purely theoretical.
- [ ] **`index` re-reads every `trace.jsonl` in full to take one max timestamp.** `liveStatus` in
      `lib/run-trace/indexIo.mjs` parses every line of every run's trace and cost channels only to
      derive `last_activity_at`. O(all trace bytes) per invocation. Fine at today's 55 run
      directories and ~158 KB largest trace; wants a tail-read if the tree grows an order of
      magnitude.

## S9-minimal dashboard — surfaced by S9-minimal, fixed in the S9-leftovers pass

The dashboard's job is to surface upstream defects; fixing them is separate work
(`plans/2026-07-29-s9-minimal-dashboard.md`, Out of scope). These are what it made visible.


## Surfaced by the dashboard-enhancements pass (v0.15.69.0) — recorded, not fixed

Found while adding feature-key aggregation, the operator-prompt capture, the full artifact panel and
annotations. Neither was caused by that branch and neither is in its scope.

- [x] **A committed `run_report.json` can disagree with its own trace, and the dashboard serves the
  committed one without saying they differ.** BCIN-8194's pilot ships `completeness: pass / 0
  violations` on disk while recomputing from `trace.jsonl` at that branch point produced `fail / 4` —
  the false positive v0.15.68.0 then fixed. The report's `generated_at` is `null`, so it was not
  written by `generateRunReport`. `stalenessOf` compares the report's mtime against the trace's and
  answers `fresh`, so the page badges it "committed report" and shows numbers no reducer would
  produce today. Freshness by mtime cannot detect a report that was never generated from the trace it
  sits beside. Options: stamp `generated_at` as a required field and treat its absence as
  `unknown_provenance`, or recompute-and-diff on load and show both when they disagree. The second is
  the honest one and the more expensive.
  *Landed (v0.15.74.0): both, in that order.* `lib/run-trace/dashboard/reportProvenance.mjs` is a pure
  comparison over the schema version, the completeness verdict, the violation count and the violation
  identities — nothing time-derived — and it DECLINES to compare (`agrees: null`) when the run's status
  changed since the report was written, because the gate is evaluated against that status. `source`
  gained `unknown_provenance` and `on_disk_disagrees_with_trace`, and L2 states the difference field by
  field. Measured on the five reports on disk: four unstamped, and one of those four also disagrees
  with its own trace — it lists the same `missing_declared_artifact` violation twice where the reducer
  produces it once.
- [x] **`package.json` version (`0.15.7.0`) has drifted from `VERSION` (`0.15.69.0`).** Already noted
  in the v0.15.68.0 entry; repeated here because a release commit touches `VERSION` and never
  `package.json`, so the gap widens by one every release and `npm test`'s banner prints the stale one.
  *Landed (v0.15.70.0):* the field is **deleted**, not synced, with `private: true` in its place —
  see the S9-leftovers item below for why one fact beats two that must agree.

## Surfaced by the gate-blindness leftovers pass (v0.15.72.0) — recorded, not fixed

Found by running the full suite against the merged state and then against a clean detached worktree at
`origin/main` to classify. Neither was caused by that branch.

- [x] **Two qa-plan-orchestrator tests are RED on `main` and nothing noticed.** Verified failing at
  `origin/main` 26a8e395 with no local changes, so they merged red — the same shape as the qbt-ratchet
  drift recorded under v0.15.71.0, and for the same reason: no trigger ran them. Neither is inside the
  CI scope `.github/workflows/tests.yml` runs (`lib/tests/`, `lib/run-trace/tests/`,
  `tools/run-dashboard/tests/`, `test-support/tests/`), so the new job will not catch them either —
  which is the more interesting half of this item.
  (a) `skillGovernance/featureKeyedBacklink.test.mjs:11` dies `ENOENT` on
  `knowledge/domain/advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md`, which
  exists on disk as `…md.archived-20260724` — the article was archived and the test pinned to it was
  not. (b) `runPhase2_5.test.mjs` case *"(a) matching digest -> spine reused, no re-dispatch"* expects
  no dispatch but `resolveOrDispatchSpine` → `siblingSpineGate.dispatchAttempt` →
  `spawnAgents.runSingleAgent` throws `OrchestratorSpawnSignal`, so on a MATCHING digest the gate
  re-dispatches. Decide per case whether the reuse path regressed or the fixture no longer produces a
  matching digest — the first is a real bug in spine reuse, the second a stale test.
  *Landed (#501):* both were STALE FIXTURES, but only after the product bug each looked like was
  ruled out. (a) was a knowledge-base CONSOLIDATION, not a loss — `06ff25c3` merged the BCIN-8337
  article into the BCIN-8729 one, which declares both keys in `source_history` and carries the
  backlink forward; the test now resolves by provenance rather than filename, since `.archived-*`
  files are also purged wholesale. (b) was NOT the reuse path: instrumented, the digest gate returns
  `reuse` on matching digests: what re-dispatches is `finalizePhase`'s SIBLING_EVIDENCE_NOT_CITED
  feedback round re-entering `runPhase2_5` with `siblingFeedbackRedispatch: true`, which bypasses the
  gate by design; the fixture now cites the artifact its manifest selects. Both repairs re-broken to
  prove they still fail on a real regression. **Both files remain OUTSIDE the CI scope and can rot
  the same way** — see `docs/prompts/run-trace/after-gate-blindness-leftovers.md`.

## Surfaced by the gate-blindness pass (v0.15.70.0) — all four landed in v0.15.72.0

Found while separating an absent `run.json` from an unreadable one. None was caused by that branch and
none was in its scope. Full brief:
[`docs/prompts/run-trace/leftovers-after-gate-blindness.md`](docs/prompts/run-trace/leftovers-after-gate-blindness.md).

- [x] **`indexIo.readDurable` is the same defect one file over, on the record the L0 board reads.** Its
  first bare catch collapses `EACCES`/`EISDIR` into `NO_DURABLE_RECORD`, whose text is *"no durable
  record exists for this run; run the report CLI"* — false for a permissions problem, and it sends the
  operator to regenerate a record that is sitting right there. Its second catch answers
  `UNREADABLE_DURABLE_RECORD` with no reason, so a truncated write and a hand-edited array are one
  sentence. The module's own header three lines above states the rule the code breaks. Fix is already
  written one file over (`reportIo.mjs`'s `readRunJson`): `parseJsonNamed` + `describeReadFailure`,
  ENOENT split from the rest, reason carried into `index_reason`.
  *Landed (v0.15.72.0):* exactly that. Absent / truncated / empty / `chmod 000` / parses-to-non-object
  now produce five distinct `index_reason` strings, and the `chmod` one no longer says "no durable
  record". `describeJsonShape` moved to `lib/json-io.mjs` so `reportIo` and `indexIo` reject a
  non-object document in one wording rather than two. End-to-end: the reason survives
  `buildCrossRunIndex`, `viewModel`'s `admissionOf` and the `run-trace index` CLI listing.
- [x] **Two raw `JSON.parse(readFileSync(...))` run.json reads throw unattributed** —
  `lib/run-trace/migrate.mjs:25` and `skills/qa-plan-gap-miner/scripts/lib/runManifestState.mjs:23`.
  The LESSER half of the defect: they throw rather than swallow, so nothing goes silent; what is lost
  is the path, the byte count and empty-vs-truncated. A migration walking a tree of run dirs dies
  saying `Unexpected end of JSON input` without naming which one.
  *Landed (v0.15.72.0), and the "lesser half" framing was WRONG for one of the two.* `migrate.mjs`'s
  parse sat inside `catch { return null }`, so a truncated or `chmod 000` run.json became
  `hasRunJson: false` and the plan reported `no_run_json` — the exact blanket message
  `migrationPlan.mjs`'s own header warns "sends the next reader to a file that is present and
  healthy". It now returns `runRegistry.listRuns`'s `{ data, present, readFailure }` shape and a new
  `unreadable_run_json` fallback reason, checked ahead of the missing-field ladder. The gap-miner read
  was the genuinely mechanical half: still throws, now with the path attached, and it gained its first
  test file.
- [x] **`listRuns` swallows its `readdir` error and only one of three callers compensates.**
  `collectIndexRows` probes `runsRoot` first and pushes to `walkErrors`, with a comment saying the
  bare catch cannot be changed as a rider because it is on `resolveDefaultRunDir`'s hot path.
  `listFeatureRuns` and `resolveDefaultRunDir` get the bare `[]`, which reads as "this feature has no
  runs" for a directory that could not be opened. A design decision — `{runs, error}` and update three
  callers, or document the probe as mandatory — not a drive-by throw.
  *Landed (v0.15.72.0) as `{runs, error}`.* Documenting a mandatory probe was rejected because four of
  the five call sites had already forgotten it. ENOENT stays a real answer with `error: null`.
  `collectIndexRows` dropped its duplicate probe; both `runReportCli`s and `run-trace prune` report
  `RUNS_ROOT_UNREADABLE` instead of `NO_RUNS_FOUND` / `RUN_NOT_FOUND`; the WRITE path refuses with a
  new `REFUSAL.RUNS_ROOT_UNREADABLE` rather than minting beside a run it could not see. Not the throw
  the item warned against — `mintRunDir` cannot create a directory inside an unreadable `runs/`
  either, so the run was already dead, it just died of an anonymous `EACCES`. The two
  `resolveLatestRunDir*` read helpers drop the error deliberately, documented at both definitions:
  their contract with `publish.sh` and `qa-summary` is one path on stdout.
- [x] **`REPORT_SCHEMA_VERSION` is still 1 after gaining `run.state_read_failure`.** Deliberate and
  defensible (additive; consumers read through `orNull`/`isObject`; a test pins "absent is not
  damaged"), but the version now means "1" for two shapes and the next additive field faces the same
  question with no recorded answer. Decide the rule — breaking-only, or additive bumps too — and write
  it into `report.mjs`'s header.
  *Landed (v0.15.72.0): BREAKING-ONLY, version stays 1.* `report.mjs`'s header now defines additive (a
  field every consumer safely ignores, whose absence in an older record is not damage; a new member of
  an open set) against breaking (removal, rename, type change, a change in what a value MEANS, a new
  member of a set consumers branch on exhaustively), and states that a bump must arrive WITH a
  compatibility read. The other six `*_SCHEMA_VERSION` constants in the layer point at it — a rule
  written into one of seven sibling files is half a rule. Two tests make it operative: the literal `1`
  is pinned, and the additive field is asserted to be emitted as `null` rather than omitted.

## Surfaced by the S9-leftovers pre-landing review — PRE-EXISTING, deliberately not fixed there

Found while reviewing the four items above. Each is older than that branch and none was caused by it;
they are recorded rather than fixed because the prompt's own instruction was not to widen those fixes.
All three are the same shape as the defect the `parseJsonNamed` work removed: an error that reaches an
operator with its cause deleted.

- [x] **The sticky trace-write flag is read through `readJson(...).catch(() => null)`**
      (`lib/run-trace/stickyFlag.mjs`), so a truncated `run.json` becomes "no sticky flag". The
      completeness gate then emits no `trace_write_loss` and reports **clean on a run whose trace
      writer died** — the gate under-reporting, which is the one failure mode it exists to prevent. The
      module's own header argues the opposite: the flag lives in a different file through a different
      module "precisely so a dead trace channel can still report its own death". The catch discards
      that. Note the branch's `describeReadFailure` now makes the refusal legible ONE layer up, so the
      fix is to stop swallowing, not to add a message.
      *Landed (v0.15.70.0):* the catch is gone from `readTraceWriteFailures`, and the LIVE path — a
      second, unlisted copy of the same shape in `reportIo.mjs`, which is what the reducer actually
      reads — was the larger half. That copy also fed `run.status`, where a missing `finalized_at`
      resolved to `in_progress`, the one status that makes `checkCompleteness` suppress **every**
      violation type. `readRunJson` now separates ABSENT (ENOENT) from UNREADABLE (parse failure,
      `EACCES`, `EISDIR`, parses-to-non-object); an unreadable one classifies `unknown` rather than
      `in_progress`, `unknown` is gate-evaluable, and the new `run_state_unreadable` violation carries
      the path and the reason. Measured before the fix: a truncated `run.json` and an absent one
      produced byte-identical reports.
- [x] **`relocated` is keyed by path alone** (`lib/run-trace/completenessChecks.mjs`), so a relocation
      recorded by ANY attempt suppresses `missing_declared_artifact` for that path in EVERY attempt of
      every stage. An attempt-1 archival therefore hides an attempt-2 loss of the same path. Raised
      independently by two reviewers, and it now sits directly beside a supersession rule that IS
      correctly scoped to `(key, path)` — the inconsistency is the tell. Not folded into that fix
      because the prompt scoped it to retry semantics and this is a different claim.
      *Landed (v0.15.70.0):* keyed by `(key, path)`, the same key `declaredOut` already used.
      `recordRelocation` stamps the relocation and the declaration it supersedes from one
      `resolveTraceAttempt`, so the archival case the flat set existed for still clears.
- [x] **Eight more `readJson(...).catch(() => null)` sites discard the new attribution** —
      `executionStage.mjs`, `executionStatePreparation.mjs`, `reconciler.mjs`, `runV2Guard.mjs` (×2),
      `progressReconciler.mjs` (×2). They also swallow `EACCES`/`EISDIR`, rendering "no manifest" for a
      permissions problem. `lib/run-trace/runRegistry.mjs` is the same shape: a bare catch turns a
      mangled `run.json` into `{readable: false}`, so the operator sees `unreadable_provenance` and
      never learns why — the natural next `parseJsonNamed` call site.
      *Landed (v0.15.70.0):* judged per site, not swept. `lib/json-io.mjs` gained `readJsonOrFailure`
      — the honest form of the same intent, returning `{value, failure}` and treating ENOENT as
      absence rather than damage. The four GUARD sites (`executionStatePreparation`, `runV2Guard` ×2,
      `progressReconciler` ×2) now carry the reason into the typed `V2_MANIFEST_REQUIRED` message,
      which previously named three possible causes and distinguished none. `runV2Guard`'s
      `task.json` read additionally treats present-but-unreadable as a v2 SIGNAL: fail-closed is the
      module's contract, and "could not parse" is not evidence of a v1 run. The two sites that render
      no message (`executionStage`'s v3 detection, `reconciler`'s manifest read) stay bare catches on
      purpose — the reason is deferred, not lost, because every path out of them re-reads the same
      file where a message IS rendered; each now says so in a comment. `runRegistry` and `indexIo`
      both parse through `parseJsonNamed` and carry `provenance_read_failure` to the eligibility
      verdict, so `unreadable_provenance` finally distinguishes a chmod from a truncated write.
- [x] **`package.json` `"version"` is `0.15.7.0` while `VERSION` is two orders of releases ahead.**
      Release commits touch `VERSION`, `CHANGELOG.md` and `TODOS.md` only, so the manifest has drifted
      and now reads as an older release than the repo has cut. Left alone here because correcting it is
      a release-convention decision, not part of this branch.
      *Landed (v0.15.70.0):* the field was **deleted**, not bumped, and `private: true` added in its
      place. Nothing in the repo reads `package.json.version` — `bin/qa-skills` and
      `bin/qa-skills-update-check` both `cat VERSION` — and the package is not published, which is why
      sixty-one releases of drift went unnoticed. Syncing would have left two facts that must agree;
      `lib/tests/versionSingleSource.test.mjs` pins the deletion so it cannot be helpfully restored.

## Tests

- [ ] **A `lib/eval-harness` case for the combined-`change_id` cell.** PR #458's fix 1 is two
      surfaces, and only one of them is tested. The phase-1 halt is covered by 13 contract cases and
      3 wiring cases, so a `PR-16224 + PR-16279` cell that reaches post-validation is caught. Nothing
      covers the other half: whether the **agent** complies with the new one-row-per-change rule in
      `phase1ArtifactRequirements.mjs` and stops emitting the combined cell in the first place. That
      is a semantic-quality question about a prompt, so per the plan's blind spot 7 it belongs in
      `lib/eval-harness`, not vitest — a snapshot test would only pin the prompt's bytes, not its
      effect. Carried since the 2026-07-28 backtest handoff.

## run-trace B0 for qa-browser-test — deferred residuals (v0.15.54.0)

Full sequencing lives in `plans/2026-07-28-run-trace-qa-browser-test.md`; the next session's
starting point is `docs/handoffs/2026-07-28-run-trace-qa-browser-test-b0.md`. These two are
*shipping known-open*, not merely unstarted:

- [ ] **6 pre-sandboxing test-debris directories sit in the operator's real output tree** —
      `BCFR-1785220663727`, `BCFR-1785220709933`, `qabt-GF2lnv`, `qabt-a7fwDd`,
      `test-dry-run-1785220659960`, `test-dry-run-1785220699967` under
      `output/qa-browser-test/` in the MAIN checkout. **Not an ongoing leak**: all six are
      stamped 14:37–14:38 on 2026-07-28, ~18 minutes before `8f27ff06` added the
      `QA_SKILLS_MAIN_ROOT` sandboxing, and a full `npm test` afterwards added none. The
      migration correctly skips them as `already_migrated`. Deleting them is the operator's
      call — they are junk, but they are in the operator's data tree.

## qa-plan-orchestrator defect-recall program — approval-gated follow-ups (v0.15.48.0)

The canonical register is `skills/qa-plan-orchestrator/benchmarks/defect-recall/MILESTONES.md`
(Required Approvals A1/A2/B1/C1/C2 + Named Follow-Ups). Pointers:

- [ ] **Milestone-A exit:** frozen-digest replays and 12/12 semantic calibration are recorded; independent QA-architect adjudication of the sealed BCED-4819 holdout and authority signatures remain. `eval:execution-contract-shadow` is green; `eval:defect-recall` remains red until the holdout is independently adjudicated.
- [ ] **Enforce approval (browser-test maintainer):** live v3 Stage-6 dispatch, observable substitution, probe vocabulary, and P2/P3 budgeting are implemented and the offline shadow gate is 40/40; live shadow canary evidence and the maintainer signature remain.
- [ ] **Phase-7 promotion has no run-dir interlock** — two concurrent promotions on one runDir can interleave archive/write of `qa_plan_final.md` and the sidecar (pre-existing single-writer assumption; found by v0.15.48.0 adversarial review). Revisit only if concurrent promotion becomes a real pattern.
- [ ] **Milestone-C human loop:** gap-miner retros for BCIN-8337/8171, Stage-B XF curation (no auto-publication), boundary-registry promotion decisions.

## Canonical sharded run artifacts — deferred residuals (v0.15.47.0)

- [ ] **Canonical-run reads break on env-slot drift — no header-repair verb exists.** `validateCanonicalProgress` re-renders `header.md` from the LIVE `context/environment.json`; adding a user slot mid-run (it happened on tec-l-1183620 during the BCIN-8194 acceptance) makes every read/plan/review/approval/tick fail `PROGRESS_HEADER_MISMATCH`, loud and fail-closed, and the only remedy today is hand-editing a repository-owned file. Highest-priority follow-up: a `regenerate-header` repair verb, or snapshotting envInfo into the run at init. Found at Task 18 acceptance, confirmed by the final whole-branch review.
- [ ] **Concurrent CLI invocations on one runDir can silently lose progress writes.** The progress store is single-writer BY CONTRACT (the plan forbids a second lock): two simultaneous invocations can collide on the deterministic per-shard staging path (deterministic by design — crash-resume needs it) or interleave `mutateProgressUnit` full-shard read-modify-writes, last-writer-wins. Accepted plan constraint (Non-Goals: no second global lock); revisit only if double-invocation becomes a real operational pattern — a run-level process guard would be the shape, not a store lock. Found by pre-landing adversarial review.
- [ ] **A misspelled Stage 6 `--scenario` scope falls through to global pending work.** The resume fix intentionally falls through when a real requested unit is terminal or temporarily unrunnable, but an ID matching no execution unit takes the same path and can dispatch unrelated tests. Add an explicit unknown-ID validation before applying the global-resume rule. Found by the v0.15.47.2 adversarial review.
- [ ] **Fallback diagnostics can disagree with result-ground-truth progress.** Reconciliation deliberately projects `result.json` as requested, while Stage 6 can separately rewrite `task.json` to `degraded` when `meta.json.fallback_used` is true and fallback is disallowed. Decide whether task state should keep this operational diagnostic or move it to a separate field so task/progress verdict tallies cannot diverge. Found by the v0.15.47.2 pre-landing review.
- [ ] **A recovery missing `coverage_execution_manifest.json` can use the legacy task reducer after reconciling a v2 progress document.** That reducer has no `no-result` category, so it can overwrite the just-reconciled task projection even though the v2 marker remains in `test_progress.md`. Fail recovery loudly when the v2 marker and frozen manifest disagree, or route identity through the progress repository format. Found by the v0.15.47.2 adversarial review.
- [ ] **Hygiene batch (all found and adjudicated non-blocking during per-task/final reviews):** REVIEW_PROMPT_TOO_LARGE throw path untested; edit-policy count-level tick-swap case documented but unpinned; dependency-order corruption untested (single-dep fixture); dotfile (.DS_Store) in a canonical dir fails reads — consider tolerance or a named remedy; derived review summary omits awaiting-rewrite shards; stale-approval preserved filename keys on current-digest 12-hex (second same-digest rejection rename-overwrites the first; events keep both); duplicated V2-marker regex between progressStore and parseTestProgress (export the detector); `readExistingArtifacts` silently resets shape-invalid migration evidence, contradicting its comment; identity helpers (`computeRewriteRequestId`/`sortUnitIdsInShardOrder`) live in `progressPlanningStage` — relocate to `rewriteRequestEvents.mjs` to break the domain→pipeline import edge; `throwActive` drops the original stack; init staging leak on pre-publication failure; `loadPendingRewriteRequests` doesn't forward `requestedBy` (harmless via idempotency).

## Sharded object inventory — deferred residual (v0.15.41.0)

- [ ] **A non-directory hand-planted at `.inventory-rollback` breaks the normal write path with a codeless `ENOTDIR`.** `rebuild` was hardened against this (it classifies the path with `lstat` and refuses with `INVENTORY_REBUILD_BLOCKED`), but `promoteStaging` itself was not: with a valid store and a plain file at `environments/<env-id>/.inventory-rollback`, `readInventory` succeeds while `recordVerb` fails out of `inventoryRecovery.mjs`'s `rename(active, rollback)` with a bare filesystem error carrying no code from the stable set. It **fails safe** — the active store is untouched and the abandoned staging directory matches `STAGING_PATTERN` so the next locked access reaps it — and it is unreachable except by hand-planting the file, which is why it was deferred rather than fixed. Closing it means giving recovery the same `lstat` classification `rebuild` now has. Found by the final whole-branch review and reproduced.

## BCIN-8324 Tier A — deferred residuals (v0.15.36.0)

Tier A shipped items 1–10's confirmed fixes. These are known, evidenced, and deliberately
NOT in that PR. Tier B (per-lane users, lane lease) and Tier C (inventory, screenshots,
cost accounting) remain scoped in `plans/2026-07-17-bcin-8324-improvement-fixes.md`.

- [ ] **Per-batch exec manifests — cost attribution still only lands for the FINAL batch.** `runStage` writes every parallel dispatch to the fixed filename `spawn_manifest_exec_batch.json` and dispatches one batch per call, so each batch **overwrites** the previous one; at cost-report time only the last batch's prompts survive. An 88-scenario / 5-lane run attributes ~5 scenarios and zeroes the rest. This is why BCIN-8324's batch manifest holds exactly one request (`scenario-69`) and scenarios 01–66's prompts are unrecoverable. **Not a regression** — the old per-id lookup attributed *nothing* under parallel, so v0.15.36.0's fix is a strict improvement — but the item-3 goal isn't fully met. This is plan item **B3** ("write each dispatch's manifest to `attempts/<gen>/spawn_manifest.json`"); `usageEstimator`'s prefix scan already supports it, so naming them `spawn_manifest_exec_batch_<n>.json` would also work. Found by pre-landing review.
- [ ] **`findingPromotion`'s run-id scan still blocks 54 findings (~99/232 promotable, not ~190).** `gateDurable`'s `containsRunId` scans `evidence`, and evidence legitimately citing the fixture folder named after the run (`BCIN-8324`) trips it — 23 of the 58 now-type-eligible traps included. Dropping `evidence` from the scan was offered during planning and **explicitly not selected**, so v0.15.36.0 fixes the type gate only. This recurs on **every** future run whose evidence names its own fixture folder. Worth a decision: `lib/strategy-test/findingPromotion.mjs:26-34,44`.
- [ ] **`assertRequiredEnv` can still pass vacuously.** It asserts only what a manifest *declares*, so renaming `requires_env`, the `openclaw` wrapper, or `requests` yields an empty requirement list and the gate passes against an empty env — silently reopening the gap it exists to close. Non-array inputs are now rejected and all three dispatch sites assert, but consider asserting `collectRequiredEnv(manifest).length > 0` for browser manifests and sharing the key as a constant. Found by adversarial review.
- [ ] **`foldSection`'s first-glyph-wins drops a hand-appended status update.** Appending `**Status:** ❌ Fail` under an existing `⏳ Pending` is discarded by design (it is how executor log noise is stopped from outvoting the author). The automated path is safe — `progressMdWriter`'s `updateScenarioStatus` replaces the line **in place**, so a reconciled status *is* the first one — but a hand-edited retest verdict is silently ignored and the scenario re-dispatched. Accepted trade-off; revisit if hand-editing becomes a real workflow.
- [ ] **An unreadable Status fails the whole document on the dispatch path.** By design (fail fast beats re-running settled work), and all 16 real `test_progress.md` docs parse clean, but the blast radius is the entire file rather than one scenario. Read-only consumers already degrade. Revisit if a real run ever trips it.
- [ ] **`'unknown'` folds into the `pending` bucket in `summarize()`.** Cosmetic: a degraded read reports one extra `pending` in the status summary. It does **not** reach dispatch (`isPendingOrError` allows only `pending`/`error`), verified by adversarial review.


## Followups

- [ ] **qa-summary phase1 `--post` is not idempotent on retry (found during pre-landing review of the BCIN-8337 phase1 data-loss fix, v0.15.60.0).** `runPhase1Post` rejects `task.phase1_step === 'feature_context_done'` with `BLOCKED: Expected phase1_step 'feature_context_spawned'…` and exit 2 (`phase1.mjs:165-168`), and `orchestrate.sh` hard-aborts the whole run on any `BLOCKED:` line. So retrying `phase1.sh --post` after it already succeeded once — a network retry, or an agent re-reading SKILL.md and re-running the step — kills the run with a message implying corruption rather than "already done." Same class of bug as the main-mode re-entry fix that just landed; the fix is symmetric (`--post` should also short-circuit to `PHASE1_ALREADY_DONE` / exit 0 when already done). Not fixed in v0.15.60.0 to keep that PR scoped to the reported data-loss path. `skills/qa-summary/scripts/lib/planner-artifacts/phase1.mjs`.
- [ ] **qa-summary phase1 main mode still fully re-derives (Jira re-fetch, planner re-resolve, duplicate spawn manifest) on re-entry while `phase1_step === 'feature_context_spawned'`, i.e. before `--post` has run (found during the same review, v0.15.60.0).** The v0.15.60.0 fix guards against re-entry AFTER `feature_context_done` (the destructive case) and, as defense in depth, now preserves already-persisted non-empty seed content on ANY re-entry — so this no longer causes data loss. What's still open: it does redundant work (Jira CLI call, planner artifact re-resolution) and emits a second `phase1_feature_context_manifest.json` spawn manifest, which could confuse a subagent dispatch already in flight. This is the direct symptom of the separately-tracked bug where `task.current_phase` never advances past `'phase1'` even after phase 1 fully completes (so `resolveResumePhase.mjs` keeps resuming into phase1 main mode on every `orchestrate.sh` re-invocation) — closing that bug at the resume-phase level would likely eliminate the trigger for this re-entry entirely; a local guard here would need to also decide what "already spawned, not yet posted" should safely no-op to. Deferred as out of scope for the v0.15.60.0 data-loss fix. `skills/qa-summary/scripts/lib/planner-artifacts/phase1.mjs`, `skills/qa-summary/scripts/lib/run-lifecycle/resolveResumePhase.mjs`.
- [ ] **strategy-test — two unpromoted ACL findings are sitting in gitignored scratch and will be lost on worktree cleanup (found 2026-07-21 during the BCIN-8171 re-test).** `skills/strategy-test/drafts/inbox.md` holds two captures from the original 2026-07-17 BCIN-8171 run, both marked `proposed_destination: domain-skills/library/object-acl-rights.md` — a file that was never written. They are genuinely useful and non-obvious: (1) the canonical `DssAccessRight` bit enum with the fact that bit 2 (`U/E`) is a **derived** flag — the server sets it only when both Use(64) and Execute(128) are present and strips it otherwise, so granting "Browse + Use/Execute" means PUTting `rights=193` and reading back `195`; and (2) that reading a partial-rights user's *effective* acg needs a Browse-only endpoint (`GET /api/folders/{parentId}` or `GET /api/searches/results?...&pattern=4`) because `GET /api/objects/{id}` requires the Read right and 403s — with `api/searchObjects` 405ing and `api/objects/search` 400ing on this build. The path is gitignored (`.gitignore:88`), so nothing preserves this. Promote both into `skills/strategy-test/domain-skills/library/object-acl-rights.md`, then clear the scratch file. Note the same non-empty scratch file is also the trigger for the known pre-existing `seedIngestion` / `runShDryRun` test-isolation flake, so promoting it turns 12 red tests green as a side effect.
- [ ] **BCIN-8171 — open product question on the object-browser out-of-box default (needs a dev/PO decision, not more testing).** The default "Strategy" application ships with no `reportSettings` key at all (absent, not `null` — assert presence, not equality), so the object browser falls back to a hardcoded set with Owner **hidden** / Description **visible**, while the design contract states Owner visible / Description hidden. The mechanism itself is verified working (setting `objectInfoVisibility` on the app the editor is actually scoped to honors all six columns exactly). Decide whether the default app should ship with `objectInfoVisibility` populated to the contract values, or whether the hardcoded fallback should match the contract. Evidence: `output/qa-browser-test/BCIN-8171/retest-20260721/RETEST_REPORT.md` (gitignored — copy out before cleanup); background in `knowledge/operational/admin-modeling-application-url.md`.
- [ ] **qa-plan-orchestrator**
  - [ ] **`object-type` per-axis dimension-id split (RD-1 G6 lever, not yet applied).** `object-type` is not split into `-rows`/`-columns` the way `metric-data-type` already is (item 001 precedent), so column-axis object-type scenarios (metric OP, derived metric, multi-form) never get drafted — the 2026-07-13/14 recall judge confirmed the plan's object-type coverage is row-axis only. Applying the same per-axis split used for `metric-data-type` would recover an estimated ~4-6 golden leaves (~4-6 recall points) on a future acceptance re-run. Identified but NOT applied in item 005 (would have required burning the one allowed Q1 adjustment round on a fix too small to close the 21-point gap to 0.70; operator confirmed ship-honest instead). `docs/2026-07-13-parity-recall-fix/ACCEPTANCE-RUN-2026-07-13.md`. **2026-07-14 update:** the deterministic judge-trust + firewall machinery (three-trial all-pass calibration, live-judge execution-identity binding, bundle v3, per-leaf diagnostic, golden-information firewall, review-only 96-row scope audit) landed via **PR #334** (branch `autodev/parity-recall-residual-followup`, ADR 0023). This `object-type` per-axis split is plan Task 9 and is now **BLOCKED** by active concurrent ownership of `knowledge/domain/capability-matrix-advanced-sort.md` (owner removed the machine-liftable `## Capability matrix` stanza block). The **live acceptance (Tasks 8/10/11) is deferred** to an operator-run judge-dispatch cycle; **trusted recall <0.70 remains OPEN/uncertified**. See `docs/2026-07-14-parity-recall-residual-autodev/CLOSE-OUT.md`. **2026-07-15 update:** the removed stanza block was a **regression** the consolidation merge (PR #335) shipped to `main` — it dropped the whole `## Capability matrix`/`## Unconfirmed` block AND deleted the per-feature article, hard-crashing phase 2.5 for BCIN-8337 (`SPINE_PARITY_EVIDENCE_MISSING`) and reddening 10 tests. **Repaired via PR #336** (block byte-recovered from `32498601`; `metric-data-type` per-axis expansion verified; suite 6805/0). The **live acceptance then ran 2026-07-15** (`docs/2026-07-14-parity-recall-residual-follow-up/ACCEPTANCE-RUN-2026-07-15.md`): six real opus calibration dispatches → **judge UNTRUSTED** (trials 0.792/0.75/0.833, min 0.75 < 0.90; `contract_valid: true`, non-mechanical/model-semantic branch → judge certification blocked); deterministic recall **2/96 = 0.021** on the old-format plan (zero `Iterates:` lines). **Residual STILL OPEN.** Two open paths: (1) regenerate an exhaustive-draft plan for deterministic ≥0.70 (full orchestrator run — not yet done); (2) recalibrate the judge under a new ADR for the trusted-combined gate. **2026-07-15 regen update (path 1 DONE):** ran the full exhaustive-draft pipeline fresh on branch `feat/bcin8337-fresh-recall-regen` (Phases 2.5→7 live; capability-matrix block restored so 2.5 routes T0 parity-port). Plan now emits **48 `Iterates:` lines covering all 54 spine values** (78 scen), promoted to `qa_plan_final.md`. Deterministic recall **20/96 = 0.208** — a **10× lift over the committed 2/96 = 0.021**, all `declaration-expansion` credit. **Still below the 0.70 gate; residual OPEN.** Root cause (see `docs/2026-07-14-parity-recall-residual-follow-up/ACCEPTANCE-RUN-2026-07-15-regen.md`): `declarationCredits` needs the plan `Iterates:` `(base,value)` to normalize-equal the golden leaf's `(penultimate-segment, last-segment)`. Only `metric data type` aligns (20 leaves) because the golden exposes it as a flat penultimate segment; the 76 residual leaves nest their dimension (`grid structure > … > metric on top [S]`, `objects type > attribute > multi-form`, `using different subtotal > avg`, `Platform > library > authoring`), so a faithful source-driven spine (flat dims: `grid-metric-position`, `object-type`, `hierarchical-variant`, `platform-leg`) produces no textual match. Closing it would require renaming spine dims/values to the oracle's exact nested strings = **overfitting to the answer key** — declined; the HANDOFF step-4 "regen + re-score once" lever was intentionally not pulled. Confirms the `object-type` per-axis split lever above is too small (object-type residual is nested under `attribute` dimSeg, not `object-type`, so even the split wouldn't credit). Genuine remediation is upstream: recalibrate the judge (path 2) OR evolve `declarationCredits` to credit nested-taxonomy leaves from flat declarations (a scorer change, not a plan change).

## spawn-timeout-budget gate — what it now sees, and what it still cannot

**2026-07-30 — the lexical floor is GONE.** `lib/spawnTimeoutBudget.mjs` was rebuilt on an
acorn AST (`lib/spawnBudget/*`). It had been GREEN for the entire time sixteen real budget
inversions lived in its own verify scope, one of which was caught timing out at 30877ms; the
mechanism was spawns reached through a HELPER, not the unbounded spawns the handoff of the day
blamed. Closed in that pass:

1. **Helper-reached spawns** — module-level AND `describe`-scoped, following helper-to-helper
   chains with a cycle guard. This was the dominant miss: `runStageRetry.test.mjs` reaches
   **seven** spawns through two describe-scoped helpers inside a literal-bound loop, and the
   gate now resolves exactly seven where it previously reported nothing at all.
2. **Hoisted options objects** — resolved whether declared at module level or inside the
   test body.
3. **`it.each([...])(name, fn)`** — the old list claimed this form worked. It did not: the
   block ended at the close of the TABLE, so the spec body was never scanned. Three specs in
   `markCheckCli.test.mjs` sat at 60000-against-30000 and only a 6x load run found them.
4. **Hooks** — `beforeEach`/`beforeAll`/`afterEach`/`afterAll` are checked against
   `hookTimeout`. They were outside the model entirely, not merely a documented limit.
5. **Loop trip counts** — `for` and `for-of` over a literal or resolvable bound. An
   uncountable loop around a spawn is REPORTED, never counted once.
6. **The rule itself** — `sum <= budget` accepted `sum == budget`, which leaves a test zero
   time for its own setup; two such tests failed at 30006ms. It is now
   `sum + SETUP_HEADROOM_MS <= budget`.
7. **Derived and commented constants** — `const X = 60000 // why` and
   `const B = PER_SPAWN * 2 + HEADROOM` both resolve.

**Still open, by name** (see the KNOWN LIMITS block in `lib/spawnTimeoutBudget.mjs`):
`IMPORTED-HELPER`, `TAGGED-TEMPLATE-EACH`, `UNBOUNDED-SPAWN`, `ARRAY-METHOD-ITERATION`,
`HELPER-RECURSION`, `CONSTANT-SCOPE`. `UNBOUNDED-SPAWN` is the load-bearing one: a spawn with
no `timeout` is not modelled at all.

8. **An IMPORTED numeric const** now resolves, so a measured bound lives in ONE module
   (`test-support/childTimeouts.mjs`) instead of being restated in every file that uses it.
   The gate still performs no I/O — the repo-walking caller supplies the values, and only
   names actually imported from that one module resolve. This was previously listed here as
   open. Note it does NOT retire `IMPORTED-HELPER`: an imported *helper* is still not followed.

**2026-07-30 — `lib/` and `test-support/` are now fully bounded** (prompt 3). All 52 unbounded
exec sites there carry a measured bound, so **0 remain in the verify scope**. Two bounds, because
one number provably does not fit both: `git` children measured 901ms idle / **1494ms** under six
concurrent full-suite runs (~2x, 382 samples) and are bounded at 4000; the single node startup
measured 720ms idle / **9634ms** loaded (**13.4x**) and is bounded at 30000. Method and per-file
numbers: `docs/handoffs/2026-07-30-unbounded-exec-bounds.md`.

**2026-07-30 — prompt 2 done for the four concentrated areas.** The site count was 247 in
`.test.mjs` under `skills/`+`bin/` (the "256" also counted ~38 sites in PRODUCTION `.mjs`,
which are deliberately excluded — a timeout on a real `jira`/`confluence`/`agent-browser`
call is a product behaviour change, and the gate never reads those files). **192 sites across
49 files** are now bounded in `defects-analysis`, `fix-script-failure`,
`qa-plan-orchestrator` and `bin/`; **120 budget inversions** became visible and were fixed by
raising the budget, never by lowering a measured bound.

**The nine `qa-plan-orchestrator` exemptions are RESOLVED and the list is empty.** Every one
needed 45000-125000ms, so none needed the 110000ms the old note feared would be arbitrary.

Four bounds, because one number provably fits none of them
(derivation in `test-support/childTimeouts.mjs`, 486 uncensored samples over idle/3x/6x):
`SMALL_BINARY_TIMEOUT_MS` 4000 (git 1355 max at 6x, 1.5x amplification — flat),
`NODE_TIMEOUT_MS` 20000, `BASH_TIMEOUT_MS` 60000 (10203 idle -> 84700 at 6x, **8.3x**),
`ORCHESTRATOR_TIMEOUT_MS` 115000. Two corrections came out of the measurement:

- the previous pass's **13.4x node amplification does not hold** — it had TWO samples, and its
  own handoff flagged it as a thin read. With 185 samples this class amplifies ~2.1x, like
  `git`. The worst absolute observation barely moved (9634 -> 9512); the margin it deserves did,
  so the node bound is now 20000 rather than 30000.
- **"bound at 3x the 6x worst case" must not be applied mechanically.** For `bash` that is
  255000ms. What ruled it out is a 6x A/B on the same 58 files: bounded **31 of 454** failing
  vs unbounded **52 of 454**. Tighter bounds are better under load, because the dominant 6x
  failure mode is tests blocking each other's workers.
- **`spawnSync` has NO effective ceiling, and an earlier note here saying otherwise was
  wrong.** vitest's `testTimeout` is a timer on the worker thread that `spawnSync` blocks, so
  it cannot fire until the child returns. On the unbounded tree single tests ran 489408ms and
  **1000768ms** against declared 120000ms budgets. Nearly every site in this pass is
  `spawnSync`, so a declared `timeout:` is the only thing capping these children at all.

**Still open — 55 sites across 14 small skills** (`qa-summary`, `strategy-knowledge`,
`confluence`, `daily-update`, `ready-defects`, `fix-tracker`, `ocu-sanity-test`,
`strategy-object-inventory`, `analyze-job-report`, `jenkins`, `library-language-users`,
`single-defects-analysis`, `qa-browser-test`, plus `qa-plan-gap-miner`'s remainder). Same child
classes, so the bounds above apply unchanged; the codemod that applied the 192 was dry-run clean
across all 247 with zero refusals. What is NOT free is the per-skill verification and the
budget inversions each will surface.

**Two files were cost problems a bound cannot fix. DONE 2026-07-30** —
`defects-analysis/orchestrate.integration.test.mjs` and
`fix-script-failure/iteration-loop.test.mjs` were restructured rather than renumbered, with
mutation evidence for every consolidated behaviour. Measured on a process count rather than
wall clock, because this host's load swung 3-10x between arms and made wall clock useless
(the same unchanged file measured 110.3s and 201.7s in two runs an hour apart):

| file | child processes | direct bash children | worst declared budget |
| --- | --- | --- | --- |
| `orchestrate.integration.test.mjs` | 528 -> **449** | 4 -> 4 | 125000 (unchanged) |
| `iteration-loop.test.mjs` | 311 -> **229** | 22 -> **14** | 725000 -> **485000** |

What moved, and what did NOT:
- The defects file spawned **six full feature pipelines** across four specs, because the
  release route runs a nested `orchestrate.sh` per feature. One `beforeAll` fixture run now
  serves both the reporter-local spec and one of the release spec's two features, via
  phase3.sh's existing reuse branch. **Five is the floor** given what the specs assert:
  TREL-9001 must be run fresh BY the release parent or `feature_metadata.release_version`
  proves nothing, and the scoped spec's child must be fresh or `pr_impact_summary.pr_count`
  reads the fixture's file instead of its own.
- The iteration-loop file re-ran two PRE-spawn phase halves on every cycle whose only
  assertion (`SPAWN_MANIFEST:` was printed) is verbatim what phase2.test.mjs and
  phase4.test.mjs already make. One call is retained, at iteration>0, for the one class those
  hand-fixtured specs cannot reach: phase2 --pre reading a retry_error.json a real phase4
  --post wrote. Proven both ways — breaking that read fails the test, and fails to fail once
  the retained call is removed.
- **No bound was touched.** `BASH_TIMEOUT_MS` and `ORCHESTRATOR_TIMEOUT_MS` are unchanged; the
  budgets moved only because the child COUNT moved.

Still true, and still unfixed by this: the defects file is ~449 processes for four specs
because each phase script shells out to `jq` dozens of times (303 of the 449 are `jq`). A
pipeline that did its JSON work in one node pass per phase would be the next order-of-magnitude
win, and it is a production refactor, not a test change.

**The third file of that family. DONE 2026-07-30** — `createStrategyTestRepoFixture` in
`skills/qa-browser-test/scripts/test/testHelpers.mjs` rebuilt a whole git repo per CALL: `git
init`, three `git config`, `cp -R` of `bin` and `lib`, `git add .`, `git commit`. Two callers
added a `cp -R` of a `scripts` tree plus another add/commit from a `beforeEach`, so the real
figure was up to twelve children per TEST. It now builds ONE template per recipe per worker and
hands each caller an APFS clone of it. Counted with PATH shims over git/cp — four callers, four
files, 11 tests:

| file | git/cp children | tests |
| --- | --- | --- |
| `runStageInitStrategyTest.test.mjs` | 55 -> **14** | 5 |
| `runStageKnowledgeSave.test.mjs` | 38 -> **15** | 3 |
| `initEnvsSchema.test.mjs` | 16 -> **10** | 2 |
| `runStageRetrySkipped.test.mjs` | 8 -> **9** | 1 |
| total | 117 -> **48** | 11 |

`runStageRetrySkipped` gets one child WORSE and that is the honest shape of the design: a
one-test file pays for a template it clones once. It is left that way rather than special-cased.

- **Isolation is the whole claim, so it is a test rather than an assertion.**
  `testHelpers.test.mjs` mutates one fixture and inspects another — including one created AFTER
  the mutation — across the working tree, a recipe-supplied subtree, and git index/HEAD/config.
  Two negative controls: handing out the shared template fails 7 of 7; a hard-link copy (`cp
  -Rl`), which looks like a copy and is not isolated, fails 3 of 7. The hard-link arm is the
  instructive one — the git assertions PASS under it, because git writes index and config by
  rename and so breaks the link, which is why content-level assertions had to be there too.
- **`cp -c` really clones here, and macOS falls back SILENTLY when it cannot.** Confirmed by
  free-space delta: a 512MB `cp -c` moved free space 30MB (noise), a plain `cp` moved it 540MB;
  same result tmpdir->tmpdir and repo->tmpdir. On a filesystem without cloning this stays
  correct and merely stops being fast — the isolation argument needs a separate tree, not a
  cheap one.
- **The helper's execs are now BOUNDED** at `SMALL_BINARY_TIMEOUT_MS`, measured over 60 samples
  at load 8.6: worst child `git add .` at 1402ms, clone 893ms. This does not retire
  `IMPORTED-HELPER` — neither gate follows an imported helper — but it changes what that limit
  hides from eight unbounded children to one bounded one.
- **No budget moved.** `FIXTURE_HOOK_BUDGET_MS` stays 80000 because the FIRST hook of a file
  still builds the template; only the later hooks got cheaper.
- **Found and deliberately NOT acted on:** three pieces of that per-test setup are dead.
  Removing the `qa-browser-test/scripts` tree, the topic-map `SKILL.md`, or the
  `strategy-knowledge/scripts` tree from `runStageInitStrategyTest`'s recipe leaves all 5 tests
  GREEN, and dropping `strategy-knowledge/scripts` from `runStageKnowledgeSave`'s leaves its 3
  green. (Its `qa-browser-test/scripts` tree IS load-bearing — dropping that fails all 3, since
  the test executes the fixture's copy of `runStage.mjs`.) They are kept because "no current
  assertion needs it" is not the same as "the fixture should not look like a repo", and because
  after this change each costs one `cp` per FILE. Deleting them is a separate decision about
  what these suites should cover, worth roughly 2 more children per file.
- **Wall clock is not claimed.** Interleaved A,B,A,B on `runStageInitStrategyTest` with load
  reported at every boundary: before 43990ms / 48113ms, after 44380ms / **21633ms**. A 2x
  spread WITHIN one arm, with concurrent vitest processes swinging 15->29, so the noise floor
  is the same order as the effect. The child count is the defensible number.

**Effort:** S (the 55 remaining sites)
**Priority:** P2
**Depends on:** none

## `daily-update` bash env resolution has no main-worktree-root fallback

`skills/daily-update/scripts/lib/common.sh` resolves config eagerly at source time; with neither
`<worktree>/.env` nor `~/.qa-skills/.env` present it yields empty and `set -e` aborts the script.
Every non-`--help` invocation therefore fails in a linked git worktree with **no output at all**.
This is the bash-side twin of the canary `.env` gap fixed for Node in #366 — `lib/env.mjs:65-67`
resolves relative paths against the main-worktree root, and the bash helpers do not.
`--help` was fixed incidentally by #374's usage hoist; the underlying resolution is untouched.

**2026-07-20 — explicitly DEFERRED to a later plan.** Confirmed still open after the high-priority
pass: no bash-side main-worktree-root fallback was added, so every non-`--help` invocation in a linked
worktree without a local `.env` still aborts silently.

**Effort:** S
**Priority:** P2 — deferred, not scheduled
**Depends on:** none

## Root `vitest.config.js` `setupFiles` are CWD-relative

`setupFiles: ['./test-setup/…']` resolves against the process CWD, so running vitest from any skill
directory fails at config load before a single test runs. Only the skills with their own
`vitest.config.js` can be run from their own directory; for every other skill the "obvious" local
invocation is broken. Surfaced while verifying
[#365](https://github.com/xuyin_mstr/qa-skills/issues/365).

**Effort:** S
**Priority:** P3
**Depends on:** none

## qa-plan-gap-miner subprocess tests — signal-kill flake under full-suite load

Tracked as [#374](https://github.com/xuyin_mstr/qa-skills/issues/374).

`skills/qa-plan-gap-miner/scripts/test/run.help.test.mjs` and `run.missingFindings.test.mjs` fail
nondeterministically in a full root `npm test` — `spawnSync` returns `status: null` (signal-killed
child) or the test times out at 30s — while both pass in isolation and the whole gap-miner directory
passes alone (24 files, 135 tests). They spawn `bash run.sh`, which sources nvm on every invocation.
Pre-existing: the same signature is present at `c646522c`, before the drift remediation.

Also worth separating out: `[vitest-worker]: Timeout calling "onTaskUpdate"` unhandled errors make
`npm test` exit non-zero even at 0 test failures.

Blocks marking `docs/2026-07-19-qa-plan-orchestrator-drift-remediation/plan.md` as `Completed`, which
in turn keeps the module-decomposition plan (Plan 2) locked. Full run-by-run evidence is in that
plan directory's `verification.md`.

**2026-07-20 update — largely fixed in v0.15.39.5; a narrower residual remains.**
Three defects were found, only one of which this entry originally described:
(a) `npm test` was an `&&` chain, so one worker error silently skipped 3 of 4 gates — fixed, all
gates now run and aggregate; (b) six tests allowed their spawns longer budgets than the tests
themselves, a load-independent arithmetic bug — fixed and guarded by
`lib/tests/spawn-timeout-budget.test.mjs`; (c) `--help` sourced nvm to print a heredoc — hoisted,
~19x faster, guarded by `tests/bash/run-sh-help-no-nvm.bats`. Signal-killed spawns are now retried
once via `test-support/spawnResilient.mjs` and, on failure, explain which of the two `status: null`
causes occurred. Both originally-reported gap-miner tests now pass in a full run.

**2026-07-20 — RESIDUAL RESOLVED.** Took the first of the options this entry listed: pinned/upgraded
vitest to exact `4.1.10` across the root, `skills/qa-plan-orchestrator`, and
`skills/qa-plan-gap-miner` (manifests, lockfiles, and installed runtimes all verified at 4.1.10).
Alongside the pin: legacy `poolOptions.threads.maxThreads` was migrated to top-level `maxWorkers: 6`
in all three vitest configs — `skills/qa-plan-gap-miner`'s config had been the one uncapped
subprocess-heavy participant and was capped in a follow-up review fix, with the parity guard widened
to cover all three configs; and the strategy-knowledge subprocess fixture (see the item below) was
made hermetic via a dedicated `TEST_HOME`, with its per-spawn timeout cut 30s→10s so the two-call
idempotency test's child budget (20s) stays inside Vitest's 30s `testTimeout`. The vitest 3→4 major
upgrade required zero test-compat fixes across ~11,800 tests. Verified with a three-run soak
(`for run in 1 2 3; do ./test-all.sh > /tmp/qa-skills-issue-374-run-${run}.log 2>&1; done`, Node
v22.22.2, vitest 4.1.10 confirmed via the `RUN v4.1.10` banner on every gate): all three runs exited
0 — 805/805 test files passed, 8580/8580 tests passed, all four gates (JavaScript/vitest, Isolation
gate, Bash/bats, Bash/cleanup-strays) green on every run — and
`grep -nE 'onTaskUpdate|Channel closed|Unhandled Error|unhandled worker'` over the three retained logs
returned no matches. Three clean consecutive runs is strong evidence against the intermittent flake,
not a mathematical proof it can never recur. `dangerouslyIgnoreUnhandledErrors` was **not** used —
this entry's original rejection of it (it would also swallow genuine unhandled rejections) still
holds. **Plan 1 closure is unblocked.**

**Effort:** S
**Priority:** ~~P2~~ DONE (2026-07-20)
**Depends on:** none

## qa-plan-orchestrator drift remediation — Plan 1 completion

**DONE (2026-07-21).** Marked `Completed` in `d549a7d5` after a fresh full gate run on a quiet host:
root `npm test` green (all four gates), both skill-local invocations green, the targeted trio green,
four evals exit 0, and `eval:capability-article` holding its regression contract exactly
(`unsupported_confirmed` 18, `misplaced_unconfirmed` 18, baseline pin PASS with 0 regressions, six
expected-green gates PASS). Post-closure `git status --porcelain` was empty. Plan 2 (module
decomposition) is unlocked and batches 1-4 of 9 have since landed.

**Effort:** XS
**Priority:** ~~P2~~ DONE (2026-07-21)
**Depends on:** ~~#374~~ resolved (2026-07-20)

## qa-plan-orchestrator module decomposition — batches 5-9 outstanding

Batches 1-4 are closed (`node test-support/qpo-ratchet/cli.mjs --close-batch batch-N` exits 0 for
N=1..4). **36 -> 8 modules over 200 lines, 63 -> 25 functions over 50.** Remaining, by batch:

- **batch-5** (9 violations): `promptBuilders.mjs` (968), `phase4aShards.mjs` (501),
  `compressEngine.mjs` (202) and oversized phase-description functions.
- **batch-6** (5): `runPhase4_5.mjs` (338), `runPhase2_5.mjs` (451), `uxAccessProbe.mjs` (252).
  **Batch 6.0 must run first** — extract draft-path resolution out of `runPhase.mjs` into a leaf
  before decomposing `runPhase4_5.mjs`, which today statically imports `resolvePreviousDraftPath`
  from the central dispatcher.
- **batch-7** (4): `refine.mjs` (1,018).
- **batch-8** (15): `runPhase.mjs` (2,900).
- **batch-9** (0 assigned violations, but real work): remove compatibility facades once all imports
  are migrated, empty the grandfathering baseline, and update architecture docs with the final
  module map.

Full state, constraints and per-batch evidence:
`docs/2026-07-19-qa-plan-orchestrator-module-decomposition/progress.md`. Two constraints matter
before touching batches 6-8: a pre-existing `runPhase.mjs` <-> `refine.mjs` cycle (closed via
`featureKeywordBag.mjs`'s dynamic import) blocks two seams until 6.0/7/8 break it, and four modules
still import through the `featureTypeRouting.mjs` facade and must be repointed before it can be
dropped.

**Effort:** L
**Priority:** P2
**Depends on:** none

## qa-browser-test coverage-contract v2 — deferred wiring follow-ups (v0.15.33.7)

The v2 coverage contract (ADR 0024) landed with its authoritative data path (manifest → journal → `result.json` → `aggregateStatus`) fully live and tested, but three additive capabilities are built + unit-tested yet not wired into the live execution loop. None affects coverage correctness or can produce a false pass today (the authoritative JSON/journal is correct); they are the next integration increment.

- [ ] **Wire v2 `test_progress.md` checkbox reconciliation into the live execution loop.** `updateCheckBoxById` (`progressMdWriter.mjs`) and `reconcileChecksById` (`progressReconciler.mjs`) are built + tested but no production caller ticks v2 check/setup boxes — the v1-only `updateScenarioStepBoxesInFile` no-ops on v2's dash-bulleted `- [ ] \`check_id\`` lines. Effect: the human-readable markdown projection stays `[ ]` after a passing v2 run while the JSON source of truth is correct. `skills/qa-browser-test/scripts/lib/runStage.mjs::runExecution`.
- [ ] **Wire fingerprint-gated resume + carry-forward into the live loop.** `planCheckResume`, `firstIncompleteCheck`, `canCarryForwardCheck`, `carryForwardResults` are implemented + tested but have no live caller. Once wired, the stale-manifest resume guard (currently fail-loud) can become regenerate-a-new-revision + carry-forward compatible results per ADR 0024 decision 12. NOTE: `canCarryForwardCheck`'s identity intentionally excludes assertion text — verify no false-pass carry-forward before enabling.
- [ ] **Wire secondary parity-canary batching.** `batchSecondaryCanaries` (`scheduler.mjs`) and `planCheckExecutionOrder`/`planScratchCleanup` (`scratchLifecycle.mjs`) are built + tested but `buildScenarioBatchManifest` never passes `canaryWaves` — batching is dormant. Effect: less lane-optimization, never wrong coverage.
- [ ] **Emitting a Stage-6 spawn manifest burns a dispatch attempt even when nothing is dispatched — 3 idle `--resume`s strand a unit permanently, silently.** `generation` is not stored; it is derived as `attemptCount + 1` where `attemptCount` counts `scenario_start` events in `events.jsonl` (`runStage.mjs:1783-1785`, `:1936`), and **`run.sh --resume` writes a `scenario_start` for every unit in the batch at emit time** — before any executor runs. Eligibility requires `attemptCount < MAX_SPAWN_ATTEMPTS` (=3, `runStage.mjs:69`, `:1786`, `:1832`), so three emit-without-dispatch cycles make a unit permanently ineligible for the batch loop with **no warning anywhere**. Hit live on the BCIN-8337 run 2026-07-17: two exploratory `--resume` calls (no dispatch) silently took scenarios 14/17/18 to 2/3 before it was noticed; 11 units now sit at 2/3 with one attempt left each. A session that emits a manifest and then dies (context exhaustion, crash) burns an attempt per unit for free. **Fix options:** only write `scenario_start` when a dispatch actually occurs; or add an emit-only/dry-run mode; or warn at emit time when a unit's `attemptCount` is about to reach the cap, and when a burned attempt has no matching result. At minimum, surface the burn count in the emitted manifest so the operator can see it. **Effort:** S–M. **Priority:** ~~P1~~ DONE (2026-07-20). **Fixed in `5356ed11`** — took the first option: emitting a Stage-6 manifest no longer writes `scenario_start`. The attempt is charged only when the orchestrator calls the `mark-scenario-dispatched` sub-command after a real dispatch, so an exploratory or died-mid-session `--resume` costs nothing. A `mark-scenario-dispatched` carrying a malformed or missing `--attempt` now exits 2 loudly rather than recording `NaN`. Guarded by `runStageRetry.test.mjs`, `runStageMarkDispatched.test.mjs`, `runStageExecutionInterimEnd.test.mjs`, and `skillMdV2.test.mjs` (the SKILL.md contract). **Trade-off introduced:** Stage 6 emission is no longer self-bounding against a non-compliant orchestrator — see the new follow-up below.
- [ ] **No diagnostic when a dispatched check is never journaled (v0.15.34.4 review residual).** `checkResult.mjs:15-16,34` defaults an un-journaled check to `pending`, `atomicUnitCommit.mjs:104-112` folds it in without comment, and `statusAggregate.mjs:125` maps it to `partial` — while `commitUnit` still returns exit 0. So a check the executor genuinely evaluated as `fail` can surface as `partial` ("not fully covered") with nothing anywhere warning. The v0.15.34.4 fix closed the *emission* half of this (the taught `mark-check` command now carries `--evidence`, and an evidence-less terminal status is rejected at the usage boundary), but the *detection* half is still open: if a verdict never lands for any other reason, the run degrades quietly rather than loudly. **Fix:** emit a `console.warn` (or a run-dir failure marker) in `commitUnitLocked` naming every required check still `pending` at commit, so the signal survives a piped executor that never sees an exit code. **Effort:** S. **Priority:** ~~P1~~ DONE (2026-07-20). **Fixed in `9346a5f2`** — the incomplete-coverage path now names the specific pending required check IDs instead of degrading anonymously, so a check that was never journaled is identifiable from the output alone. Result semantics are deliberately unchanged (`partial` is still `partial`); this closes the *detection* half only, as the entry scoped it. Guarded by `atomicUnitCommitCheck.test.mjs` and `coverage-contract/checkResult.test.mjs`.

## parity capability-matrix lane — accepted review residuals (v0.15.33.0)

- [ ] **Drop the duplicate plan/ADR copy from the `feat/parity-capability-gaps-v5` branch (v0.15.34.2).**
  The reconciled plan doc + ADR 0025 + CONTEXT.md + ADR 0014 note landed on `main` via the
  v0.15.34.2 docs PR, and **`main` is the single source of truth** (operator decision, 2026-07-16).
  But the v5 branch carries its own **unpushed** local commit `d3f6d5c3` adding the *same four files*
  with the **pre-reconciliation, stale** 1602-line plan (26 references to the deleted Ed25519 /
  `withFileLock` / monolith machinery). The other three files are byte-identical to main's, so only
  the plan diverges. When `d3f6d5c3` is pushed it will add/add-conflict against main and can
  reintroduce the stale body. **Fix before pushing the v5 branch:** drop the doc changes from
  `d3f6d5c3` (rebase/`git rm --cached` the four paths) so the branch carries code only, then rebase
  on main. Not done here — rewriting another in-flight branch's unpushed history was out of scope
  for a docs PR. NOTE: `d3f6d5c3` is a *local, unpushed* commit; the branch also has unpushed
  `a3867816` (Items 3+4 code), so do not force-push blindly.
- [ ] **parity-map.json cross-process locking.** `persistFeatureTypeResolution` now re-reads fresh
  and writes via atomic temp-rename, but two orchestrator runs finishing phase 7 in the same
  instant can still lose one key (TOCTOU window shrunk, not closed). Proper fix: lockfile or
  per-feature map shards. (001-notes.md Follow-ups; adversarial review finding 1.)
  **2026-07-16:** decided — **shards**, lock-free (ADR 0025 §6, plan delta 6); a lock is explicitly
  NOT built. Implemented on `feat/parity-capability-gaps-v5` (PR #345); close this when that merges.
  Two races remain deliberately deferred there: same-shard concurrent writes, and the cross-shard
  shared-slug demote-vs-associate TOCTOU.
- [ ] **Sibling fetch: retry only failed pages.** A `used` manifest with non-empty `failed[]`
  skips on `--resume`; failed pages never retry without `FQPO_FORCE_SIBLING_FETCH=1` (which
  refetches everything). Add per-page retry of `failed[]` on resume.
- [ ] **Newest-12 month-folder cap assumes lexically-chronological folder titles** (holds for
  current `25_04`…`25.12` naming; breaks if the index adopts non-sortable names). Consider
  parsing folder names to (year, month) tuples.

## fix-tracker — release-line alias table follow-ups (v0.15.31.3)

### Guard against ambiguous reverse-alias lookups

**What:** `canonicalReleaseLine` (`skills/fix-tracker/scripts/lib/topology.mjs`) iterates `release_line_aliases` entries and returns the first canonical key whose per-repo map matches `(repo, branch)`. If a future config ever aliased the same `(repo, branch)` pair under two different canonical release lines, the result would be silently whichever key JS object iteration yields first — not an error — and `resolveTerminal` could then look up the wrong sibling release line's Jenkins jobs.

**Why:** Adversarial review (v0.15.31.3 ship) — not exploitable with today's single-entry alias table, but no guard/test exists to catch it once the table grows past one canonical line.

**Fix:** Add a load-time (or test-time) assertion that no `(repo, branch)` pair appears under more than one canonical key in `release_line_aliases`.

**2026-07-20 — explicitly DEFERRED to a later plan.** The high-priority pass touched `discovery.mjs` in this same skill (the `parseDockerTag` repository-identity fix above) but did **not** add the alias-uniqueness assertion; `canonicalReleaseLine` still returns whichever canonical key object iteration yields first. Still not exploitable with today's single-entry alias table.

**Effort:** S
**Priority:** P2 — deferred, not scheduled
**Depends on:** v0.15.31.3 shipped

### Remove dead `releaseLine` param threaded through sweep.mjs

**What:** `sweep.mjs`'s `processFix` passes `releaseLine: entry.release_line` into `resolveFn`, but `resolveFix` destructures only `{ rootPr, topology, deps }` — the param has been silently ignored since before this fix (release line is always derived internally from the root PR's base branch).

**Why:** Pre-landing review (v0.15.31.3 ship) — not a bug, but dead plumbing that could mislead a future reader into thinking `entry.release_line` drives resolution.

**Fix:** Drop the unused param from the call site, or wire it through as an explicit override if that's ever actually needed.

**Effort:** XS
**Priority:** P3
**Depends on:** none



### matrix-schema-consume follow-ups (accepted review nits, v0.15.13.0)

Deferred nits from the pre-push review (P2 — none block; see
`docs/2026-06-01-matrix-schema-consume/items/001-review.md`):

- [ ] **Sidecar read swallows non-ENOENT errors.** `runStage.mjs` seed-sidecar guard uses a bare
      `catch { sidecarOk = false }`; a permissions/EMFILE fault is misclassified as "missing". Bind
      the error and only treat ENOENT as missing. **Effort:** S · **Priority:** P3
- [ ] **Ambiguous dual-key seed warning.** A seed with BOTH `objects[]` (matrix) and
      `strategy_objects[]` (legacy) takes the matrix path and silently drops the legacy entries.
      The dep-classifier never emits both, but a one-line warning would surface a hand-edited
      mistake. **Effort:** S · **Priority:** P3
- [ ] **Chapter-gate zero-scenario-chapter edge.** `isScenarioUnblocked` keys on `s.chapter < N`;
      if a chapter legitimately has zero scenarios, a later chapter could unblock prematurely.
      Fixture-safe today (no empty chapters). Gate on max-passed-chapter contiguity if empty
      chapters become possible. **Effort:** S · **Priority:** P3

## qa-browser-test seed mode — adversarial review follow-ups (v0.15.6.0)

### Validate seed metadata before embedding in LLM prompts

**What:** `depClassifierBuilder.mjs` embeds `seed_metadata` (user-provided, from `--objects-to-create` file) directly into auditor prompts without sanitization. Fields like `creation_invariants` and `best_effort_setup_notes` could contain prompt injection strings.

**Why:** Adversarial review #16 — seed metadata trust boundary violation. While the CLI is run by trusted engineers, embedding unvalidated user-provided text in LLM prompts is a prompt injection surface. Low immediate risk but violates trust boundary hygiene.

**Fix:** Add a `sanitizeSeedMetadata()` helper that validates types (strings only), truncates to reasonable lengths, and strips control characters before embedding in prompts.

**2026-07-20 — explicitly DEFERRED to a later plan.** Confirmed still open after the high-priority pass: `depClassifierBuilder.mjs` continues to embed `seed_metadata` into auditor prompts unsanitized. Unchanged risk assessment — the CLI is run by trusted engineers, so this stays a trust-boundary-hygiene item rather than a live exposure.

**Effort:** S
**Priority:** P2 — deferred, not scheduled
**Depends on:** v0.15.6.0 seed mode shipped

### Validate `object_type` against allowed whitelist in seedNormalizer

**What:** `seedNormalizer.mjs` stores whatever `object_type` caller provides without validation. Downstream code branches on this field (e.g. `if (e.object_type === 'dashboard')`). Invalid types silently pass through and cause unexpected behavior later.

**Why:** Adversarial review #4 — unvalidated enum field. A typo or unexpected value would produce confusing errors many stages later rather than a clear validation failure at seed load time.

**Fix:** Define `ALLOWED_OBJECT_TYPES = ['dashboard', 'document', 'personal_view', 'user']` and throw with a clear message if an unknown type is encountered.

**Effort:** S
**Priority:** P3
**Depends on:** v0.15.6.0 seed mode shipped

### Guard normalized seed file on resume (missing or corrupted)

**What:** On `--resume`, if `objects_to_create.seed.normalized.json` is missing or corrupted, Stage 2 fails with a confusing error instead of re-generating the normalized file.

**Why:** Adversarial review #19 — resume with missing normalized file. The `seed.json` check is guarded but the normalized companion file is not.

**Fix:** On resume, if `seed.json` exists but `seed.normalized.json` is missing or fails JSON parse, re-run normalization and re-write the normalized file before proceeding.

**Effort:** S
**Priority:** P3
**Depends on:** v0.15.6.0 seed mode shipped

---

## strategy-test

### Revisit per-stage token capture after v1 adoption

**What:** Re-evaluate whether `strategy-test` should add back per-stage token artifacts after the simplified timing-first v1 ships.

**Why:** The reviewed plan intentionally cut per-stage token bookkeeping from v1 in favor of one optional run-level token artifact. That is the right smaller product now, but stage-level cost attribution may still become valuable if operators consistently record usage data and ask for finer breakdowns.

**Context:** This was deferred during plan-eng-review on branch `copilot/enhance-strategy-test-cost-recording` after outside-voice feedback that the original MVP was overbuilt for a manual workflow. Revisit only after 3-5 real manual runs show whether operators want stage-level cost visibility badly enough to justify the extra artifact contract, parser rules, and tests.

**Effort:** M
**Priority:** P3
**Depends on:** Simplified v1 shipped and a few real manual runs collected

### Add concurrent-writer support for run directories

**What:** Add locking or merge-safe updates for run metadata if future automation invokes overlapping `start` or `end` commands against one run directory.

**Why:** The reviewed v1 design explicitly chooses a single-writer contract per run directory. That is the right boring assumption for a manual operator workflow, but it will break down if wrapper scripts or multiple agents start touching the same run concurrently.

**Context:** Outside voice flagged lost-update races around run metadata updates. The review chose to document single-writer behavior instead of adding concurrency machinery in v1. Revisit this only if a later wrapper, agent, or automation layer needs overlapping writes.

**Effort:** M
**Priority:** P3
**Depends on:** Evidence of multi-writer or automated usage

### Clean up root gitignore for skill scripts

**What:** Rework the root `.gitignore` pattern that silently ignores new `skills/*/scripts/**` files.

**Why:** This review chose the smallest safe move for the current branch, explicit `git add -f` instructions in the implementation plan. That protects this feature, but the underlying repo footgun remains for the next skill author.

**Context:** Prior learning `gitignore-scripts-dir` already bit this repo. Before changing the rule, audit which ignored skill paths are truly intentional so the cleanup does not accidentally expose generated or scratch files.

**Effort:** M
**Priority:** P2
**Depends on:** Repo-wide audit of ignored skill paths



---

### Advisory severity tiers (minor/significant)

**What:** Introduce `minor` and `significant` tiers for advisory findings. Gate `accept` only on `significant` advisories; `minor` advisories can ship with `acknowledged`.

**Why:** Not all advisory findings carry the same risk. A coverage gap in a rarely-used error state is minor; a coverage gap in a payment flow is significant. Current policy blocks both equally.

**Priority:** P3

---

### Producer-side analog gate candidates

**What:** Amend phase3 prompt to emit a structured `## Analog Gate Candidates` section (pipe-separated: Issue Key | Status | Required Gate | Reason). Phase3 post-validation parses this controlled section instead of the sibling `jira_related_issues_*.md` prose. Drops the `extractAnalogGateCandidates` parser and its dash-variance tolerance.

**Why:** Outside voice (plan-eng-review on claude/serene-lehmann 2026-04-16) flagged the consumer-side prose parser as a second fragile dependency on another agent's freeform Markdown. The producer-side fix is structurally cleaner but was deferred to avoid mid-review scope creep.

**Pros:** robust parsing contract, no dash-variance heuristics, agent output shape is what we asked for, fewer surface patterns that can drift.

**Cons:** requires phase3 prompt change, existing BCIN-7289 fixture's phase3 output would need regeneration.

**Priority:** P2 — revisit after PR1+PR2 soak against 2-3 additional tickets. If the prose parser misfires on any of those runs, upgrade to P1.

**Context:** Today `preparePhase3Artifacts` (runPhase.mjs:678) writes an EMPTY ledger before the phase3 agent runs, and nothing rebuilds it afterward. PR1 fixes this via a sibling-prose parser. The producer-side approach would have phase3's agent emit structured candidates as part of its own output, flowing into the ledger directly.

**Depends on / blocked by:** Wait for PR1+PR2 to land and soak. Schedule after the 2nd or 3rd real-ticket run.

**Priority:** P2

---

### Journey-type phrase vocabulary tightening (validateE2EMinimum)

**What:** Tighten the `validateE2EMinimum` journey-type regex vocabulary to match only journey-descriptor lines, not scenario text. Current regex `/happy path|success|complete|end-to-end/i` collides with scenario bullets that use those words unrelated to E2E classification.

**Why:** Outside voice flagged this as high-noise low-signal. PR1 ships the advisory warning, but the initial vocabulary is expected to produce frequent false-green signals.

**Priority:** P2 — tighten after PR1 soaks against real tickets and we see which journey-type misses/hits are actually happening. Tighten only when there's data to calibrate against.

**Context:** The advisory is scoped to the E2E section's content, but the regex still matches any occurrence in that section — and plans often use "success" or "complete" to describe individual scenarios unrelated to E2E journey type classification.

---

### Gap #4 strictness upgrade (validateQualityDelta blocking)

**What:** Upgrade `validateQualityDelta`'s rewrite-claim diff check from advisory to blocking after fixture-corpus soak validates the rewrite-claim heuristic against real tickets.

**Why:** PR2 ships this as advisory-only because XMindMark plans frequently paraphrase scenario titles rather than quoting verbatim. A blocking check would false-positive on legitimate paraphrased rewrites. Need ≥3 real tickets' worth of data to calibrate.

**Priority:** P3 — not urgent; only matters if agents start writing fabricated quality deltas.

**Context:** PR2's hard-fail case (`accept` + identical before/after) is still blocking. This TODO is about upgrading the SOFT rewrite-claim substantiation check.

---

### QPO fixture corpus expansion


### Prompt-rule stickiness instrumentation

**What:** Post-run analyzer that measures whether inlined prompt rules actually steer agent behavior. Proposed design: after each phase agent writes output, it includes a `## Rules Observed` block listing which inlined rules it quoted or paraphrased during drafting. A post-run analyzer compares against the required-rules-per-phase registry and emits a stickiness score per rule.

**Why:** The agent-prompt-gap PR (branch `claude/serene-lehmann`, design dated 2026-04-16) bets that inlining validator-enforced rules into agent prompts will close the 40% first-pass failure rate. The bet is unvalidated — we have no way to distinguish "rule absent from prompt" from "rule present but agent ignored it". Criterion #1 ("BCIN-7289 passes first spawn") is a binary proxy that doesn't tell us why on failure.

**Pros:** Closes the measurement gap. Accumulates data across future eval runs. Makes prompt additions testable as hypotheses, not just vibes.

**Cons:** Adds new output surface that agents must maintain. Some agent-gaming risk (agent can parrot rule names without following them) — pair with spot-check sampling. ~2 hours CC to build the analyzer; ~10 lines of prompt-inlining to require the `## Rules Observed` block per phase.

**Context:** Outside-voice finding on `claude/serene-lehmann` eng review (2026-04-16) identified this gap. The review accepted the risk explicitly — criterion #1 is the interim proxy. Build this after the ≥2 fixture corpus expansion (above) so stickiness can be measured across ticket diversity, not just one seeded case.

**Priority:** P3 — only valuable after fixture expansion lands.

**Depends on / blocked by:** QPO fixture corpus expansion (above). Measuring stickiness on N=1 tells us nothing.

---

## fix-script-failure / fix-batch

### Upstream label-drift detection skill

**What:** Build a skill that proactively detects WDIO spec label drift before it
causes CI failures — by crawling the live UI for all context menu labels, tooltip
text, and element text, then diffing against what the specs currently expect.

**Why:** Identified by CEO + Eng review (autoplan, 2026-04-01) as 10x leverage
item. Every `fix-script-failure` run is a reactive fix; this skill would catch
renames the moment they ship to the environment, before a spec run fails. Estimated
impact: eliminate ~80% of `fix-script-failure` invocations.

**Priority:** P2

---

## analyze-job-report / update-spectre-baselines

### Dry-run flag for baseline updates

**What:** Add `--dry-run` flag to `update-spectre-baselines.mjs` that logs which baselines would be updated without actually POSTing to Spectre.

**Why:** First production sprint safety net — lets QA verify the tool's selections before committing to irreversible baseline changes.

**Effort:** S
**Priority:** P3

### Re-trigger CI after baseline update

**What:** After `baselines-updated.json` is written with successful updates, automatically re-trigger the Jenkins job so the updated baselines are validated.

**Why:** Without re-triggering, the job stays red even after the baseline is fixed. The dev has to manually re-run.

**Effort:** M
**Priority:** P3

### Confidence threshold gate for auto-update

**What:** Only auto-update baselines when the agent's `confidence` is `"high"`. Skip or flag `"medium"` and `"low"` confidence verdicts for human review.

**Why:** Prevents low-confidence false positives from silently overwriting correct baselines.

**Effort:** S
**Priority:** P3

### Integration test for update-spectre-baselines with mock Spectre endpoint

**What:** E2E test that spins up a mock HTTP server, writes a `final-failures.json`, runs the CLI, and verifies the POST was made and `baselines-updated.json` was written correctly.

**Why:** The unit tests mock fetch. An integration test would catch real HTTP behavior differences.

**Effort:** M
**Priority:** P4

## spawn-stub / single-defects-analysis

### CI guardrail: fail on SPAWN_BRIDGE=stub in non-test contexts

**What:** Add a lint/CI check that fails if `SPAWN_BRIDGE=stub` appears in orchestrate.sh, SKILL.md, or other production-path files (excluding lib/spawn-bridge.mjs which retains it intentionally).

**Why:** After the stub cleanup PR, future developers could re-introduce stub accidentally. The CLAUDE.md rule documents intent but doesn't enforce it. A grep-based pre-commit hook or CI step would catch regressions.

**Effort:** S
**Priority:** P2
**Depends on:** ~~Stub cleanup PR merged~~ unblocked (api/copilot bridges removed in v0.3.4)

### Integration tests for claude/codex subprocess bridges

**What:** Add integration tests that run `SPAWN_BRIDGE=claude` and `SPAWN_BRIDGE=codex` against a real task.

**Why:** The subprocess paths (`spawnSync('claude', ...)` and `spawnSync('codex', ...)`) are documented as "not unit-testable" but have no test coverage at all. A regression here would only be caught in production.

**Context:** The current test suite mocks `spawnSync` for `detectBridge()` but the `runTask` function's claude/codex branches are untested. An integration test could run in CI only when the relevant CLI is available (skip otherwise via `skipIf(!process.env.CI_HAS_CLAUDE)`).

**Effort:** M
**Priority:** P2
**Depends on:** None

## orchestrator loop (multi-skill)

### Bash integration tests for orchestrator paths

**What:** Add bash integration tests covering: `phase3_generate_rcas.sh --post`, `rca-orchestrator/run.sh` SPAWN_MANIFEST detection, `qa-summary/orchestrate.sh` SPAWN_BRIDGE branch.

**Why:** The orchestrator paths in bash scripts (phase3 --post handler, SPAWN_MANIFEST detection) have no test coverage. A regression would only surface when Claude tries to use orchestrator mode. Unit testing bash requires infrastructure not currently in the project.

**Effort:** M
**Priority:** P2
**Depends on:** bash testing infrastructure (vitest equivalent for shell)

### Automate .github/skills/ sync

**What:** Add a Makefile target or script that diffs `skills/` vs `.github/skills/` and copies diverged files.

**Why:** Currently the two directories are manually kept in sync. Drift will accumulate over time.

**Effort:** S
**Priority:** P3
**Depends on:** None

## jenkins skill

### Integration test for analyze.mjs manifest spawn flow

**What:** Add an integration test that exercises `analyze.mjs` → `buildImagePairRequest` → `runFromManifest` with `TEST_SPAWN_OUTPUT_MODE=materialize` to verify the full image analysis pipeline end-to-end without real LLM calls.

**Why:** The manifest-based spawn refactor (v0.3.4) removed `callBridgeVision`. A wiring regression in the analyze → image pair → runFromManifest flow would only surface in production. A `materialize`-mode test would be fast and deterministic.

**Effort:** M
**Priority:** P2
**Depends on:** None

## setup wizard / credentials

### Validate LLM API key in doctor

**What:** Add LLM validation to `qa-skills doctor` — make a lightweight test call to the configured `LLM_BASE_URL` with the `LLM_API_KEY` and report pass/fail.

**Why:** `qa-skills setup` runs doctor at the end, but doctor doesn't validate LLM or Jenkins tokens. Users get a false "all clear" when their LLM key is wrong.

**Effort:** S
**Priority:** P3
**Depends on:** None

### Org-specific .env.example defaults

**What:** Pre-fill `.env.example` with org-specific values (e.g. real Jira base URL, real Jenkins CI label) so `qa-skills setup` shows fewer prompts for new team members.

**Why:** The wizard skips vars that already have real-looking values. If `.env.example` ships with real org defaults, the first-run wizard becomes even lighter.

**Effort:** S
**Priority:** P3
**Depends on:** None

### Automated SIGINT cleanup test

**What:** Add a test using `expect` or `pexpect` that sends SIGINT during `read -rs` and verifies terminal echo is restored.

**Why:** The `stty echo` SIGINT trap is untested. A regression would leave the user's terminal silently broken.

**Effort:** M
**Priority:** P3
**Depends on:** bash testing infrastructure with expect/pexpect support

## ci-batch-report

### Markdown table injection guard in consolidated report

**What:** Sanitize values that flow into Markdown table cells in `consolidate-reports.mjs` — strip `|` and newline characters from job names, group names, tcIds, and URLs before interpolation.

**Why:** A Jenkins job name or tcId containing `|` breaks the Markdown table. The report is human-read and potentially parsed by downstream scripts; a rogue row from an injected newline could cause silent mis-analysis.

**Effort:** S
**Priority:** P3
**Depends on:** None

### Cross-skill output contract for analyze-job-report artifacts

**What:** Add JSDoc types or a schema file in `lib/` for `analyze-job-report` artifacts (`metadata.json`, `final-failures.json`) so the expected shape is documented in one place and coupling drift between `ci-batch-report` and `analyze-job-report` is detectable at read time.

**Why:** `ci-batch-report` reads `metadata.json` (for `baseUrl`) and `final-failures.json` (for failures) written by `analyze-job-report`. Without a shared contract, either side can change the shape silently. Deferred from v0.4.3 bug fix — no immediate breakage, but the risk grows as both skills evolve.

**Effort:** S
**Priority:** P3
**Depends on:** None

### Concurrency-aware batch scheduling in phase 1

**What:** Replace the fixed-batch-of-5 approach in `resolveJobsBatched` with a proper semaphore that starts the next job as soon as one slot opens, rather than waiting for the entire batch of 5.

**Why:** Current batching is safe but inefficient for uneven Jenkins response times. A sliding-window semaphore would maximize throughput while still capping concurrency.

**Effort:** S
**Priority:** P4
**Depends on:** None

## qa-browser-test

> **Completed 2026-04-19 (branch `claude/thirsty-williamson-8669a8`):**
> - Cost tracker fix (PR 1): `costHookBridge.mjs` dynamic 13-stage map + `collectUsageReportsWithFallback` + `USAGE_REPORTING_INSTRUCTION` enforced across all subagent prompt builders and agent definition files.
> - Wiki dedup/fuse (PR 2): `mergeDetector.mjs` same-source + tag/title Jaccard detector; `fusePromptBuilder`, `fuseManifestBuilder`, `cmd-fuse.mjs`; `articleCompiler.mjs` fuse signal; `run.sh fuse` subcommand; `compilePromptBuilder.mjs` `source_history` field.
> - BCIN-2681 migration: fused two draft duplicates → single article `system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md`; duplicate archived.
>
> **Remaining follow-ups (pending):** See items below.

### Fix agentObjectCreatorUsageClause pre-existing test failures

**What:** `skills/qa-browser-test/scripts/test/agentObjectCreatorUsageClause.test.mjs` has 3 failing tests:
- `documents the orchestrator-supplied objects_to_create_path`
- `requires writing object_result_<name>.json as the final action`
- `includes started_at and completed_at in the sentinel-file schema`

These read clauses from `qa-object-creator.agent.md` that appear to have diverged from what the tests expect.

**Why:** Failing in every full-suite run. Noticed on branch `claude/great-cray-0bd626-plan3` (plan3 ship). Pre-existing — not introduced by plan1/plan2/plan3. Masking real regressions.

**Context:** `skills/qa-browser-test/scripts/test/agentObjectCreatorUsageClause.test.mjs`

**Priority:** P0
**Completed:** v0.14.0.0 (2026-05-05) — agent files updated in Phase 5 of per-unit rework (PR #qa-browser-test-per-unit)

---

### Fix strategy-knowledge run-sh bash timeout in full test suite

**What:** `skills/strategy-knowledge/scripts/test/run-sh.test.mjs > run.sh CLI > init command > is safe to re-run (skips existing files)` times out sporadically in the full vitest run, causing a `vitest-worker Timeout calling "onTaskUpdate"` error.

**Why:** Causes a noisy unhandled error in every full-suite run. Not reliably reproducible in isolation — appears to be a bash spawning issue under high concurrency. Noticed on `claude/great-cray-0bd626-plan3`. Pre-existing.

**Context:** `skills/strategy-knowledge/scripts/test/run-sh.test.mjs`. May need `testTimeout` increase or test isolation.

**Fix:** Made the subprocess fixture hermetic — the test now runs against a dedicated `TEST_HOME`
instead of sharing ambient state — and cut each spawned child's per-spawn timeout from 30s to 10s, so
the two-call idempotency test's child budget (20s) stays inside Vitest's 30s `testTimeout`. Landed in
`b1bffee4`. Verified via a clean three-run soak of the full suite (`./test-all.sh`, 3/3 exit 0,
805/805 files passed, 8580/8580 tests passed, no `onTaskUpdate`/`Channel closed`/`Unhandled Error`
strings across the three retained logs) — see the 2026-07-20 resolved-residual record under
"qa-plan-gap-miner subprocess tests — signal-kill flake under full-suite load" above.

**Priority:** ~~P0~~ DONE (2026-07-20)

---

### progressReconciler double-run idempotency

**What:** `reconcileProgress(runDir)` is not idempotent across multiple runs against fail/blocked scenarios. Symptom: running `--reconcile-progress` twice in a row leaves 10 `[~]` markers instead of 5. Root cause: on the second pass, `STEP_BOX_PATTERN` only matches `[ ]` lines; `stepIdx` resets to 0 but `markerGlyph` still applies at `stepIdx === stepsPass + 1` — so the next-still-`[ ]` step gets ticked with the status glyph again. The Status Summary block is still correct; only the step-level glyph counts overstate failures.

**Fix:** Either (a) skip scenarios that already have a `[!]`/`[~]` marker in their block, OR (b) count already-ticked boxes toward `stepIdx` so the marker logic lands on the right step on the second pass. Add a test that runs reconcile twice on the same fixture and asserts identical output.

**Why:** Surfaced during BCIN-2681 acceptance run (HANDOFF 2026-04-18 §"What Didn't Work"). User-facing symptom is cosmetic (glyph overstatement) — Status Summary counts remain correct — but the test_progress.md file becomes misleading on inspection.

**Context:** `skills/qa-browser-test/scripts/lib/progressReconciler.mjs`, `progressMdWriter.mjs::updateScenarioStepBoxes`.

**Priority:** ~~P2~~ DONE (2026-04-18)

---

### runExecution writes Status Summary per-iteration instead of once post-loop

**What:** In `runStage.mjs::runExecution` (around lines 741-755), the scenario-consumption loop calls `updateStatusSummaryInFile` on each iteration. On an N=30 resume this writes the summary 30 times instead of once.

**Fix:** Hoist the `updateStatusSummaryInFile` call out of the consumption loop; recompute counts after the loop terminates; write once.

**Why:** Flagged by Task 9 reviewer during plan execution. Correctness-neutral and performance-neutral at N≈30, but a trivial cleanup that avoids unnecessary I/O and removes redundant writes visible in debug logs.

**Context:** `skills/qa-browser-test/scripts/lib/runStage.mjs::runExecution`. HANDOFF 2026-04-18 Next Step #3.

**Priority:** P3

---

### Reconciler doesn't flip scenario `**Status:**` lines

**What:** `--reconcile-progress` updates per-step checkboxes AND the Status Summary block correctly, but the scenario header `**Status:**` line (e.g., `**Status:** ⏳ Pending`) stays at `Pending` for completed scenarios. Result: the Status Summary says "Completed: 23" but every individual scenario header still reads `⏳ Pending`.

**Fix:** Wire `updateScenarioStatusInFile` from `progressMdWriter.mjs` into `reconcileProgress`. The helper already exists; reconciler just never calls it. Add a test asserting that after reconcile, each scenario's `**Status:**` line matches its result status (`✅ Pass` / `❌ Fail` / `🚫 Blocked`).

**Why:** Surfaced during BCIN-2681 acceptance run. Confusing for anyone inspecting `test_progress.md` directly — Status Summary and per-scenario header tell different stories.

**Context:** `skills/qa-browser-test/scripts/lib/progressReconciler.mjs`, `progressMdWriter.mjs::updateScenarioStatusInFile`. HANDOFF 2026-04-18 Next Step #4.

**Priority:** ~~P2~~ DONE (2026-04-18)

---

### Fix scenario result file extension mismatch (.md vs .json)

**What:** `buildScenarioManifest` in `scenarioRunner.mjs` writes `scenario_result_${id}.md` (output_format: markdown), but `runExecution` in `runStage.mjs:535` reads `scenario_result_${id}.json`. The consumer never finds the file — scenarios stay pending and re-dispatch endlessly.

**Why:** Causes infinite re-execution loop in Stage 7. Result data is never consumed.

**Context:** Surfaced during adversarial review of v0.7.31.0. Not introduced by the playwright-cli migration — pre-existing. Fix: align either the manifest `output_file` to `.json` (and `output_format` to `json`) or update the consumer to match the `.md` path.

**Effort:** S
**Priority:** ~~P1~~ DONE (claude/clever-feynman)
**Depends on:** None

### Add execution stage retry cap

**What:** `runExecution` appends to `spawn_history` but never reads it back to enforce a `MAX_SPAWN_ATTEMPTS` cap. All other stages (dep classification, test plan, review) cap at 3. Without the cap, a scenario that never produces a result file will re-dispatch indefinitely.

**Why:** Silent infinite loop in Stage 7. Especially dangerous combined with the .md/.json mismatch above.

**Context:** Surfaced during adversarial review of v0.7.31.0. Pattern to follow: check `spawn_history.filter(e => e.stage === 'execution').length >= MAX_SPAWN_ATTEMPTS` at the top of `runExecution`.

**Effort:** S
**Priority:** ~~P1~~ DONE (claude/clever-feynman)
**Depends on:** Fix scenario result file extension mismatch

### Capture Copilot `<usage>` stdout in spawn-bridge orchestrator path

**Status:** Superseded (v0.12.0.0 — 2026-04-25)

**What:** Modify `lib/spawn-bridge.mjs` orchestrator runtime to try to capture `<usage>...</usage>` stdout from the Copilot subagent runtime and write `usage_<stage>.json` sidecars next to the subagent output file. The cost tracker would then pick these up via the existing `collectUsageReportsWithFallback` + `parseUsageSidecar` path.

**Why:** Parked as out-of-scope in the 2026-04-19 cost-tracking + wiki-dedup design spec. The design ports `qa-plan-orchestrator`'s cost-tracker pattern to `qa-browser-test` (broad stage map + `estimateTokensFromText` fallback + `USAGE_REPORTING_INSTRUCTION` on every subagent prompt). That covers output-side tokens via self-reporting or char/4 estimation. Input-side tokens and true precision still require the bridge to capture Copilot runtime usage. Revisit only if A+C is insufficient after a real end-to-end run.

**Note:** `costHookBridge.mjs`, `costTrackerHook.mjs`, and `collectUsageReportsWithFallback` were removed in v0.12.0.0 as part of the strategy-test delegation refactor. Cost/usage capture is now handled by `bin/strategy-test-run record-usage` and `finalize`. This TODO no longer applies.

**Priority:** P3
**Depends on:** A+C cost-tracker port landed and evaluated against a real run.

---

### Cross-skill wiki article fuse (qa-plan-orchestrator ↔ qa-browser-test)

**Status:** Superseded (v0.12.0.0 — 2026-04-25)

**What:** Extend the wiki merge detector + fuse flow to also consider articles sourced from a different skill when topic overlap is high. Today the 2026-04-19 design locks same-source fuse to `(skill, runKey)` and uses a tag+title heuristic only within the same skill namespace. Cross-skill means `qa-plan-orchestrator/BCIN-2681` and `qa-browser-test/BCIN-2681` could converge on one article if they cover the same operational topic.

**Why:** Scoped out of the 2026-04-19 design to keep the first rollout single-skill and reduce blast radius. Cross-skill fuse is speculative YAGNI until we see real cross-skill duplicates accumulate in `knowledge/operational/`.

**Note:** The wiki/fuse infrastructure (`wikiQueryBuilder.mjs`, `wikiPromptHelpers.mjs`, merge detector, fuse manifests) was removed in v0.12.0.0. Knowledge capture is now delegated entirely to the strategy-test skill via `bin/strategy-test-run`. This TODO no longer applies to qa-browser-test.

**Priority:** P3
**Depends on:** Single-skill fuse (2026-04-19 design) shipped and stable.

---

### Retroactive/scheduled wiki fuse reconciliation

**Status:** Superseded (v0.12.0.0 — 2026-04-25)

**What:** Beyond the one-shot `strategy-knowledge fuse` CLI shipped with the 2026-04-19 design, add a scheduled or watched reconciler that periodically scans `knowledge/` for duplicates (same-source or high-overlap) and emits a review manifest. Could run nightly or on pre-commit.

**Why:** The one-shot CLI handles known duplicates at runtime. A scheduled reconciler would catch drift where new articles slip past the merge detector (e.g., LLM picks a title that falls below the tag+title threshold). Deferred until we have post-ship data showing real drift volume.

**Note:** The wiki/fuse infrastructure was removed in v0.12.0.0 as part of the strategy-test delegation refactor. Reconciliation of knowledge articles is now handled by `bin/strategy-test-run finalize`. This TODO no longer applies.

**Priority:** P4
**Depends on:** Single-skill fuse (2026-04-19 design) shipped; ≥4 weeks of run data to judge drift frequency.

---

## qa-plan-v2 benchmark — delete legacy lib files when run-eval.mjs is retired

**What:** Delete `lib/roundLoop.mjs`, `lib/retryConfig.mjs`, `lib/phaseRetryConfig.mjs`, `lib/feedbackFile.mjs`, `lib/enhancementHints.mjs`, `lib/failureReport.mjs` and their tests, plus `fixtures/BCIN-7289/`. These were intentionally kept in the 2026-04-24 eval redesign because `run-eval.mjs` (the legacy fallback path) still imports them.

**Why:** The simplification PR (`claude/recursing-feistel-d3127d`, v0.11.1.0) hit the plan stop condition: do NOT delete files still imported by production code. Once `run-eval.mjs` is retired or updated to no longer import from these modules, this cleanup becomes safe.

**Priority:** P3
**Depends on:** `run-eval.mjs` legacy fallback path removed or updated

---

## 2026-07-20 high-priority pass — already-covered items (no work needed)

Three items that circulated as open high-priority work are in fact **already landed and under test**
on `main`. Verified by reading the named test files during the 2026-07-20 backlog reconciliation —
recorded here so they are not re-implemented a third time. No action required on any of them.

- **agent-object-creator usage clause** — covered by
  `skills/qa-browser-test/scripts/test/agentObjectCreatorUsageClause.test.mjs`. The suite asserts the
  subagent is *not* told to write a usage sidecar (no `## Usage Sidecar` heading, no
  `$QA_BROWSER_USAGE_PATH`, no `"input_tokens"`) nor a markdown `## Usage` block — the orchestrator
  owns usage capture now — while still documenting `$QA_BROWSER_SCREENSHOT_DIR` and the `errors[]`
  shape with its `screenshot` field. This supersedes the old P0 "Fix agentObjectCreatorUsageClause
  pre-existing test failures" entry, already marked complete at v0.14.0.0.
- **Cross-channel console collapse** — covered by
  `skills/qa-browser-test/scripts/test/captureAdapterFixture.test.mjs`, which drives a real
  double-encoded fixture through `normalizeCapture` → `dedupeSignals` and asserts the **corrected**
  collapse explicitly: the three HTTP-failure requests collapse to their three distinct `req:` keys
  rather than the naive adapter's single key, with the resource-echo console lines dropped
  (Amendment A) and the 200-success network event filtered.
- **`authToken` query redaction** — covered by `skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs`.
  A dedicated case (Amendment B) redacts **both** `authToken=` and `pwd=` in a realistic MSTR
  Library URL, asserting `authToken=[REDACTED]`; siblings cover `auth_token`, bare `token`,
  `password`, Bearer/session tokens, Basic auth, and internal lab hostnames, and
  `redactEvidenceObject` extends the same redaction through structured and nested evidence objects.
  A non-secret string is asserted to pass through unchanged, so the redaction is not over-broad.

---

## 2026-07-20 high-priority pass — new follow-ups surfaced by code review

Found while reviewing the eight-task high-priority branch. **None is fixed there** — all were
deliberately left out of scope and are recorded here.

### Stage 6 emission is no longer self-bounding against a non-compliant orchestrator

**What:** In `skills/qa-browser-test/scripts/lib/runStage.mjs` (`underAttemptCap`, line 1840; used at
1886/1892/1896), the attempt cap is now the *only* bound on Stage 6 scenario re-selection, and it
advances only when the orchestrator calls `mark-scenario-dispatched`. Before the dispatch-time
counting fix, manifest emission itself advanced the counter, so the loop was self-bounding even
against a misbehaving orchestrator. Now an orchestrator that emits manifests but never marks dispatch
re-offers generation 1 indefinitely instead of capping and moving on.

**Why:** This is the *intended* trade-off — emission-time counting was the bug being fixed (it
stranded units after three idle `--resume`s), and reverting it would reintroduce that. So the fix
must be **additive**, not a rollback. Partly mitigated already: a `mark-scenario-dispatched` call
with a bad or missing `--attempt` exits 2 loudly rather than silently recording `NaN`, so the common
misuse is caught.

**Fix:** Track an emission count separately from the attempt count and hard-stop Stage 6 after e.g.
`MAX_SPAWN_ATTEMPTS * 3` emissions of the same scenario id, so a non-compliant orchestrator fails
loudly instead of spinning.

**Effort:** S
**Priority:** P1
**Depends on:** none

### `markCheckCli.mjs` still coerces `--attempt`/`--generation` without validating

**What:** `skills/qa-browser-test/scripts/lib/markCheckCli.mjs` lines 45-46 parse its own
`--attempt` and `--generation` with `Number(rest[i += 1])`, so a malformed or missing value yields
`NaN` and survives into the parsed options — the same weakness class that was fixed in
`runStageSubCommands.mjs` for `mark-scenario-dispatched`.

**Why:** Found reviewing the dispatch-time attempt-counting fix, which hardened the sibling CLI but
deliberately did not widen scope to this one.

**Fix:** Reuse the same validation the dispatched-marking path now uses — reject a non-integer or
absent value at the usage boundary with a loud non-zero exit rather than propagating `NaN`.

**Effort:** XS
**Priority:** P2
**Depends on:** none

### Two remaining blanket unlink catches in `runStage.mjs`

**What:** `skills/qa-browser-test/scripts/lib/runStage.mjs` line 509
(`objects_to_create.json`) and line 1255 (`approvalPath`) still use bare
`.catch(() => {})`, so a permissions fault, `EMFILE`, or any other non-`ENOENT` error is
indistinguishable from "file was already absent".

**Why:** The coverage-contract hardening fixed the `resultPath` site at line 1088 only — deliberately
scoped, since that was the one with a demonstrated false-replay consequence. These two are the
same pattern with lower blast radius. Related in kind to the pre-existing "Sidecar read swallows
non-ENOENT errors" nit recorded under the matrix-schema-consume follow-ups above.

**Fix:** Bind the error and rethrow anything that is not `ENOENT`, matching the `resultPath` site.

**Effort:** XS
**Priority:** P2
**Depends on:** none

### Module decomposition — `runStage.mjs` and `scenarioRunner.mjs` far past the size guideline

**What:** `skills/qa-browser-test/scripts/lib/runStage.mjs` is 2531 lines and
`scenarioRunner.mjs` is 625, against the repo's ≤200-line module guideline;
`generateCoverageExecutionManifest` (`runStage.mjs:670`) is 68 lines against the ≤50 function
guideline.

**Why:** Both are pre-existing and only marginally worsened by the 2026-07-20 pass. Flagged so the
drift is recorded rather than silently normalized.

**Fix:** `scenarioRunner.mjs`'s growth is mostly prompt prose, so splitting the prompt template into
its own module is the natural first step and the cheapest real reduction. `runStage.mjs` needs a
genuine decomposition pass — note this overlaps the qa-plan-orchestrator "Plan 2 (module
decomposition)" work referenced above.

**Effort:** L
**Priority:** P2
**Depends on:** none

### `capture_watchdog` reads a global and has a narrow TERM-trap window

**What:** In `skills/eks-env/scripts/migrate-nfs.sh` (line 105), `capture_watchdog` takes the pid to
bound as `$1` but reads its timeout from the global `MIGRATE_CAPTURE_TIMEOUT_SECONDS` rather than a
parameter — an inconsistent interface. Separately, its `TERM` trap references `$napper`, which is
assigned on the command *after* `sleep &`, so a `TERM` arriving in that window would orphan the nap.

**Why:** Theoretical hardening only. The capture-bound tests measured **zero** leaked watchdog
processes across ~10 runs, and `migrate_nfs_plugins_capture_test.sh` asserts no watchdog leak on
every run, so there is no observed failure to fix.

**Fix:** Pass the timeout as `$2`, and initialize `napper` before installing the trap (or install the
trap after the assignment) so the trap can never reference an unset variable.

**Effort:** XS
**Priority:** P3
**Depends on:** none

### `qa-plan-gap-miner` declares `vitest` as a runtime dependency

**What:** `skills/qa-plan-gap-miner/package.json` lists `vitest` under `dependencies` rather than
`devDependencies`.

**Why:** Cosmetic/hygiene — a test runner is not a runtime dependency. Left alone deliberately during
the vitest pin, because moving it is not a free edit: `vitestConfigParity.test.mjs` now asserts
`gapMinerPkg.dependencies.vitest` is exactly `4.1.10`, so the placement is codified by the guard that
keeps all three manifests pinned together.

**Fix:** Move the entry to `devDependencies` and update the parity guard's lookup in the same change,
so the pin assertion keeps holding.

**Effort:** XS
**Priority:** P3
**Depends on:** none

### `cross_unit` correction gate is advisory, not a boundary

**What:** `lib/strategy-test/staleCorrections.mjs` rejects a `stale` correction that names a
finding belonging to another unit, which stops a *confused* executor from deleting another
unit's durable claim. But the gate keys on `unit_id`, which is executor-authored
(`skills/qa-browser-test/scripts/lib/unitPromptBlocks.mjs` teaches it) and is never re-stamped
by the committer — `skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs` hydrates *by* the
claimed tag. A record that co-lies (declares `unit_id: 'sc-A'` while minting `sc-B:1:1`) is
still accepted as a VALID correction and deletes A's claim. Separately, ids that do not contain
`:local:` bypass the ingest shape-check by design, leaving only this soft resolver check.

**Why:** Security-adjacent, but consistent with the pipeline's existing trust model — findings
are LLM-authored free text throughout, so a co-lying record is not a new category of risk.
Recorded as a known limitation with that framing, not as an urgent hole.

**Fix:** A real provenance boundary — a committer-stamped `unit_id` rather than an
executor-authored one — not a tighter regex on the existing field.

**Effort:** M
**Priority:** P2
**Depends on:** none

### Sub-package vitest guard self-skips when the install is absent

**What:** `skills/qa-plan-orchestrator/scripts/test/vitestConfigParity.test.mjs` does
`if (!existsSync(localPath)) continue`, so if `skills/qa-plan-orchestrator` or
`skills/qa-plan-gap-miner` ever stops installing its own `node_modules`, the guard silently
reverts to the weaker root-only check with no signal.

**Why:** Found alongside the vitest-parity hardening in this pass; deliberately left as-is since
both sub-packages currently do install locally and the guard passes.

**Fix:** Assert explicitly on the expected set of sub-packages rather than skipping, so a
missing install fails loudly instead of silently degrading coverage.

**Effort:** XS
**Priority:** P3
**Depends on:** none

### A new test uses `process.cwd()` for a path

**What:** `skills/qa-browser-test/scripts/test/skillMdContent.test.mjs` resolves a path via
`process.cwd()`, which `test-support/testRoots.mjs` exists specifically to eliminate — it
breaks when the suite is run from anywhere other than the repository root.

**Why:** Harmless today, since this skill has no standalone vitest config, but it re-extends a
pattern the repo has a module to remove.

**Fix:** Use the `testRoots.mjs` helper instead of `process.cwd()`.

**Effort:** XS
**Priority:** P3
**Depends on:** none

### `applyParentLink` mutates caller-owned arrays

**What:** `lib/strategy-test/consolidatorPlanning.mjs` mutates arrays passed in by the caller,
against `CLAUDE.md`'s "never mutate function arguments" rule.

**Why:** Acknowledged in an inline comment and confined to a single call stack, so this is a
style regression rather than a correctness risk.

**Fix:** Return new arrays via spread instead of mutating in place.

**Effort:** XS
**Priority:** P3
**Depends on:** none

## Completed


## qa-browser-test Phase 1 parallel-safety contracts (Plan B) — DONE (v0.15.15.0)

Landed the C-Iso + C-Fence parallel-safety primitives
(`docs/2026-06-10-qa-browser-parallel-safety/`), back-compatible with the serial executor:


Remaining (sibling plans, NOT in Plan B):
- [~] **Plan D** — eval harness. **Buildable subset LANDED** (branch `plan-d/eval-harness-t1-wiring`):
      - [ ] **Still BLOCKED on a pinned defective MSTR build (T2 territory):** live-golden T2 recall, T3 holdout,
            the actual **precision measurement** (item-003 auto-file gate), and live EXECUTION of the persisted
            scratch-GC commands. See `docs/2026-06-11-qa-browser-phase2-oracle/SKIPPED.md`.
- Carry-forward: make `commitUnit` incremental **before** raising the lane cap or N≫72 (O(N²) note, §6.3).

## qa-browser-test Phase 1 defect-detection — deferred review nits (v0.15.14.0)

> **RESOLVED in Plan C (v0.15.16.0).** Nit #1 handled by the structured-API adapter (`requestfailed → null`,
> never reads console `:0` as status); nit #3 `redactEvidenceObject`; nit #4 corrupt-JSONL skip; nit #5
> `channels` Set→Array; Amendment A (drop console resource-error echoes); Amendment B (`authToken` query-param
> redaction). Nit #2 remains intentionally deferred (latent — adapter URLs are absolute). See run dir
> `docs/2026-06-10-qa-browser-sessions-scheduler/`.

Deferred design nits from the Plan-A pre-landing review (none block; see
`docs/2026-06-10-qa-browser-defect-detection/items/001-review.md`). These belong to the
**Plan C live capability adapter** (which produces the `ErrorSignal` shape from `playwright-cli`
output) rather than the pure-logic foundation:

- [ ] **`status: 0` should normalize to `null` for cross-channel dedup.** Playwright reports
      connection-refused (`net::ERR_*`) failures as `status: 0`; a console echo of the same failure
      is `status: null`, so `signalKey` forks them (`req:url:0` vs `req:url:na`). The Plan C
      normalizer should fold `0 → null` before constructing the signal. **Effort:** S · **Priority:** P2
- [ ] **Relative / malformed URL fallback degrades dedup.** `canonicalUrl`'s catch path only strips
      trailing slashes (no query-sort), so two relative URLs differing in query order fork. Real
      Playwright network/console URLs are absolute, so this is latent; if the adapter ever emits
      relative URLs it must resolve them against the page origin first. **Effort:** S · **Priority:** P3
- [ ] **`redactEvidence` is string-only by contract.** Passing the structured `evidence` object
      skips redaction silently. The Stage-9 persistence path (a later plan) must map `redactEvidence`
      over each nested string field, not pass the object. **Effort:** S · **Priority:** P2
- [ ] **`readDefects` aborts the whole read on one corrupt JSONL line** with no file/line context.
      A per-line guard that skips-with-warning (or rethrows with line number) would make the store
      crash-resilient. **Effort:** S · **Priority:** P3
- [ ] **`dedupeSignals` `channels` is a `Set`** — JSON.stringify drops it. The defect-evidence
      serialization (later plan) must convert to `Array.from(channels)` before persisting.
      **Effort:** S · **Priority:** P3

### Verified against real `playwright-cli` data — 2026-06-10 (`docs/2026-06-10-qa-browser-defect-detection/verification/VERIFICATION-VERDICT.md`)

Real console/network captured + replayed through the actual modules. Dispositions:

- **Nit #1 — RE-SCOPED, not as written.** Connection-refused is **`status: null`** at the Playwright API
  (`requestfailed` → no response), **not `status: 0`**; the `:0` in CLI text is the source *lineNumber*, not
  a status. Refused already collapses (`:na` = `:na`). Real rule for Plan C: map `requestfailed → null` and,
  if text-parsing, **never read the console location `:0` as an HTTP status**. Non-issue if the adapter uses
  the structured `page.on(...)` API.
- **Nit #2 — CONFIRMED latent.** All adapter URLs are absolute; the relative-fallback path is not exercised.
- **Nit #3 — CONFIRMED real.** `redactEvidence(object)` returns the same ref with the secret intact (silent
  skip). Persistence must map it over each nested string. **P2.**
- **Nit #4 — CONFIRMED real.** One corrupt JSONL line throws with no line/file context. **P3.**
- **Nit #5 — CONFIRMED real.** `channels` Set serializes to `{}`; convert to `Array.from` before persist. **P3.**

New findings from the same run (route to Plan C):

- [ ] **AMENDMENT A — cross-channel collapse needs status reconciliation (P1).** Console "Failed to load
      resource …" events carry the request URL but expose the HTTP status **only in prose** ("status of 404").
      A naive `status: null` mapping forks console (`req:url:na`) from network (`req:url:404`) — proven:
      naive adapter collapses **1** key, corrected adapter collapses **3**. The adapter must parse
      `status of (\d{3})` from the prose, or drop console resource-error duplicates and trust the network
      channel. `signalKey` itself is correct.
- [ ] **AMENDMENT B — `redactEvidence` leaks MSTR `authToken` URL query param (security, P1/P2).** `pwd=` is
      redacted but `?authToken=secret123` survives (only the *header* `X-MSTR-AuthToken:` form is matched).
      Add a query-param rule (`authToken`/`auth_token`/`token`) before any evidence is persisted.
- [ ] **Adapter note — network channel has no `level`/`ts`; `requestfailed` has no `status`.** Adapter infers
      level from status/`[FAILED]` and stamps `ts` (capture-order or `Date.now()`). Recommend the structured
      `run-code`/`page.on(...)` path over CLI text-parsing.

## strategy-object-inventory — follow-ups (v0.15.21.0)

Deferred from the initial ship (the feature-tag wiring + concurrent-writer lock latent bugs are fixed in
this PR; these remain open):
- [ ] **Wire the live BI-Web (`mstrWeb`) browser walk for `scan`.** v1 ships the pure parser + merge and a
      surface-agnostic adapter, but `scanAdapter.scanRoots` is an interface stub that throws
      `BROWSER_CAPTURE_UNAVAILABLE`. Implement the actual folder enumeration + `--deep` object-open capture via
      `strategy-test` + playwright-cli (login as `mstr1`). Until then the inventory fills only via `record` /
      `sync-run` (created objects).
- [ ] **Distinguish "scan not implemented" from "browser/capture failed" in `scanAdapter`/`cli`.** Both
      currently collapse to `BROWSER_CAPTURE_UNAVAILABLE` (exit 3). Once the live walk lands, a real
      login/navigation failure must not look like "feature absent" — give it a distinct error + exit code.
- [ ] **`inventoryMerge.foldOne` capabilities narrowing (P2).** When an incoming scan row is "deeper" by
      `object_id`/`open_url` but carries a *shorter* `capabilities` list, the merge can narrow the existing
      list. Prefer keeping the longer/union of capabilities.
- [ ] **Opt-in stale-object pruning (`--prune`).** `last_seen_at` is recorded; a future opt-in prune can drop
      rows not seen in the last N scans (v1 is add/update only by design).
- [ ] **Harden `inventoryLock` stale-detection with holder-pid liveness (P3).** v1 uses time-based staleness
      (30s window). For the actual store (a local in-repo file, same-host writers, sub-second writes) this is
      safe, but on a hypothetical NFS-hosted store a legitimately-slow writer stalled mid-`rename` past 30s
      could have its lock stolen (adversarial review note). Add a same-host `process.kill(pid, 0)` liveness
      check before breaking a stale lock (never steal a live holder; recover immediately from a dead one),
      with the time-based window as the cross-host/pid-reuse backstop.
- [ ] **Observability for the reuse-search degrade-to-`[]` path (P3, v0.15.22.0 review note).** Both
      `resolveInventoryMatches` (qa-plan-orchestrator `objectsManifestEmitter.mjs`, qa-browser-test
      `inventoryQuery.mjs`) swallow errors to `[]` with a bare `console.warn`. A persistently-failing env
      (corrupt `inventory.json` `SyntaxError`, `git rev-parse` failure) then silently yields "no reuse"
      forever with only stderr noise. Route through the project's logger and include the failing path/env-id
      so a corrupt or misconfigured inventory is diagnosable — still degrading to `[]` (best-effort contract).

## qa-plan-portal — deferred review nits (v0.15.25.0, all P2, none block)

From the pre-landing + adversarial review of `tools/qa-plan-portal/`. The P0 stored-XSS (marked →
innerHTML) and P1 index escaping were **fixed** in v0.15.25.0 (DOMPurify + `esc()`). Remaining:

- [ ] **Symlink target check in `read_plan`/`_read_static` (P2, requires shell-on-box).** A plan file
      symlinked to e.g. `/etc/passwd` would be served. Not remotely exploitable (needs box access to plant
      the symlink), but `resolve()`-and-verify the target stays inside `PLAN_DIR`/`STATIC_DIR` would close it.
- [ ] **`errors="replace"` masks malformed/binary `.md` (P2).** `portal.py` `read_text(..., errors="replace")`
      renders a corrupt or wrong-encoding upload as U+FFFD soup with no log line (cf. the known NUL-byte
      hazard, `[[feedback_nul_byte_in_authored_files]]`). Log to stderr when replacement occurs, or surface a
      422-style viewer error.
- [ ] **`scan_plans` missing `PLAN_DIR` returns `[]` silently (P2).** Indistinguishable from "no plans yet";
      emit a stderr warning when the dir is absent.
- [ ] **`deploy.sh` `run() { eval "$@"; }` is a footgun for paths with spaces/metachars (P2).** Controlled
      values today; the dry-run `echo` can also diverge from what `eval` runs. Consider arrays over `eval`.
- [ ] **Friendly error for missing `JIRA_EMAIL`/`JIRA_API_TOKEN` in `repoint_jira_link.py` (P2).** Bare
      `KeyError` today; a clear "source .env first" message would help operators.

## qa-browser-test re-verification report follow-ups (accepted review nits, v0.15.27.0)

Deferred defensive/style nits from the pre-push review (N2 — none block; all P0/P1 fixed before
merge; see `docs/2026-06-29-qa-reverification-report/items/001-review.md`):

- [ ] **Out-of-range / duplicate `step-N` markers (P2).** In `reproReportBuilder.mjs`, an
      `errors[].component` referencing a step beyond the parsed step list shows in `where_broke`
      but gets no per-step ✅/❌/🚫 glyph; multiple errors on one step render a single glyph. The
      error info is never hidden (it stays in `where_broke`), but the glyph view under-counts.
- [ ] **`selectEvidence` gallery path not existence-checked (P2).** A stale or absolute
      `errors[].screenshot` whose `dirname` matches no attempts dir yields a `galleryDir` pointing
      at a non-existent location → a broken image link in the rendered report. Validate against the
      listed attempts dirs.
- [ ] **Blank `environment.json` → blank report header (P3).** `envSummary({})` yields empty
      url/user with no warning; a backfill on a run with a deleted `context/` produces an
      environment-blind-but-valid-looking header. Surface a note when env is empty.
- [ ] **`runReproReport` edge fn is 35 lines (P3, style).** Slightly over the 20-line guideline;
      extract the per-scenario read loop into a named helper on a future cleanup pass.

## fix-tracker terminal correlation follow-ups (v0.15.31.2 review notes)

- [ ] **Overloaded `null` from image/war correlation hides why (P2, observability).** `findWarBuild`
      / `findImageBuildByVersion` return `null` for "not built yet", "outside the 60-build window",
      and "correlation bug" alike, so `model.mjs` shows Building→Stalled without distinguishing them.
      Consider a sentinel/reason (`window_miss` vs `no_candidates` vs `version_mismatch`) and a
      debug log, so a stuck fix points at the right stage.
- [ ] **`resolveTerminal` skips the image when the war version is `BUILD_TAG`-sourced (P2).** A war
      build with only `BUILD_TAG` (config drift, `warVersionSource==='build_tag'`) yields a
      non-real version; the image version-match then can't succeed and the drift signal is dropped.
      Surface the drift on the card rather than silently reporting `image: null`.

## eks-env migrate-nfs.sh — adversarial review follow-up (v0.15.31.12)


**Effort:** S
**Priority:** ~~P1~~ DONE (2026-07-20)
**Depends on:** None

## qa-plan-orchestrator Surface-coordinate vocabulary — adversarial review follow-up (v0.15.31.14, design-only)

### Guard stray-`/` in Surface-coordinate tokens outside the phase-6 gate

**What:** The phase-6 QPO validator is the only place that checks `Applies to:` tokens against the
`platform_matrix` menu. `parseQaPlan.mjs` is deliberately vocabulary-agnostic and splits each pair on
the single `/`. A hand-edited `qa_plan_final.md`, a `--refine` path, or a novel/provisional token that
smuggles a stray `/` inside the surface segment would mis-split (`{surface, mode}` lands wrong) and
reach qa-test-planner without ever passing the phase-6 guard.

**Why:** Adversarial review of the Surface-coordinate vocabulary redesign (ADR 0015 ship, v0.15.31.14,
verdict RISKS). The token grammar reserves `/` for the mode separator and forbids it inside a token, but
nothing *enforces* that on the parse/expansion path outside QPO. Currently design-only (no runtime code),
so this is a build-time contract to honor when the parser/planner extension is implemented.

**Fix:** When `parseQaPlan.mjs` gains the `Applies to:` matrix extension, reject or flag a pair whose
surface segment still contains `/` (more than one `/` in the pair), and have qa-test-planner treat a
malformed token as a hard error rather than silently mis-expanding. Add a parser test for the stray-`/`
case.

**Effort:** S
**Priority:** P2
**Depends on:** Surface-coordinate vocabulary implemented (spec §2–§3; ADR 0015) — currently design-only

---

## `stale`-type findings can never promote, so a doc correction is dropped while the claim it corrects is promoted

**Found:** 2026-07-17, BCIN-8337 qa-browser-test run.

The durable gate rejects `type: "stale"` by design (spec: "Operational gate rules in v1" — *"reject
`stale`"*), and the rationale is sound: appending "X is stale" to a doc does not fix X. But executors
legitimately use `stale` to flag a doc claim they have refuted, and nothing consumes those findings —
so the correction evaporates.

Observed live, in the worst possible pairing:
- finding `backfill-BCIN-8337:133:0` (`type: workflow`) asserted *"the 'col - top' page ships with a
  saved Advanced Sort keyed ASCENDING on the Double metric"* → **promotable**, and would have been
  written into `domain-skills/library/advanced-sort.md`.
- finding `backfill-BCIN-8337:136:0` (`type: stale`) **refuted it** — scenario-53 opened the modal and
  found all three rule slots empty, because a sibling lane had deleted the rule and the deletion
  persisted server-side → **dropped as `not_durable`**.

So the pipeline promotes the false claim and silently discards its correction. Caught only by a manual
review of the staged output; retyped 133 to `stale` by hand to stop it resurrecting on a re-sync.

**Fix options:** (a) route `stale` findings to a review queue (e.g. `drafts/inbox.md`) instead of
dropping them silently; (b) honour a `superseded_by` field so a `stale` finding suppresses the
finding it refutes at plan time; (c) surface `skipped_by_reason.not_durable` counts in the finalize
output so a run cannot end with corrections silently discarded. (a)+(b) compose.

**DONE (2026-07-20)** — shipped the composed (a)+(b), which is what the entry recommended.
`27ccc7cd` added `lib/strategy-test/staleCorrections.mjs` and `staleReport.mjs`: a `stale` finding
carrying a `supersedes` reference now **suppresses the durable claim it refutes** at promotion time,
so the pipeline can no longer promote a known-false claim while silently discarding its correction —
the exact BCIN-8337 133/136 pairing above. The suppressed correction is no longer dropped on the
floor either: it is written to an auditable review artifact so a run cannot end with corrections
invisibly discarded. `041348a3` fixed two review findings on top — self-assigned finding ids are
scoped by generation (so ids from different generations cannot collide and suppress the wrong claim),
and the stale-report warning text was corrected. Guarded by `findingSchema.test.mjs` (the
`supersedes` field contract), `findingPromotion.test.mjs` (suppression), `consolidator.test.mjs`,
`findingsSync.test.mjs`, `staleReport.test.mjs`, and `scenarioRunner.test.mjs` (the executor-side
prompt clause that teaches emitting the reference). NOTE: option (c) — surfacing
`skipped_by_reason.not_durable` counts in finalize — was **not** implemented; the review artifact
covers the audit need for the `stale` class specifically, but a general not-durable count is still
absent. The separate `findingPromotion` run-id-scan blocker recorded under "BCIN-8324 Tier A" above
is untouched by this and remains open.

**Effort:** M
**Priority:** ~~P1~~ DONE (2026-07-20) — this class shipped a *known-false* claim into shared
knowledge that other skills read.
**Depends on:** none

---

## A finding's `proposed_destination` goes stale when a topic file is split, and the sync re-inflates the monolith

**Found:** 2026-07-17, BCIN-8337 qa-browser-test run.

`989a0747` ("split the two domain-skills files that breached the line ceiling") turned
`domain-skills/library/report-authoring.md` into a 12 KB **index** pointing at 11 curated
`./report-authoring/<subtopic>.md` files. Findings captured before that split still carry
`proposed_destination: domain-skills/library/report-authoring.md`.

Promoting them would have rebuilt the exact monolith the split dismantled — **152 KB, 90 sections,
5× the largest existing topic file** — hours after the cleanup, with 27 of the 83 duplicating the
curated `report-authoring/save-and-save-as.md`. `topicGrowth.mjs` deliberately never auto-splits
(*"an editorial decision made by humans"*), but nothing tells a finding its destination has since
been split, and nothing warns when a promotion would inflate an index file by 12×.

**Manual re-route DONE (2026-07-18, v0.15.38.1):** the 83 were agent-authored into 4 new sub-topic
files (`advanced-sort-report-editor`, `sort-verification`, `save-as-folder-targeting`, `metric-editor`)
+ merged into 5 existing files + README index; report-authoring.md stays a 157-line index; 5 dropped
(1 stale + 4 dup), 1 skipped-redundant; all files ≤250, 0 run-id leaks. The 83 were then archived out of
findings.jsonl. **The SYSTEMIC gap below is still OPEN** and it re-bit hard this session: because
`write-meta` runs the findings sync on every unit commit, each dashboard batch commit re-promoted the 83
(still pointing at the split `report-authoring.md`) and rebuilt the ~1305-line monolith — three times —
until they were archived out. So the fix must cover the `write-meta` sync path, not just finalize.

**Fix options:** (a) when `<topic>/` exists alongside `<topic>.md`, refuse to promote into the flat
file and report `not_scoped` with the sub-folder in the reason; (b) warn in the finalize/sync output when a
single promotion would grow a destination past some multiple of its current size; (c) let a topic
index declare itself non-promotable via frontmatter.

**Effort:** M
**Priority:** P2
**Depends on:** none

# Ship review follow-ups

- [ ] Provide a supported interactive launcher or bundled fallback for opening the Evals/QPO presentation directly over `file://`; browsers block its ES-module enhancement outside a local HTTP server.
- [ ] Bind the Evals/QPO judge projection bytes to their own digest instead of treating the source artifact's declared SHA as projection-integrity proof.
- [ ] Surface a document-level integrity warning when the Evals/QPO evidence panel exists but is missing a required child hook.
- [ ] Define separate, non-conflicting triage and Wayfinding state fields for local Markdown tickets, and require a ticket path or `<effort>/<NN>` identifier rather than a bare issue number.
- [ ] Add atomic or explicit single-writer claiming guidance before concurrent agents use local Markdown Wayfinding queues.
- [ ] Make phase-2.5 sibling resolver retries invalidate an attempt that later fails final validation, so resume dispatches a fresh attempt.
- [ ] Make sibling-attempt invalidation surface rename or error-sidecar write failures instead of claiming persistence succeeded.
- [ ] Distinguish unreadable or malformed collapse-evidence inputs from an empty advisory result.
- [ ] Avoid treating valid non-file evidence IDs as off-topic collapse citations.
- [ ] Reconcile refactor-repair metadata when Phase 5a/5b workflow advancement is durable but a crash occurs before the pending repair record is marked completed. Validation and advancement are fail-safe today; this P2 closes the narrow stale-audit-metadata window without moving completion ahead of the durable phase commit.

# BCIN-8194 pilot follow-ups (filed as issues, 2026-07-29)

All ten `improvement_suggestions.md` findings from run `20260728T100433Z-e4466533` are filed
with their original file:line evidence. #468/#473/#475/#476 shipped in 0.15.65.0.
**All remaining items are now closed** — #469/#471/#472 together, then #470/#474/#477/#478.


## qa-artifact-map adversarial follow-ups (v0.15.88.0)

- [ ] **Add a stale-recoverable cross-process claim for one mapped output folder.** Atomic publication prevents partial files, and in-flight temp files no longer pollute scans, but two simultaneous runs can still publish snapshots out of order. The claim must identify its owner, reject a live owner, recover a dead owner safely, and cover workbook, run-state, and narrative-manifest publication as one single-writer interval.
- [ ] **Bound artifact-map resource inputs without rejecting legitimate large QA runs.** Replace per-row higher-round scans with a precomputed round index, cap narrative bytes/row expansion, and define safe handling for round numbers above `Number.MAX_SAFE_INTEGER`; measure fixture-scale baselines before choosing limits.

## Known pre-existing failures on `main` (unrelated to the above)

Baseline captured 2026-07-29 at `cef7bc88`: **5 files / 10 tests**. Two more fail only under
full-suite load and pass in isolation (`defects-analysis/orchestrate.integration`,
`qa-plan-orchestrator/fixtureGeneration/generateFixture`), so always compare a failure set
against a full run on `main` rather than trusting one run.

- [ ] `qa-plan-gap-miner` — `run.help` (1), `run.boundaryProposals` (4), `run.missingFindings` (3)
- [ ] `qa-plan-orchestrator/runPhase2_5` — sibling digest gate (1)
- [ ] `skillGovernance/featureKeyedBacklink` — ENOENT, not a missing backlink: the article
      `knowledge/domain/advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md`
      does not exist at all. A fix has to CREATE it, not edit a Related section.

## Run-dashboard annotation popover review follow-ups (v0.15.94.0)

- [ ] **Close the annotation popover whenever navigation leaves the run-detail view.** A body-level popover can otherwise remain visible over the feature or timeline panel while its hidden L2 anchor stays connected.
- [ ] **Preserve replacement clicks and focus when post-save synchronization rerenders annotation controls.** Rebind permanent-card Edit anchors as well as `.annotate` buttons, and do not remove a different button before its pending click event opens the next target.
- [ ] **Treat successful writes with malformed or empty response bodies as ambiguous committed writes.** Reconcile from the server without re-enabling duplicate append-only submission, and refresh board state even if the originating popover closes mid-save.
- [ ] **Serialize Save and Retract operations per annotation target.** Disable competing actions while a request is pending and prevent a late completion from replacing a newer editor or destroying its draft.
- [ ] **Retain usable board state and surface refresh failures explicitly.** Do not blank the digest or leave stale permanent-card records editable when index or annotation refresh fails.
