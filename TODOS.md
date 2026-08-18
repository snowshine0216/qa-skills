# TODOS

Active required work only. Completed, deferred, and outdated items were archived
2026-08-18 to [`docs/archive/2026-08-18-todos-pre-cleanup.md`](docs/archive/2026-08-18-todos-pre-cleanup.md).

Parked programs (do not copy items here):

- QPO frozen-evidence → [`docs/superpowers/plans/2026-08-11-qpo-golden-v1-unified-lane.md`](docs/superpowers/plans/2026-08-11-qpo-golden-v1-unified-lane.md)
- Knowledge Review Center → [`docs/handoffs/2026-08-10-knowledge-dashboard-inline-review-ui-corrected.md`](docs/handoffs/2026-08-10-knowledge-dashboard-inline-review-ui-corrected.md)

## Stage 1 — Customer defect triage live ops

- [ ] **Pull `main` on the launchd checkout and restart `:4319`.** Assign & comment used `crypto.randomUUID`, which is missing on `http://10.197.104.237:4319/`. After merge, pull `/Users/xuyin/Documents/Repository/qa-skills` and run `bash skills/customer-defect-triage/deploy/refresh-and-serve.sh`.
- [ ] **Log a parse miss to the refresh `.log`, not only `.err`.** If `projectionPath` is absent, tee already wrote a green ingest to `.log` and `:4319` stays on the prior hour.
- [ ] **Fail loudly when launchd’s pinned Node is missing.** The wrapper still `source`s `lib/bash/nodeRuntime.sh` from Documents if `node` is not on PATH; under launchd that is TCC 126, so ingest never runs and the old page stays up.
- [ ] **Carry End-of-day `summaryArchive` from the latest hour.** `refresh-hour.mjs` still reseeds from pinned `run-2026-08-15T15`, so later days never accumulate.
- [ ] **Do not throw when mid-hour `runOnce` skips ingest.** `unusedRunId` plus an empty `captured` map makes `buildProjection` throw `overlay missing live bundles` until the Shanghai hour rolls.
- [ ] **Replay skipped `load`/`paint` after an in-flight assign ends.** Browser Back during Commenting writes `state.query` then no-ops `load()`; a late pre-busy fetch can also paint a stale snapshot after busy clears.
- [ ] **Distinguish throw-after-Jira-write from a local 500.** A non-JSON 200 or dropped connection after the POST applies currently closes the modal and invites a second command id.

## Stage 2 — Customer defect analysis publish

- [ ] **Accept the absolute `--file` path that `init` prints.** `assertSafeFilenames` rejects `isAbsolute`, so an agent that copies the printed workspace path cannot publish without `cd`.
- [ ] **Keep Jira error bodies on failed attach/comment.** `curl … >/dev/null` drops `errorMessages` (permission, missing issue, wiki too large), so a 400 looks like a generic curl blip.
- [ ] **Disambiguate colliding attachment basenames.** Wiki `!file|thumbnail!` uses basename only; two `--file`s that share a name collide on the ticket.

## Stage 3 — Dynamic-template-v5 leftovers

The replacement plan itself is done. These three remain before `simplified` is trustworthy in a live shell.

- [ ] **`run.sh` simplified-arm stamp read.** The post-2.5 reader is `node -e` + `2>/dev/null || true`. Add a subprocess test that `generator: simplified` actually enters the v5 arm.
- [ ] **4.5 / 5b / 7 consume a real v5-aliased draft.** Current consume tests use Current QPO-shaped bodies.
- [ ] **Clear `FQPO_GENERATOR_CLI` when the CLI omits `--generator`.** A leftover export in the same shell can one-shot-stamp a later key.

## Stage 4 — Small current-path bugs

- [ ] **Load node before `qa_skills_main_repo_root` on a managed clone.** Bash delegates to `cli/resolveMainRoot.mjs` before `load_node_runtime`; a Grok session with node only via nvm can fail at `REPO_ROOT=`.
- [ ] **Renamed copies whose folder name is not the recorded run id.** Rebase keys on `basename(runDir)`. A tree moved to `/tmp/inspect` whose traces still say `/runs/20260817T050707Z-24a6b8f8/` is a silent no-op.
- [ ] **Stale `ci-batch-report` mention in `android-jobs-analyze`.** That skill's SKILL.md still tells operators they may have set up `ci-batch-report`; point at `jenkins` / env vars only.
- [ ] **Instruction-layer lock-in.** The human-only contract test covers frontmatter + registries, not `CLAUDE.md`. Restoring “ALWAYS invoke qa-plan-orchestrator” would not fail CI.
- [ ] **Codex implicit invocation.** `disable-model-invocation` is honored by Grok and Claude Code. If Codex still topic-matches campaign skills from `.agents/skills` descriptions, add a Codex-side deny (or unlink those campaigns from the Codex registry) rather than relying on the Claude flag.
- [ ] **qa-summary phase1 `--post` is not idempotent on retry.** `runPhase1Post` rejects `task.phase1_step === 'feature_context_done'` and `orchestrate.sh` hard-aborts. Retry after success should short-circuit to `PHASE1_ALREADY_DONE` / exit 0. `skills/qa-summary/scripts/lib/planner-artifacts/phase1.mjs`.

## Stage 5 — Wiki / post-campaign landmines

- [ ] **Close wiki compiler on generation-state resume.** After `markWikiPending` confines paths, resume should still call `relayPendingWikiCompile` when only `wiki_generation` is set (not just legacy `wiki_pending_*`).
- [ ] **Do not rewrite invalid compile manifests as SPAWN_MANIFEST.** `relayOrThrowPending` currently turns validation/I/O failures into `OrchestratorSpawnSignal`.
- [ ] **Close Phase 7 cost lifecycle on `runPhase.mjs` recovery.** BCIN-9122 wiki is compiled but the dashboard still shows Phase 7 `paused` (`cost+trace`) because recovery invoked `runPhase.mjs` directly and never wrote a cost `end`.
- [ ] **Make a failed wiki compile retryable.** Terminal `failed`/`skipped` currently no-ops on `--resume` / `--force-wiki-compile`; recovering requires editing `run.json`.
- [ ] **Keep the compile-skip stamp across runs.** Staging `rawDir` is per-run, so the next finalize of the same key has `no_stamp` and recompiles.

## Stage 6 — Triage scheduled-rollout gates

Land before Stage 7 enables unattended scheduled runs.

- [ ] **Bound bulk Jira hydration and add rate-limit retry.** `fetchCompleteIssues` hydrates all distinct issue keys concurrently and does not retry Jira 429 responses. Add a concurrency policy plus `Retry-After` handling.
- [ ] **Prune stale source records when a Jira issue leaves the active snapshot.** Publish from a complete staged key set so zero-mismatch evidence cannot retain an out-of-scope issue.
- [ ] **Fence Jira search and hydration to one declared as-of snapshot.** Record a cutoff and reject or retry revisions that cross it so the roster represents one reproducible Jira view.
- [ ] **Serialize source rebuild publication and use per-run temporary result files.** Concurrent rebuilds can append competing journal suffixes and share `.result.json.tmp`.
- [ ] **Propagate operational generation-read failures.** Treat permissions and transient I/O errors as failures rather than ordinary replay mismatches.
- [ ] **Make excluded-project fixture accounting observe supplied inputs.** Define whether A3 counts rejected BCEN/BHDE fixture records or only emitted records, then add an excluded-input regression.
- [ ] **Strengthen local approval provenance.** Hash binding detects byte drift but does not authenticate the human identity in locally writable approval files.

## Stage 7 — QPO forward-only review

- [ ] **Make dashboard artifact reads descriptor-confined.** Open artifacts with no-follow semantics and verify the opened descriptor remains below the resolved run root, so a concurrent local path swap cannot escape confinement between validation and read.
- [ ] **Parse legacy migration verdicts only from explicit disposition sections.** Replace document-wide `- accept` / `- return phase5a` matching with the shared disposition parser.
- [ ] **Preserve migration integrity errors during trace-attempt resolution.** Do not let `resolveTraceAttempt()` convert a typed legacy migration failure into attempt `1`.
