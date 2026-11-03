# TODOS

Active required work only. Completed, deferred, and outdated items were archived
2026-08-18 to [`docs/archive/2026-08-18-todos-pre-cleanup.md`](docs/archive/2026-08-18-todos-pre-cleanup.md).
Required-fixes stages 1–7 landed on `cursor/1b5b2eee` (plan
[`docs/superpowers/plans/2026-08-18-todos-required-fixes.md`](docs/superpowers/plans/2026-08-18-todos-required-fixes.md));
checked items below are that landing record. Open leftovers were never in those
plan milestones.

## Followups — AI Validation Metrics targets (v1.21.0)

- [ ] **Quiet unset-target prefill.** `GET /api/targets/:metricId/:effectiveDate` returns 404 for an unset or before-first date, so every prefill of an empty date logs a browser console error. Consider a 200 `null` body or a list-based lookup.
- [ ] **Amend #1146 cohort wording.** The parent spec addendum still names Run start as the candidate clock; `references/dashboard.md` and the recorded owner decision use producer `firstRecordedAt`.

## Lean QA human rollout

- [ ] Verify the six bot sources and code-engine behavior in Grok (#1089), using `docs/handoffs/lean-qa-grok-checklist.md`.
- [ ] Run the blind BCIN-152 / BCIN-9416 pilot against the accepted validation bars (#1092).
- [ ] Perform the human cutover and hold for at least two weeks and three real features (#1093).
- [ ] Obtain explicit deletion approval at retirement time before removing the old skills (#1094).

## Followups — diagnosis repair hardening (v0.18.0.9)

- [ ] **Bind legacy reverification retests to canonical sidecar checks.** Some `verification[]` retests are not represented in the unchanged QBT sidecar `checks[]`; decide the migration contract before treating them as completed checks.
- [ ] **Give code-less failed scenarios a stable report fallback.** A failed scenario without an admitted error code may lack a useful error label even though the failed status remains visible.

## Followups — WDIO POM reuse and architecture guard (v0.18.0.8)

- [ ] **Push the exact post-commit SHA that passed policy validation.** A concurrent local commit or amend between the symbolic `HEAD` check and `pushHead` can otherwise push bytes that were never checked.
- [ ] **Limit reusable page-object method discovery to exported owner methods.** Recursive definition scanning can currently admit a nested same-named function that callers cannot invoke on the page object.

## Followups — GitHub issue tracker recipes (v0.18.0.5)

- [ ] **Claim is still racy.** Two sessions can both `--add-assignee @me` on an unassigned child before either sees the other; sole-assignee is a check after the write, not a lock.

## Followups — jira-cli HTML evidence comments (v0.18.0.4)

- [ ] **Allowlist figure `layout` and status `style`.** Garbage values are escaped but Jira can drop the node.
- [ ] **Keep `panelHtml` composition-only.** It interpolates `innerHtml`; the JSON evidence path always passes escaped markup today.

## Followups — QBT BCIN-9446 improvement fixes (v0.18.0.2)

- [ ] **Skip `producer_expected_absent` on the live v3 path.** Partition lives in v2 `selectExecutionBatch` only; `runV3Execution` / `selectV3Runnable` still launch paired consumption after an expected-absent authoring pass.
- [ ] **Pass `priorProductAssertions` into Recovery Budget from dispatch.** `renderRecoveryBudgetBlock` is prompt-only and production builders never load prior `product_assertion` results.
- [ ] **Harvest usage sidecars with `O_NOFOLLOW`.** `harvestStagedUsage` uses plain `writeFile`; a planted symlink at the sidecar path can overwrite a file outside the run dir.
- [ ] **Match `depends_on` by exact producer id.** `startsWith(producerId)` can skip a consumer of `scenario-10` when the producer is `scenario-1`.

## Followups — Customer Defect Triage no-progress comments (v0.18.0.1)

- [ ] **Treat mixed invalid comment `created` timestamps as unknown.** A nonempty list currently keeps the max of parseable times; a newer unparsed comment can still look stale.
- [ ] **Measure hourly hydrate cost of the broad not-Done customer union.** Concurrency is 4 and every candidate is fully hydrated; confirm the hour still finishes.
- [ ] **Fail closed when Jira comment pages omit `total`.** Page-1-only inventories must not classify as a complete empty or complete stale list.

## Historical followups — Customer Defect Trends evidence experience (v0.18.0.0)

Trends retired on 2026-10-26; its entries below are historical. The mixed CQT/QPO
local-evidence followup remains with those owning workflows.

- [x] **Publish an explicit failed acquisition state.** A top-level Jira Feature,
  test-defect, or story query failure aborts ingest before a failed bundle receipt
  is published, so operators can still see the prior current bundle until the
  failed run is diagnosed.
- [ ] **Serialize release-bundle publication at the writer boundary.** The ingest
  caller is locked, but `publishReleaseBundle` itself still has a check/write race
  if a second caller is introduced.
- [ ] **Harden malformed release-bundle storage inputs.** Reject the version segment
  `.` and translate corrupt or unreadable on-disk bundle JSON into explicit failed
  availability instead of an HTTP request failure.
- [x] **Roll back introduction acceptance when projection refresh throws.** The
  accepted stamp, lineage history, and affected bundle state are restored when a
  downstream publication step returns an error in-process.
- [ ] **Add durable recovery for process interruption during introduction
  acceptance.** Persist a transaction journal or publish through one recoverable
  pointer so SIGKILL/power loss cannot leave a stamp, lineage revision, and release
  bundle at different revisions; verify with a subprocess interruption test.
- [x] **Fail closed when release inventory metadata is absent.** Metrics must not
  default a null or missing bundle read to `full-inventory`.
- [ ] **Triage excluded local evidence before any later landing.** The unshipped CQT
  Jira corpus and collector, QPO clarification evidence, frozen dashboard prototype,
  and ad-hoc customer-defect scratch/harvest files remain local. Decide whether to
  sanitize and publish them through their owning evidence gates or discard them;
  do not add them wholesale to a product release.
- [ ] **Recapture live 25.11/25.08 bundles with the v2 receipt contract.** Re-run
  the bounded source acquisition so every known-zero and populated Jira/GitHub
  query has a durable receipt, then complete the Stage 4–6 pilot packets without
  inferring historical applicability from later test runs.
- [ ] **Clarify the remaining proxy labels.** Name time-to-first-observed-escape as
  an observation proxy and distinguish released-change volume from Feature/PR
  capture counts in the metric definition and UI copy.
- [ ] **Keep background refresh state generation-safe.** A visibility-triggered
  refresh must not supersede a pending release load and leave stale loading or
  error status in the manager UI.

## Followups — QBT 9446 landing leftovers (v0.17.3.30)

- [x] **Persist classified scheduler wait on the v2 launch path.** `advancePreparedPool` now passes idle clocks into `advanceDispatchPool` and persists `parent_idle_after_spawn` (`e171627bc`).
- [ ] **Treat `invalidated-review-*` as a sibling of `runs/`.** Current scan only lists inside the run dir; the 9446 marker sits next to `runs/`.
- [ ] **Schema-2 `--resume` content_hash.** Stamping `instance_requirement` on `buildManifest` changes `content_hash`, so an in-flight schema-2 run frozen on 0.17.3.29 can throw stale-manifest on this tree. Legacy v1 is protected.
- [ ] **Consume-compat leftover-account when `artifact_ready.accountUsername` is null.** Missing consumer account is eligible (needed for freeze-time retained-live); leftover My Library risk remains if producer username is also missing.

## Followups — BCIN-9446 QBT run improvements (v0.17.3.29)

Plan: [`docs/plans/2026-09-11-qbt-9446-followups.md`](docs/plans/2026-09-11-qbt-9446-followups.md).

- [x] **Stamp producer identity onto live v3 `artifact_ready` / typed deps / projected units** so consume-compat and lane affinity run on real dispatches, not only injected tests. (`fix/qbt-9446-followups-s2`)
- [x] **Instrument scheduler wait reasons** for the 10h43m no-active-unit gap before changing lane fill or dropping authoring prerequisites. (`fix/qbt-9446-followups-s3`)
- [ ] **Matched performance pilot** (same scenarios, fixtures, build, accounts, required checks) before any cache or prompt-size savings claim. (Campaign/ops gate — not a stage in the plan.)
- [x] **Cross-run static-plan reuse** only behind a complete fingerprint; do not import the invalidated prior BCIN-9446 run. (`fix/qbt-9446-followups-s4`)
- [x] **QBT cost snapshot standalone `test-data/*.usage.json` rows** so admitted tables include those sidecars. (`fix/qbt-9446-followups-s1`)

## Followups — tec-l-1183620 inventory concision (v0.17.3.28)

- [ ] **Deep-scan seven BCIN-8337 reports with null GUIDs.** Live Library names are still the old prose (`Rank-shortcut grid`, …), so `--deep` must search those names, then write the 32-char id onto the renamed inventory rows: `RPT_ColMetricPositions`, `RPT_RowMetrics`, `RPT_RowMetricPositions`, `RPT_ColMetricMultiRowAttr`, `RPT_RankShortcutGrid`, `RPT_BCIN8337_MultiFormAttrGrid`, `RPT_BCIN8337_EmptyRowAxis`.
- [ ] **Dashboard/others user-folder concision.** 63 dashboards and leftover prompts/themes in `02_Users/bxu` and `02_Users/xuyin` were left in place.

Parked programs (do not copy items here):

- QPO frozen-evidence → [`docs/superpowers/plans/2026-08-11-qpo-golden-v1-unified-lane.md`](docs/superpowers/plans/2026-08-11-qpo-golden-v1-unified-lane.md)
- Knowledge Review Center → [`docs/handoffs/2026-08-10-knowledge-dashboard-inline-review-ui-corrected.md`](docs/handoffs/2026-08-10-knowledge-dashboard-inline-review-ui-corrected.md)

## Followups — QPO human-readable Iterates (v0.17.3.26)

Plan: [`docs/plans/2026-09-08-qpo-human-readable-iterates.md`](docs/plans/2026-09-08-qpo-human-readable-iterates.md).

- [ ] **Substring false positives on spine product-language.** `IMPLEMENTATION_TOKENS` (`hook`, `service`, …) match inside product words (`webhook`, `filter service`).
- [ ] **Concatenated / lowercase SetTemplate still parks.** `skipSetTemplate` and `settemplate` miss `\bSetTemplate\b`; camelCase without whitespace also passes.
- [ ] **v5 title after a SHA comment.** `stripV5DraftPreamble` only drops `Feature QA Plan (…)` when it is the first non-empty line.
- [ ] **XMind hides any bullet that starts with `Iterates:`.** A real action written that way is dropped; numbered `1. Iterates:` still emits.
- [ ] **`groupKeyFor` fallback when closing names are empty.** Distinct `affected_property` cores with label-only closings still share `question_id`.

## Followups — knowledge sync all-releases (v0.17.3.25)

- [ ] **Surface preview fallback.** `rewriteProposalBodyPath` clears `body_path` and keeps the short stub when the mirror file is missing or unreadable, with `fallback_reason: null`. Review Center can present that stub as publisher bytes.
- [ ] **Cap inlined mirror reads.** Preview `readFile` has no size bound; a large attachment or scratch file under `syncRoot` can inflate `/api/artifacts` and digest mapping.
- [ ] **Publish partition proposals.** `publishProposal` still rejects `../../../mirror/...` `body_path`. Dashboard preview and apply-feedback are not the same bytes path.
- [ ] **Staging partitions lack `manifest.json`.** After all-releases sync, summary/releases fail closed with `Incomplete release partition for cqt-feature-qa/25.04` because the manifest lives under the mirror, not the staging partition.

## Historical followups — Customer Defect Trends chart caps (v0.17.3.24)

Trends retired on 2026-10-26; these entries are historical.

- [ ] **Define over-cap trend rendering.** Keep the requested 75-ticket / 150-day axes while preserving visible, focusable evidence when future values exceed those caps.
- [ ] **Use cap-specific Y-axis ticks.** Replace rounded quarter labels (`19`, `38`, `56` / `38.0`, `113.0`) with intentional intervals while retaining exact top ticks of 75 and 150.

## Followups — QPO API-evidenced client journeys (v0.17.3.23)

- [ ] **Host token aliases.** Gate uses exact `Webstation` / `BIWeb`; resolver examples still say `WebStation`. Case/alias mismatch fail-opens.
- [ ] **Proof category.** Any in-scope client scenario currently clears the gap; prompts ask for Core Functional Flows, not extra EndToEnd.

## Followups — QPO Phase 7 double-generation (v0.17.3.22)

Plan: [`docs/plans/2026-09-07-qpo-phase7-double-generation.md`](docs/plans/2026-09-07-qpo-phase7-double-generation.md). Stage 3 ships on `fix/qpo-phase7-double-generation-s3`.

- [x] **Stage 2 — executable cores before v5-draft.** After ingest, unresolved in-scope claims re-open a non-empty workbook; unique source-closed cores append without asking.
- [x] **Stage 3 — covering join is a 5b gate.** Untyped `other_payload` is dropped from `renderExpected`; 5b accept cannot COMPLETE a draft that fails `joinCoverings`.

## Followups — CDA reproduced-env password (v0.17.3.20)

- [ ] **Duplicate env headers keep the first block.** A later `- Password: [REDACTED]` can still ship in the posted comment.
- [ ] **`--file` with a missing operand becomes `''`.** Outside-tree `customer-env` detection is skipped instead of failing preflight.
- [ ] **Jira wiki `}}` in a ticket password can break monospace wrapping.** Same injection surface as other comment fields.

## Followups — remaining `npm test` reds after #808 (v0.17.3.9)

Landed on `fix/npm-test-remaining-reds` (v0.17.3.11). Live `productionPromotion` against a dirty Documents `output/customer-defect-triage` (`<issueKey>/runs/` extras) still fails; the unit test uses a sealed 140-file copy.

- [x] **`runStageKnowledgeSave.test.mjs`.** Spawn checkout `runStage.mjs`; fixture copy lacked `qa-plan-orchestrator`.
- [x] **`realInventoryRegression.test.mjs`.** Rebuild pin 273 → 279 (committed shards were already byte-identical).
- [x] **`stageTrust/authority.test.mjs`.** Isolate production-promotion from live output dirt via sealed-tree fixture.
- [x] **`silentFailureInventory.test.mjs`.** Accept `coverage-contract/clarificationClosure.mjs:RETURN_NULL`.
- [x] **`qaPlanOrchestrator.test.mjs`.** Sync artifact-map phase-7 description with SKILL.md.

## Followups — customer-defect-analysis same-ticket identity (v0.17.3.14)

- [ ] **Inverted lock.primary still blesses TSE consumption.** `lockResolvesSplit` only requires the other surface on secondary; an operator can name consumption as primary.
- [ ] **Investigation result dual-claim.** Secondary-as-defect is skipped once the primary symptom substring is present.
- [ ] **Comments and email extracts are not clash corpora.** Surface/kind split ignores `commentsText` and email files.
- [ ] **`ticket/related-objects/` still counts as original contract evidence.** `isOriginalTicketLocator` excludes only `ticket/related/`.
- [ ] **Confirm prompt is SKILL grep only.** Publish does not fail-close on the actual `repro.md` question text.

## Followups — customer-defect-analysis complaint identity (v0.17.3.13)

- [ ] **Fingerprint ADF ordered lists and encoded documentIDs.** Numbered-step overlap still requires `1. ` lines; `documentID=` misses spaced/encoded/`＝` variants, so an unnamed sibling reconstruction can stay `original`.
- [ ] **Disk-verify identity locators.** Complaint-contract and reproduction-equivalence `ticket/` / `inhouse/` paths are not yet `assertLocalEvidence`'d.

## Followups — customer-defect-analysis investigation template (v0.17.3.12)

- [x] **Keep Investigation result aligned with ledger `changeStatus`.** Draft preflight now requires exactly one proven / suspected / not-a-proven-regression phrase matching `changeStatus`.
- [ ] **Reject empty H3 bodies and skip-rationale holes.** Heading-only contract still accepts blank sections and an In-house reproduction decision that implies a lab run occurred.
- [ ] **Anchor workflow-preflight heading matchers to H3.** Unanchored `#{2,3}` still treats leftover H2 ownership/mode headings as valid.

## Followups — customer-defect-analysis evidence workflow (v0.17.3.10)

- [ ] **Preserve useful benign runtime evidence while staying fail-closed.** Refine conservative sensitive-name detection so URLs and console messages containing words such as `authoring`, `bypass`, or `authentication` are not wholly redacted unless they carry a credential assignment.
- [ ] **Make percent-heavy evidence normalization linear.** Reuse decoding state or scan once so a legal 200 KB payload with many short `%HH` runs cannot take several seconds per captured field.
- [ ] **Canonicalize the workflow root once.** Prevent a symlinked `analysis/` directory from splitting findings/causation reads from Jira and intake provenance under a different lexical root.
- [ ] **Define non-ASCII inventory token semantics.** Do not let two unrelated Unicode keyword/name values both normalize to an empty token list and select the wrong reusable object.
- [ ] **Make individual scaffold copies crash-atomic.** A retry should repair a zero-byte destination left by interruption without overwriting a substantive operator-edited file.

## Followups — fix-tracker containment (v0.17.3.8)

- [ ] **Isolate candidate-local evidence failures.** A missing or malformed manifest, failed compare, or transient request for one retained build must produce a target diagnostic without discarding valid matches from other candidates.
- [ ] **Bound and retry external evidence requests.** Add request-level abort deadlines and transient retry policy for GitHub, Jenkins, and JFrog while keeping authentication failures fatal.
- [ ] **Retire cached targets when topology changes.** Preserve removed or renamed target history as non-gating evidence instead of carrying stale `required: true` into classification.
- [ ] **Serialize fix-tracker state writers.** Concurrent add/sweep processes must not share temporary names or lose registry and snapshot updates through read-modify-write races.
- [ ] **Expose dashboard refresh failures.** Handle non-OK, network, and malformed-JSON responses without unhandled rejections; retain prior data and show an operator-visible degraded state.

## Followups — QPO requirements clarification (v0.17.3.7)

- [ ] **Holdout trials 2/3 are paraphrased copies of trial 1.** Median-of-3 still runs; independent generative variance is not captured.
- [ ] **Recall contamination walk is `scripts/lib/clarification/` plus planner `inputs/`.** Case-insensitive `Last Updated` false-positives on generic “source last updated” in `evidenceStaleness.mjs`. E2 `rg` of full `scripts/lib/` is case-sensitive and clean.

## Followups — QPO requirements clarification (v0.17.3.6)

- [ ] **Browser `runStage --legacy-plan` vs `run.sh`.** Operator `run.sh --legacy-plan` exports `QA_CLARIFICATION_LEGACY=1`. Direct `runStage.mjs` parseArgs sets `opts.legacyPlan`, but consumption reads `env.legacyPlan` / `QA_CLARIFICATION_LEGACY`.
- [ ] **Eval `clarification_required_under_mode_off` echoes the case flag** rather than measuring that mode-off actually required the closure. RC-S5-04 still proves the fail-closed via `consumer_ok: false`.

## Followups — QPO requirements clarification (v0.17.3.5)

- [ ] **Present-but-unreadable `coverage_spine.json`.** `overlayLiveSpine` returns fallback `{}` with no throw; a missing spine can mint `{}` on disk, which Refine's absent-spine contract forbids.
- [ ] **`--reask-clarification` does not un-apply overlay.** `applyInScope` never removes `out-of-scope`; reopening an accepted N/A leaves the live spine stamped.
- [x] **Production `--refine` with no outstanding round proceeds with empty claims** when `TEST_SPAWN_OUTPUT_MODE` is unset. Stage 6 load-or-dispatch spawns `qa-clarification-analyzer`; existing Refine tests write `candidate_claims.json` as `[]`.
- [ ] **Refine recapture is a no-op** in `assembleRefinedPlan`; a routing miss is only halt-5 later in `runRefine`.
- [ ] **Crash after `ingest.json` before `decisions.json`.** The gate reloads decisions from disk and can re-ask closed items.
- [ ] **Missing `candidate_claims.json` publishes a vacuous closed proof.** Stage 4 keeps this so existing Phase 7/Refine tests still promote. Zero-question should be source-closed properties, not an absent analysis file. In-flight past `phase_clarification` with no claims file does not re-open halt 9.
- [ ] **Publication `claimsFromProposals` omits feature-type / legacy-reference context**, so implication-gated extras can drop out of the closure.
- [ ] **Refine halt 9 from `commitRefinedRound` does not clear the recapture sidecar.** Only `assembleRefinedPlanOrHalt` does.
- [ ] **Plan/sidecar/closure writes are sequential.** Kill after `qa_plan_final.md` can leave a plan without `qa_clarification_closure.json`.

## Followups — qa-wdio-author actionable plans (v0.17.3.0)

- [ ] **`--plan-feedback` after plan completed.** Guard allows the flag whenever `plan_digest` is set, including `plan.status === 'completed'`. `reopenTask` only resets analyze/plan, so a later `--approve-plan` can skip author/local/PR against the new contract.
- [ ] **Coverage map is one-way.** A `selected_case` row can name case IDs whose `source_requirement_ids` omit other mapped requirements. Promotion still passes.
- [ ] **QPO writes `qa_plan_final.md` then the sidecar.** Kill/ENOSPC after the plan write leaves a new plan beside a stale sidecar. WDIO now ignores stale optional metadata; producer emission remains two writes.
- [x] **v1 resume plus `--plan-feedback` injects `CONTRACT_SCHEMA_VERSION` (v2)** into the planner task. Historical contract versions now propagate to revision prompts; covered by `qaRunPrompt.test.mjs`.

## Followups — BCIN-9016 QPO improvement clusters (v0.17.2.1)

- [ ] **Grok `tools: []` capability lanes.** Pin is a doc/test grep; Node still emits `SPAWN_MANIFEST` for `qa-capability-summarizer` / `qa-capability-draft-resolver`. Unconstrained Grok children remain possible.
- [ ] **Feishu token 400 without `tenant_access_token` in the message** still classifies as `SEND_FAILURE`.
- [ ] **v5 all-zero `*.usage.json` fallback** estimates the sidecar JSON bytes, not the plan/brief artifact.
- [ ] **Promote `featureKeysConflict`** is a no-op unless both entries have a key; keyless drafts can still fuse into a keyed article.
- [ ] **phase2_5** is still unmapped in `buildStageFileMap`.

## Followups — QPO GitHub suspicion and defect refine (v0.17.2.0)

- [ ] **Single-flight `--refine` per runDir.** Two concurrent Refine (or generate+refine) can clobber second-resolution snapshots, recapture sidecars, and `qa_plan_final.md`.
- [ ] **Atomic recapture JSON.** Truncated `evidence_state_*.json` / recapture sidecar / key inventory crash-loop Refine (`readJson` throws; `haltFailedLook` never runs).
- [ ] **Sanitize GitHub cells in CIF / Automation / Feishu warn.** Unescaped `|` shifts columns; markdown/HTML in cells can poison tables and Lark `lark_md`.
- [ ] **Re-run Phase-1 traceability column contract on Refine recapture.** Shuffled headers still mint; empty CIF can promote.
- [ ] **Merged+unmet CIF after review complete.** `completeAction('review')` does not re-run `livePlanContract`; Phase 7 notify omits `block` rows.

## Followups — EKS Strategy license refresh (v0.17.1.30)

- [ ] **Fence the initial CR patch with `resourceVersion`.** Refuse to overwrite a license rotation that races between the initial CR read and mutation.
- [ ] **Verify rollback through the controller runtime Secret and every iServer mount.** Restoring only the CR fields and generation can leave workloads on bytes from the failed rotation.
- [ ] **Preserve operator-owned status across override and rollback.** Do not leave fabricated `RUNNING` fields or cleared `serviceStatuses` after an opt-in recovery attempt.
- [ ] **Bound and retry Kubernetes reads.** Add request timeouts and consume the configured retry budget on transient API, Secret, and pod-exec failures before rolling back.
- [ ] **Handle interrupted rotations and verify the source Secret.** SIGINT/SIGTERM must leave diagnosable state, and `--verify-only` must prove the content-addressed source Secret has the expected `license` bytes.

## Followups — customer-defect-triage ops (v0.17.1.28)

- [ ] **Retry Attention Teams when the webhook fails.** Failed `postAdaptiveCard` is not persisted; the next hour sees `needsAttention` already true and never resends.
- [ ] **Day-filter metric cards.** Processing/proposal grids honor `?date=`; Tickets processed / QE processing / AI proposals correct still count the live stock.
- [ ] **Processing-grid timestamps use min first / max last** when a comment and an Assign both exist.
- [ ] **Half-open summary windows.** Midnight events can appear on both adjacent days/quarters (`inWindow` is end-inclusive).

## Host ops after required-fixes merge

- [x] **After merge, check out `main` on the launchd checkout and reinstall wrappers.** Documents had uncommitted CDA WIP on `fix/cda-gated-workflow`; stashed as `cda-gated-workflow WIP before required-fixes pull`, checked out `main`, fast-forwarded to `16d9f39bb` (v0.17.1.15). `install-refresh.sh` exit 0 (2026-08-19 11:56). KeepAlive `com.qa-skills.customer-defect-triage` running pid 87526; http://127.0.0.1:4319/ → 200. Application Support wrapper has Stage 1 loud-fail (no `nodeRuntime.sh`) plus KeepAlive `last-projection.path` / kickstart. Pointer: `runtime/hours/run-2026-08-19T11-30/projection.json`.
- [ ] **`serve-live.mjs` still calls Jira `/myself` before listen.** KeepAlive can crash-loop for 10s intervals until network/Jira is up; stock `run.sh serve` listened from disk without that gate.

## Stage 1 — Customer defect triage live ops

- [x] **Pull `main` on the launchd checkout and restart `:4319`.** Documents checkout was already at `7592a1e66` (v0.17.1.12). Restarted `serve-live` on `run-2026-08-18T17-30` without a mid-hour ingest rebuild so the UUID fallback is live before items 4–5 land.
- [x] **Log a parse miss to the refresh `.log`, not only `.err`.** Wrapper now `log`s and echoes to stderr before `exit 1`.
- [x] **Fail loudly when launchd’s pinned Node is missing.** Missing `node` no longer sources `nodeRuntime.sh`; it checks v25.8.1, writes `.log`/`.err`, and exits 1.
- [x] **Carry End-of-day `summaryArchive` from the latest hour.** `readLatestSummaryArchive` walks `runtime/hours/*/projection.json` instead of pinned `run-2026-08-15T15`.
- [x] **Do not throw when mid-hour `runOnce` skips ingest.** Empty `captured` reuses the latest hour projection; a real ingest still fails closed on missing keys.
- [x] **Replay skipped `load`/`paint` after an in-flight assign ends.** `createViewRefresh` queues the latest query while Commenting and replays after busy clears; stale generations do not paint.
- [x] **Distinguish throw-after-Jira-write from a local 500.** 200/202 with unreadable body or a dropped POST is `tone: unknown` + reload; draft keeps the same `commandId`.

## Stage 2 — Customer defect analysis publish

- [x] **Accept the absolute `--file` path that `init` prints.** `assertSafeFilenames` rejects `isAbsolute`, so an agent that copies the printed workspace path cannot publish without `cd`.
- [x] **Keep Jira error bodies on failed attach/comment.** `curl … >/dev/null` drops `errorMessages` (permission, missing issue, wiki too large), so a 400 looks like a generic curl blip.
- [x] **Disambiguate colliding attachment basenames.** Wiki `!file|thumbnail!` uses basename only; two `--file`s that share a name collide on the ticket.

## Stage 3 — Dynamic-template-v5 leftovers

The replacement plan itself is done. The three `simplified` trust items below landed.

- [x] **`run.sh` simplified-arm stamp read.** Subprocess `runShSimplifiedArm.test.mjs` proves `generator: simplified` dispatches `phase_v5_analyze` (not phase3). Reader is `printTaskGeneratorStamp.mjs` (`readGeneratorStamp`); a failed read no longer swallows into comprehensive.
- [x] **4.5 / 5b / 7 consume a real v5-aliased draft.** Consume fixtures are `validPlan('v5-aliased-test-sha')` at the 4b alias / 4.5 / 5b paths, not Current QPO-shaped bodies.
- [x] **Clear `FQPO_GENERATOR_CLI` when the CLI omits `--generator`.** `run.sh` unsets the leftover CLI marker at process start; unstamped in-flight omit refuses instead of one-shot-stamping.

## Stage 4 — Small current-path bugs

- [x] **Load node before `qa_skills_main_repo_root` on a managed clone.** Bash delegates to `cli/resolveMainRoot.mjs` before `load_node_runtime`; a Grok session with node only via nvm can fail at `REPO_ROOT=`.
- [x] **Renamed copies whose folder name is not the recorded run id.** Rebase keys on `basename(runDir)`. A tree moved to `/tmp/inspect` whose traces still say `/runs/20260817T050707Z-24a6b8f8/` is a silent no-op.
- [x] **Stale `ci-batch-report` mention in `android-jobs-analyze`.** That skill's SKILL.md still tells operators they may have set up `ci-batch-report`; point at `jenkins` / env vars only.
- [x] **Instruction-layer lock-in.** The human-only contract test covers frontmatter + registries, not `CLAUDE.md`. Restoring “ALWAYS invoke qa-plan-orchestrator” would not fail CI.
- [x] **Codex implicit invocation.** `disable-model-invocation` is honored by Grok and Claude Code. If Codex still topic-matches campaign skills from `.agents/skills` descriptions, add a Codex-side deny (or unlink those campaigns from the Codex registry) rather than relying on the Claude flag.
- [x] **qa-summary phase1 `--post` is not idempotent on retry.** `runPhase1Post` rejects `task.phase1_step === 'feature_context_done'` and `orchestrate.sh` hard-aborts. Retry after success should short-circuit to `PHASE1_ALREADY_DONE` / exit 0. `skills/qa-summary/scripts/lib/planner-artifacts/phase1.mjs`.

## Stage 5 — Wiki / post-campaign landmines

- [x] **Close wiki compiler on generation-state resume.** After `markWikiPending` confines paths, resume should still call `relayPendingWikiCompile` when only `wiki_generation` is set (not just legacy `wiki_pending_*`).
- [x] **Do not rewrite invalid compile manifests as SPAWN_MANIFEST.** `relayOrThrowPending` currently turns validation/I/O failures into `OrchestratorSpawnSignal`.
- [x] **Close Phase 7 cost lifecycle on `runPhase.mjs` recovery.** BCIN-9122 wiki is compiled but the dashboard still shows Phase 7 `paused` (`cost+trace`) because recovery invoked `runPhase.mjs` directly and never wrote a cost `end`.
- [x] **Make a failed wiki compile retryable.** Terminal `failed`/`skipped` currently no-ops on `--resume` / `--force-wiki-compile`; recovering requires editing `run.json`.
- [x] **Keep the compile-skip stamp across runs.** Staging `rawDir` is per-run, so the next finalize of the same key has `no_stamp` and recompiles.

## Stage 6 — Triage scheduled-rollout gates

Plan-milestone ingest gates landed. The two open items below need a design decision, not a merge.

- [x] **Bound bulk Jira hydration and add rate-limit retry.** `fetchCompleteIssues` hydrates all distinct issue keys concurrently and does not retry Jira 429 responses. Add a concurrency policy plus `Retry-After` handling.
- [x] **Prune stale source records when a Jira issue leaves the active snapshot.** Publish from a complete staged key set so zero-mismatch evidence cannot retain an out-of-scope issue.
- [x] **Fence Jira search and hydration to one declared as-of snapshot.** Record a cutoff and reject or retry revisions that cross it so the roster represents one reproducible Jira view.
- [x] **Serialize source rebuild publication and use per-run temporary result files.** Concurrent rebuilds can append competing journal suffixes and share `.result.json.tmp`.
- [x] **Propagate operational generation-read failures.** Treat permissions and transient I/O errors as failures rather than ordinary replay mismatches.
- [ ] **Make excluded-project fixture accounting observe supplied inputs.** Define whether A3 counts rejected BCEN/BHDE fixture records or only emitted records, then add an excluded-input regression.
- [ ] **Strengthen local approval provenance.** Hash binding detects byte drift but does not authenticate the human identity in locally writable approval files.

## Stage 7 — QPO forward-only review

- [x] **Make dashboard artifact reads descriptor-confined.** Open artifacts with no-follow semantics and verify the opened descriptor remains below the resolved run root, so a concurrent local path swap cannot escape confinement between validation and read.
- [x] **Parse legacy migration verdicts only from explicit disposition sections.** Replace document-wide `- accept` / `- return phase5a` matching with the shared disposition parser.
- [x] **Preserve migration integrity errors during trace-attempt resolution.** Do not let `resolveTraceAttempt()` convert a typed legacy migration failure into attempt `1`.

## Followups — findings identity and BCED-5250 knowledge (v0.17.1.19)

- [ ] **Stage 8 still mismatches when unit mint and store backfill assign different `finding_id`s.** Fingerprint ignore of `synced_at`/`promoted_at` does not apply when both sides already have unequal explicit ids.
- [ ] **Split `consumption-view.md`.** Topic files are supposed to stay ~200 lines; this landing adds 658 lines to one file.

## Followups — run dashboard I/O and halt (v0.17.1.17)

- [ ] **Copy “prior” is not strictly earlier.** Dashboard copy exclusion treats any non-staging `out` as prior, so a later same-basename same-sha file can hide an earlier phase’s original from Outputs.
- [ ] **Attempt step line omits `halted`.** View-model `STEP_KEYS` includes `halted`; `attempt-detail.mjs` still prints only ok / failed / skipped.
- [ ] **Unreadable `trace.jsonl` still attributes wiki clones as `out`.** Capture WARNs on non-ENOENT reads but copy exclusion is off for that close.
- [ ] **`includes('/sources/')` matches any checkout named `sources`.** Staging detection should be path-prefix from the run root, not a substring.
- [ ] **`HALT_COLLAPSE_UNCONFIRMED` can append `asked` after an `answered` stamp.** Phase 2.5 stamps routing then may halt on collapse; the chain should stay asked-then-answered.

## Followups — QBT Lifetime filtering (v0.17.1.22)

- [ ] **Make Product Defects store replacement atomic.** `writeDefects` writes `product_defects.jsonl` directly; a crash, ENOSPC, or partial write can leave malformed survivor state that the reader skips. Write a sibling temporary file, fsync as appropriate, then rename.
- [ ] **Evaluate status/channel constraints for future Lifetime allowlist revisions.** The resolved C3 contract deliberately uses substring rules, so a matching real 4xx/5xx can be suppressed. Preserve the shipped twelve-rule contract until replacement signatures have reviewed evidence and regression coverage.

## Followups — QBT pool ownership and account reservations (v0.17.1.23)

- [ ] **Bind object usage accounting to the booked generation path.** Canonical object usage fallbacks can attribute tokens to the wrong attempt after a delayed writer.
- [ ] **Give standalone file creators durable generation ownership.** Presence-only target reuse cannot prove that a late standalone child did not author the observed file.
- [ ] **Make pool exhaustion publication crash-atomic.** A crash between terminal observation and exhaustion persistence can require operator recovery.
- [ ] **Serialize concurrent stage-dispatch ledger writers.** Multiple controllers can still race while appending or replacing the shared stage dispatch projection.
- [ ] **Broaden blocked-status compatibility deliberately.** The stricter managed lifecycle currently recognizes only the canonical blocked shapes covered by the generation-fence contract.
- [ ] **Define Unicode normalization for reserved account aliases.** Current distinct-account validation uses the stored username spelling and does not collapse visually equivalent Unicode forms.

## Followups — QBT executor and termination lifecycle (v0.17.1.24)

- [ ] **Expire dead foreign-host and reused-PID named-lock holders.** Shared-filesystem runs currently require manual recovery when a foreign hostname remains encoded in a stale gate; add an age/lease rule without permitting live-holder theft.
- [ ] **Recover cleanly when named-lock tombstone stamping fails.** EIO/ENOSPC after stale-gate rename must not leave a current-PID tombstone that blocks this process until exit.
- [ ] **Make commit-lock release failures observable and recoverable.** A failed replacement restore must not be reduced to a warning while the canonical lock is absent or stranded under a release tombstone.
- [ ] **Bound production Playwright subprocesses.** Lane recovery and Playwright CLI execution must time out so a hung child cannot hold dispatch advancement indefinitely.
- [ ] **Reject malformed staged screenshot basenames explicitly.** A typo must not produce a successful commit with zero copied evidence and dangling canonical citations.
- [ ] **Bound named-lock restore waits.** A replacement gate appearing during restore must remain subject to the caller's acquisition deadline.
- [ ] **Treat transient commit-lock holder reads as indeterminate.** EACCES/EIO or a short read must not be interpreted as corrupt proof that permits unlinking a live holder.
- [ ] **Repair or atomically frame partial event-journal tails.** A crash or ENOSPC during append must not let the next recovery marker concatenate onto and disappear with a malformed JSONL fragment.

## Followups — QBT proven absence and knowledge visibility (v0.17.1.25)

- [ ] **Bound capture-evidence fan-in.** Limit matching artifact count, per-file and aggregate bytes, and read concurrency so a runaway executor cannot exhaust descriptors or memory while committing instrumentation evidence.
- [ ] **Allocate capture artifact identities atomically.** Replace unlocked sequence read/increment/write with exclusive-create or collision-resistant names so concurrent finding captures cannot overwrite one another.
- [ ] **Clear stale mixed-unit projection sidecars.** A same-generation rebuild without a proven-absence projection must atomically remove an older sidecar so commit cannot reapply a dropped check that was not dispatched.
- [x] **Preserve force-promotion history when the prior sync report is unreadable.** Permissions, transient I/O, and parse failures now fail closed before repository or report writes; only a missing report starts with empty history.
- [ ] **Quarantine corrupt known-absence registries before reset.** The shipped missing/corrupt compatibility read returns an empty registry; preserve damaged bytes before a later proof atomically replaces the file so prior evidence remains diagnosable.
- [ ] **Correlate proven Pause absence to the exact failing check.** A mixed scenario with a generic `UI_CONTROL_ABSENT` error must not prove Pause absent when another control was the one missing; carry a structured check or matrix-edge identity into the proof.
- [ ] **Reconcile absence proofs against terminal lifecycle state.** If registry publication succeeds but terminal append fails, resume must not trust the orphan proof until its proving unit has a matching terminal event and canonical digest.
- [ ] **Validate prior sync-report structure before reuse.** Reject malformed `force_promoted` entries, invalid closed classes or destinations, negative counts, and non-ID reason lists even when the report is valid JSON.
- [ ] **Expose unreadable capture artifacts as instrumentation evidence.** Missing pairs remain non-fatal, but permission, parse, and partial-read failures should be distinguishable from “no capture evidence” without changing the scenario verdict.

## Followups — QA Summary PR discovery (v0.17.1.22)

- [ ] **Fail feature-context collection when Jira/GitHub dependency access or PR-state resolution is incomplete.** A collector must not turn authentication, rate-limit, or network failures into an authoritative empty `feature_prs.json`.
- [ ] **Warn when hierarchy output is non-empty but unparsable.** An exit-zero Jira response with an unexpected format currently becomes an empty hierarchy result.
- [ ] **Persist hierarchy-discovery degradation for approval review.** A Jira hierarchy failure warns and falls back to native subtasks, but the run can still reach approval without a durable incomplete-evidence marker.
- [ ] **Define a fair 50-child cap across native and hierarchy sources.** Fifty native subtasks can consume the cap before any hierarchy-discovered Story or Task is retained.

## Followups — CDA Jira comment contract (v0.17.1.25)

- [ ] **Inspect hunt title filter.** `gh search prs "<defect-key>"` then keep `^ISSUE-KEY[;:]` drops introducing PRs titled with US/story keys (BCIN-9684 / mojojs#2381). Blame remains the fallback; consider matching story keys from Jira Integration comments too.

## Followups — qa-wdio-author generic-v2 (v0.17.1.26)

- [ ] **`gh pr edit` on PR reuse is allowFail.** `openPullRequest` can stamp pr completed while the GitHub body stays stale if edit fails or the worktree is not on `identity.head`.
- [ ] **Concurrent `--resume` / `--supersede-run` has no worktree lock.** Two processes can interleave `task.json` / git / Jenkins on the shared `QA_WDIO_WORKTREE`.
- [ ] **Jenkins poll has no deadline.** `confirmCiRun` `spawnSync` + `for (;;)` can hang if `jenkins.mjs` never returns a terminal result.
- [ ] **Author TC presence is substring.** `evaluateAuthorCompletion` uses `specText.includes(id)`, so `TC81200_1` matches `TC81200_10`.
- [ ] **Production `confirmAuthor` still defaults `checksOk: true`.** Real WDIO lint is deferred; the close gate does not run it.

## Followups — local knowledge capture (v0.18.0.11)

- [ ] **Do not treat the captured BCIN-9446 case 06 WDIO command as a gate.** The stored script ends with `exit 0`, so a product failure can look green and the recorded exit code can be corrupted.

## Followups — qa-wdio-author proving run (v0.17.1.24)

- [ ] **Jenkinsfile `properties {}` resets stored ConfigFile** after the pipeline starts. Skill still does not pass ConfigFile; operator must restore `ItemInfo_Description.config.xml` before `--ci-job` and before any retrigger. Documented in `references/proving-run-blockers.md`.
- [ ] **One default `QA_WDIO_WORKTREE` per WDIO branch.** Two proving runs on the same tracer will stomp the worktree and Library objects.
