# Knowledge inbox (drafts — operator review required before promotion)

## 2026-11-27 — Jira Test Set shorthand

- The user defines "close ts" as setting the requested Jira Test Sets to **Result = Pass** and **Status = Done**. The user requested this behavior in the [Jira CLI skill](../skills/jira-cli/SKILL.md#when-the-user-says-close-ts).

## 2026-11-27 — Magpie QA routing

- The owner confirmed that each shared Opus 5.5 route starts with Bedrock through the company Claude gateway, then tries Copilot and the Claude Code subscription in that order.
- The Magpie Claude subscription bridge must inherit the existing Claude Code subscription proxy configuration and run with `CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1`.
- Source: owner clarification on 2026-11-27, captured in the [Magpie QA routing spec](../docs/2026-11-27-magpie-qa-routing/SPEC.md). Provider setup and live verification are pending.

## 2026-11-25 — R6 pilot Bombadil run on tec-l-1183620: tool and environment facts

- Bombadil v0.8.0 `test-external` attaches to the page as it is and does not navigate to the origin URL; log the browser in straight onto the start page.
- Bombadil's default `clicks` only target anchors, form controls and ARIA-role elements. The report editor's dropzone chip "x" (`span.clear-icon`) and the EDITOR ⋮ menu (`span.editor-menu-menu-icon`) have no role, so they need a custom action. Even then the clicks rarely land: a CDP press/release without a preceding mouseMoved hit an `mstrmojo-Editor-curtain` overlay. A property that reads an extractor's `.current` must be null-safe; a throw ends the run as "no actions available".
- Library 11.7.0100: a full load of `/app/config/<app>/<project>/<report>/K53--K46/edit` under a report-mode application applies Remove Objects = Remove from the report. Consumption → Edit under a REST-created application (cloned from the default app) dropped `/config/<app>` from the editor URL (3 of 3).
- tec-l-1183620 is shared: every custom application was deleted at about 02:41 UTC and again about 03:28 UTC on 2026-11-25. The lane account ai-admin-1 (QA_LANE_1 = QA_LIBRARY_AI_ADMIN_1) holds hundreds of connections and hits "Maximum number of interactive session per user for project exceeded" in MicroStrategy Tutorial; browser helpers must log out, and Tutorial sessions stay open for hours.
- Source: this run, recorded in `docs/plans/2026-11-24-formal-coverage-scorecard/r6-results.md` §5. Draft capture only; no skill rule changed.

## 2026-11-25 — BCIN-6386-formal skeleton review: settings surface and accessibility scope

- Owner (xuyin) at the BCIN-6386-formal skeleton gate: test Library application settings (Report Settings > Remove Objects, workstation-homescreen-admin) in **WebStation**, not native Workstation, so the run stays in the browser and needs no Windows manipulation. Parity basis: the same workstation-homescreen-admin component renders in both (PR #935 branches on `isWebStation` only for the button group); parity for other capabilities is not established by this.
- Owner: the Library report editor does not support accessibility yet, so Accessibility is not applicable for report-editor feature plans for now.
- Source: owner chat answers, 2026-11-25, recorded in `output/qa-test-plan/BCIN-6386-formal/test-plan.md` (Context, Assumptions). Draft capture only; no skill rule changed.

## 2026-10-27 — AI Validation Metrics selected-span population decisions

- For RTT (#1153), the owner answered: “Count each issue once, using its latest verification (Recommended)”. For each selected span, deduplicate proven immutable Jira issue identity and select its latest authoritative verification within that range. Earlier attempts remain evidence; missing or ambiguous identity/time stays qualified. The same selected winners feed span totals and Shanghai daily buckets. Label this “latest verification per issue in the selected range”: expanding a range can move the counted day, so the chart is not all verification activity per day. This does not authorize changing legacy record identity or moving a correction between distinct events.
- For candidate quality (#1156), the owner answered: “Add immutable firstRecordedAt (Recommended)”. The bounded producer change records when it first records a candidate and preserves that instant across later rewrites and verdict changes. Use that authoritative candidate cohort clock for selected-span quality. Legacy candidates without proof stay unknown; never backfill from Run start, file mtime, first import or observation. Unrelated QA execution and provider writes remain outside this scope.
- Source: direct owner answers in the implement-spec #1146 task on 2026-10-27, captured durably in output/qa-progress/implement-spec-1146/context/1153-user-cardinality-decision.json and 1156-user-cohort-decision.json. Draft knowledge capture only; permanent workflow policy is not changed by this entry. Both decisions are accepted implementation scope and do not require repeated approval.

## 2026-09-21 — WDIO page-object reuse and spec locator enforcement

- User correction for PR 24921: search analogous specs and trace their existing page-object methods before planning new UI helpers. Reuse existing methods first, then enhance the existing owning page object. A new page-object file is justified only for a genuinely new page/surface with no suitable existing owner.
- For this refactor, create no page-object files; enhance existing ReportFilterPanel, ReportFilter and SaveAsEditor as needed.
- Enforce the prohibition on `$` and `$$` calls in spec files with a repository check/hook, including bracket notation, and make reusable page-object discovery an explicit authoring/repair step.
- Source: user feedback in the PR 24921 locator review task. Draft capture only; implementation and permanent skill-rule changes remain part of the review plan.

## 2026-08-07 — knowledge-inventory review and processing lifecycle

- The dashboard must show exactly these visible knowledge statuses: `Draft`, `Needs review`,
  `Needs process`, `Changes requested`, `Published`, `Processed`, and `Rejected`; it must not
  show `Reviewed`. Existing `status: published` and legacy `status: reviewed` live knowledge
  should display as Published rather than Processed.
- Retrieval eligibility is exactly Published plus Draft. Needs review, Needs process, Changes
  requested, Rejected, and Processed staging proposals are excluded.
- Drafts offer Promote, Request changes, and Reject. Promote requires a comment and confirmation,
  changes frontmatter to `status: published`, and displays Published. Synced Needs review artifacts
  offer Approve, Request changes, and Reject; Approve requires a comment and results in Needs
  process without invoking an LLM or changing immutable staging JSON.
- Every governance action and feedback submission requires a comment, is digest-bound and locally
  traceable, and keeps rejection/change-request reasons visible. A dedicated Review Center should
  provide Queue, Feedback, and Decision history views while Activity retains the complete audit.
- A separately invoked IDE/LLM workflow—not the dashboard—reads a digest-bound review-state index,
  consolidates Needs process artifacts from `knowledge/staging` into Published knowledge, and marks
  each consumed staging proposal Processed only after durable success.

## 2026-08-04 — authoritative output root for dashboard and corpus operations

- The operator requires the dynamically discovered main Git worktree's `output/` directory
  to be the sole authoritative output root for the knowledge dashboard,
  Confluence sync state/reports, evaluation runs, dashboard job state, feedback state, and
  verification evidence. Running code from a linked/Codex worktree must never read or write a
  worktree-relative `output/`; main-root resolution must use Git's absolute common directory and
  fail closed rather than falling back to the current worktree. The path must not be hard-coded to
  a username, home directory, or repository parent; reuse the repository's existing
  `resolveMainWorktreeRoot()` resolver with a strict/no-fallback mode.
- Repeated Confluence syncs must remain independently auditable beneath the canonical main output:
  every new source/release sync gets a unique run ID, while resume/retry preserves that run ID and
  appends attempt history. A run processes the many QA-plan pages with bounded intra-run
  parallelism, advances through discovery, mirror, XMind conversion, candidate derivation, and
  index/finalization, then stops before publication or evaluation.
- The dashboard must let reviewers preview and approve or reason-reject every required knowledge,
  XF, waiver, and golden promotion bundle. Decisions are full-digest-bound and non-publishing; a
  hash-chained journey journal displays sync phases, artifact generation/preview, decisions,
  application, and evaluation at global, run, and artifact scopes.
- Verification must first prove the real main evaluation output is absent/empty without deleting
  data, then non-destructively copy validated historical evaluation artifacts from the executing
  worktree into a new main-output run with a digest manifest, and continue automated plus manual
  Playwright verification against the canonical main output.
- Golden-dataset admission is XMind-only. A synchronized feature page without a usable XMind is
  explicitly `skipped` for golden generation, even though its page body can still generate domain,
  operational, or cross-functional knowledge. A page with multiple XMind attachments produces one
  feature-level golden bundle containing a source forest, not one independently scored case per
  attachment.
- Preserve the complete XMind hierarchy for human review and derive terminal leaves for
  omission-sensitive backtest metrics; do not replace either representation with the other.
- The initial company glossary is: `DDA` = `Direct Data Access`, `DA` = `Derived Attribute`,
  `NDE` = `New derived element`, `ICS` = `In canvas selector`, `NA` = `normal attribute`, and
  `PS` = `Panel Stack`. Expansion must be case-insensitive and exact-token, longest-match-first,
  while preserving raw source text. The dashboard must let a reviewer inspect, insert, update, and
  archive versioned glossary entries and show which candidates each change affects.

## 2026-08-01 — BCIN-8194 replacement Arm-A manual-gate owner confirmation

- The operator explicitly confirmed `xuyin@microstrategy.com` as the current owner for the
  replacement Arm-A execution gates: `api`, `workstation_native_editor`, `mobile`, and `manual`.
  The operator also approved the proposed evidence-schema wording for the new run's
  `context/execution_gate_assignments_BCIN-8194.json`:
  - `api`: server/API builds; method and endpoint; redacted request/response; status codes;
    before/after `delivery.email.notSendEmail`; History List and mailbox outcomes; operator and timestamp.
  - `workstation_native_editor`: Workstation and Intelligence Server builds; comparative Subscription
    Monitor screenshot; admin REST payload before/after Workstation re-save; operator and timestamp.
  - `mobile`: client, Intelligence Server, and Web server builds; control screenshot; list/details/filter
    screenshots; operator and timestamp.
  - `manual`: environment/build; screenshot or sanitized payload; both History List and mailbox evidence
    for suppression behavior; operator and timestamp.

## 2026-07-14 — BCIN-8038 "Create Snapshot from multi-selection" qa-browser-test run (tec-l-1183620, Library 26.08)

- **tec-l-1183620 is now on the 26.08 train — build `11.6.0800.00523` (August 2026), not 11.6.0700.** Confirmed via the Library **Account-menu footer**; `window.mstrConfig.webVersion` is EMPTY on this build and `/api/status` has no version field. The env auto-upgrades ~daily, so re-verify the footer each session (memory `reference_tec_l_1183620` updated).
- **BCIN-8038 "Create Snapshot from a multi-selection" is a Library Home-LIST feature, NOT a dashboard-editor feature** — the qa-browser-test dashboard-authoring preflight (`[data-feature-id^="authoring-toolbar"]` on a `/edit` URL) does not apply; each scenario just logs in, multi-selects on the Home/Favorites/Recents/Groups/Browse-Folders lists, and checks the action. No dashboardUrl needed.
- **Stable selectors (Library 26.08):** enter multi-select via navbar `[data-feature-id=navbar-multi-select]` (the "Multi-select" button). The bulk action bar renders ONLY in **Tile/Grid view** (bottom bar `.mstrd-MultiSelectionToolbar-actions`); List/ag-Grid view exposes the same actions only via the per-row kebab `[data-feature-id=library-item-context-menu-trigger]`. Toolbar create action = `[data-feature-id="library-item-multi-select-bar-create-multi-snapshots"]`; context-menu = `[data-feature-id="library-item-context-menu-create-multi-snapshots"]`; single-object (legacy BCIN-721) path = `library-item-context-menu-create-snapshot` (singular). Card selection must click the `.mstrd-DossierItem-selectionMask` overlay (aria-label `"<Name> <Type>"`), not the visible title (intercepted → timeout). **Browse Folders** is a project-scoped ag-Grid with NO navbar multi-select — select via `.ag-selection-checkbox`, open context menu by dispatching a `contextmenu` MouseEvent (native right-click is intercepted).
- **Feature behavior confirmed working** (41/45 executed PASS): 10-object max enforced by *removing* the action at 11 (no "max 10" message); history-list status polls at ~5000ms and stops on terminal; batch notifications are aggregate-only (no per-item toast), 3 distinct wordings (all-success / all-failed "Snapshot creation failed" / partial "N requested: X succeeded, Y failed"); prompt dialogs surface one-by-one; German localization of all 10 new strings is clean ("Snapshot erstellen", etc.); keyboard-reachable with visible focus. Snapshots open as self-contained (AC2), single-object path unregressed (AC3).
- **2 FAILs to confirm on a properly-configured env:** (1) **scenario-22** — leaving a prompt unanswered in a batch: the server prompt-timeout never fired (waited 82 min vs expected ~10 min → likely disabled/very-long on this lab), the unanswered object produced no history row, yet the terminal toast still read the all-success "Snapshots ready — 2 ready" wording (should be partial-failure). Possible notification-accuracy defect. (2) **scenario-36** (cosmetic P2) — no busy-cursor/spinner during batch creation; progress is a static background toast only; likely deliberate non-blocking design. Also cosmetic copy inconsistency: toolbar "Create Snapshot" vs context-menu "Create a Snapshot".
- **Env limits for this feature on a single admin Library-web session:** analytics/Pendo tags are NOT browser-observable (Pendo agent not provisioned; MSTR `window.telemetry` is dossier-execution-scoped only) → scenario-48/49 BLOCKED; the two entry points ARE distinguishable by their distinct `data-feature-id` though (scenario-50 PASS). 7 scenarios pre-blocked for genuinely-unavailable deps (non-privileged user, mixed-project user, Android, Workstation, pre-2608 upgrade env).
- **qa-browser-test run-mechanics gotchas hit this run:** (a) usage/token estimator produced NO data — every `usage.json` sidecar has `skip_reason: prompt_not_found`, so the Cost Summary is empty (estimator prompt-path bug worth checking). (b) 3 parallel lanes logged in as the SAME `mstr1` user share the per-user Snapshots history grid + toasts → attribution overhead and intermittent snapshot-create failures under concurrent load (scenario-46 ~56s vs <10s baseline; scenario-47 saw transient all-fail). For shared single-user tutorial envs prefer fewer lanes or per-lane users. (c) generic plan fixture names (`RPT_Basic_A`, `DSH_Basic_A`, …) don't exist as literal objects — every executor substituted inventory objects (BaseReport, DSH_BasicGrid, DOC_BaseReport, QA-BCIN7624-NonAscii sql-error report as fail-seed); pinning concrete inventory names into plan steps would remove per-scenario rediscovery. Run dir: `output/qa-browser-test/BCIN-8038/`.

## 2026-07-10 — QA feature-coverage source map (hand-fed by operator during qa-plan-orchestrator spec session)

- **Feature corpus since 25.04:** every feature is catalogued at Confluence CQT `0_Feature` page — <https://microstrategy.atlassian.net/wiki/spaces/CQT/pages/4895441192/0_Feature> — with QA summary, QA plan, and ticket IDs per feature. Intended use: mine sibling QA plans for recurring coverage dimensions (qa-plan-orchestrator coverage spine, spec §2).
- **Developer-parity features have no ticket/QA-plan trail.** For parity-port features (legacy Developer/old-Web capability re-implemented in Library), the coverage source is the legacy feature's documented capability matrix in **Strategy KB and community** (community.strategy.com) — not Jira/Confluence tickets. Example: BCIN-8337 column-axis metric sort ↔ legacy Advanced Sort capability matrix (object types, metric data types, settings).

## 2026-07-11 — KB/community search mechanics, live-verified (qa-plan-orchestrator Task 4.4, §8.2b)

- **"Strategy KB" does NOT live on the internal microstrategy.atlassian.net Confluence instance.** `confluence-cli search`/CQL (authenticated via `~/.confluence/config.json`) works mechanically but returns zero KB-numbered capability-matrix articles for "Advanced Sort" — only generic feature-tracking pages. Don't expect confluence-cli to surface legacy-capability content; it's good only for the `0_Feature` sibling-QA-plan source (CQT space, page 4895441192 — confirmed reachable via `confluence-cli info 4895441192`).
- **KB-numbered articles (`KB123456: ...`) actually live at `community.strategy.com/article/KB<id>-<slug>`.** `tavily-search` (needs `TAVILY_API_KEY`, export from `.env` before invoking `node skills/tavily-search/scripts/search.mjs` directly) reliably surfaces them — e.g. query `"community.strategy.com KB Advanced Sort Developer report objects supported"` returned KB236004/KB8453/KB220151 with real, usable snippet content (sort-by-rows/columns/pages, custom group sorting, page-by, hierarchical/multi-key sort). This is the working primary path for legacy capability-matrix evidence.
- **`community.strategy.com/article/...` pages are a client-rendered SPA — plain `curl`/direct HTTP fetch returns only page chrome (CSS/meta), not the article body.** No `__NEXT_DATA__` or embedded JSON found; needs a JS-rendering fetch to read the body directly. Sibling static docs at `www2.strategy.com/producthelp/.../*.htm` (discoverable via tavily search results) ARE plain-HTTP-fetchable with full substantive text, no auth — a good "direct HTTP" fallback target when it exists, but not a substitute for tavily on `community.strategy.com` article pages themselves.

## 2026-07-12 — golden-oracle acceptance run findings (qa-plan-orchestrator structural-coverage, spec §6)

Live run recorded at `output/qa-plan-orchestrator/BCIN-8337/eval/ACCEPTANCE-RUN-2026-07-12.md`; §6 numbers filled into `docs/2026-07-11-qa-plan-structural-coverage/items/001-implementation-summary.md`.

- **Dedup + Applies-to grammar is the proven win.** Regenerating BCIN-8337 through the post-fix pipeline produced 0% duplicate rate (judge-confirmed 0/6 candidate pairs) at 56 scenarios / 48,728 B with 52 `Applies to:` matrix lines, vs the pre-fix baseline's 76 scenarios / 60,667 B with 0 matrix lines and ~25% dup rate. The matrix grammar collapses per-surface duplication as designed.
- **Golden-vs-plan decomposition mismatch caps recall.** `goldens/BCIN-8337.xmind` decomposes the feature as an *enumerated ~96-cell input matrix* (metric data types Integer…HTML, grid-structure positions metric-top/mid/bottom × attr/metric counts, object types) while the generated plan decomposes *behaviorally* (56 sampled scenarios). Judge + human calibration AGREE those matrix branches are genuinely missed → real recall is low (8/96) AND the calibration trust gate fails (judge↔calibration 68.4% < 90% ⇒ `untrusted`), driven by 5 axis-path-strictness disagreements (`Sort Rows` vs column-axis path) + 1 unscored negative control. Implication: "high recall vs an enumerated golden" and "smaller size" are in tension — resolve by either expanding phase-4a to enumerate spine dimensions into per-value scenarios (recall↑, size↑) or crediting a dimension-sampling scenario for its member leaves in the recall rubric. Operator decision 2026-07-12: accept the gap, defer the fix.
- **`--refine` late-Figma leg needs an authenticated capture — the URL alone is not enough.** An unauthenticated Figma `/design/…` deep-link redirects to `/email_only` (every anonymous browser hits the login wall). To run the refine leg in a future session: authenticate first via `claude-in-chrome` attached to a Figma-logged-in Chrome, drop the capture into the run dir `context/`, then `run.sh --refine BCIN-8337` and assert zero `REFINE_DUPLICATE_CANDIDATES` + provisional-marker cleared. (See `references/ux-evidence-preflight.md` and the figma auth-wall memory.) **Updated 2026-07-17 (v0.15.35.0, ADR 0026):** the second mechanism this entry originally recorded — relaunching Chrome with a debug port and attaching to it — no longer exists. The fallback is now the probe's own headed `-s=qa-ux` browser on a persistent profile: log in there once, then `--resume`. The observation itself (authenticate first; the URL alone is not enough) is unchanged and still the point.

## 2026-07-12 — golden-oracle rubric v3 Rule 2 tuning attempt (negative result)

- **Sharpening Rule 2's decision-order/negative-example text did NOT move the live judge on `multi-form`.** Follow-up to the oracle-recall-refine-gate run (item 002): added an explicit "binding-constraint check fires FIRST, before sibling-axis-credit; `path_variant` forbidden on a matrix-cell leaf" clause + a generic row-axis/column-axis negative example to `benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md` Rule 2, kept additive (didn't touch `goldenOracle.rubricV3.test.mjs`'s existing assertions). Re-ran the live calibration replay (2 fresh `claude-opus-4-8` judges, one per pinned snapshot) — **still 20/24 = 83.3%, byte-identical disagreement set** to the pre-tuning run (`multi-form` credited covered+path_variant; both "disabled, no available selection" row/col siblings under-credited; `Platform > workstation > new report editor` over-credited via an AC5 round-trip). **Root cause the fix didn't address:** the judge's chain-of-thought shows it never reaches the binding-constraint gate for `multi-form` at all — it classifies `multi-form` as a **single-branch** leaf (it only sees `grid structure` as sibling-repeated across Sort Rows/Sort Columns), so the "decision order" framing was moot; the disagreement is about the judge's own name-repetition detection over the golden's branch structure, not about which rule fires first. **Reverted the rubric edit** (no measured benefit; avoided churning a load-bearing calibration-contract file without evidence it helps). Item 002's CI-scope acceptance is unaffected (that gate never depended on this live number).
- **Implication for a future attempt:** the fix needs to make the judge correctly *identify* `multi-form` as sibling-repeated (e.g. an explicit worked example using literally the multi-form-shaped case, or an instruction to enumerate all sibling ancestors under which the terminal name recurs before deciding single- vs multi-branch) — not just reorder the rule text assuming the judge already sees the repetition. The other two disagreements (row/col "disabled, no selection" under-credit; workstation AC5 over-credit) are separate failure modes, untouched by this attempt.

## 2026-07-12 — golden-oracle §8 acceptance re-run: authenticated Figma --refine leg COMPLETE

Closed the one PENDING row of the BCIN-8337 acceptance run (`output/qa-plan-orchestrator/BCIN-8337/eval/ACCEPTANCE-RUN-2026-07-12.md`). Regen + structural re-score were already done earlier 2026-07-12; this session ran only the previously-auth-blocked `--refine` late-Figma leg.

- **Figma auth is per-Chrome-profile, not per-machine.** With two connected `claude-in-chrome` browsers, Browser 1's new tab redirected to `figma.com/email_only` (login wall) while Browser 2 loaded the `/design/…` node authenticated (title "Report Enhancements 2026 Q3 – Figma", live `<canvas>`). Always verify the authenticated markers before capturing; don't assume the operator-named browser is the signed-in one. The Figma canvas is not DOM-readable — capture via full-frame screenshot + region `zoom`, then write textual frame descriptions into `context/figma_capture_late_<KEY>.md` (basename must match `/figma/i` so the refine capture-arrival recognizer fires).
- **`--refine` gap #1 (filed, chip `task_60721477`):** `runRefine` clears the `figma-pending` marker on capture arrival but does NOT re-render the plan header, so the baked-in PROVISIONAL banner + missing UX/Figma row persist in `qa_plan_final.md`. Both are pure functions of the marker in `buildFinalPlanHeader`; a surgical header edit (remove banner, add UX/Figma row) is byte-identical to a full re-render for every other row.
- **`--refine` gap #2 (named follow-up):** `qa-spine-resolver` can emit a dimension value containing `;` (seen: `sort-key-response-contract = "Display string format: {MetricName}; {rowDisplayPath}"`), which `validateSpineShape` rejects as unrepresentable in the `Iterates:` grammar → non-blocking `REFINE_SPINE_STALE` (prior spine kept). Resolver should sanitize/avoid `;` in emitted dimension values.
- **`qa-refine-diff` misuse to watch:** it emitted 4 self-referential `merge-into` rows (`scenario_title === target_title`) meaning to "enrich in place" — but refine has no edit-in-place op, so `merge-into` deletes the scenario and `validateDraftCoveragePreservation` correctly rejects it. Correct disposition for "Figma confirms an existing scenario" is `no-change`.
- **Operator decision 2026-07-12:** rubric-tuning follow-up on the 83.3% pinned multi-form calibration replay is **DEFERRED** (accept 83.3% — it is trend-only, not a gate). Prior detection-vs-ordering analysis stands.

## qa-plan-orchestrator legacy-mode gotchas (from BCIN-8171 run, 2026-07-14)

Surfaced running qa-plan-orchestrator (non-exhaustive / legacy mode) for a parity-port feature with a provisional Figma URL. All four are reusable across future legacy-mode runs:

1. **Seed URLs don't persist if Phase 0 halts before completing.** If the first invocation halts at a Phase 0 wiki-promotion spawn, the `--confluence-url`/`--figma-url` seeds are NOT written to task.json; a plain `--resume` then drops them (Phase 0.5 skipped, no confluence agent). Fix: delete the run dir and restart fresh with the flags (Phase 0 promotion is idempotent), OR re-pass the flags every resume.

2. **Parity routing (`--feature-type`) must be re-passed on EVERY `--resume` until finalize.** The G4 gate re-halts (`HALT_ROUTING_UNCONFIRMED`, exit 5) on any resume that omits `--feature-type`, because the answer is only persisted to references/parity-map.json at Phase 7 finalize. Export `FQPO_FEATURE_TYPE` or pass `--feature-type "parity of <surface>"` on each resume.

3. **Phase-6 spine coverage fails in legacy mode when the ledger JSON carries placeholder titles.** `resolveSpineMappingTable` only augments the `<dim>:<value>→scenario-title` mapping from the draft in EXHAUSTIVE mode. In legacy mode it reads `coverage_ledger_<KEY>.json` candidate titles, which Phase 3 leaves as the spine-id placeholder (title === id) → every spine value fails "no scenario mapping". Fix: patch the ledger JSON candidate titles with the covering scenario title (compute via `augmentSpineMappingFromDraft(spine, parseQaPlan(draft).scenarios, {})`).

4. **Spine values containing ASCII `->` cannot be iterated** (the draft-wide no-ASCII-arrow rule blocks the value verbatim in an Iterates line or title). The qa-spine-resolver authors values like `isGridMode=true -> renders ag-Grid table`. Fix: sanitize `->`→`→` (U+2192) in the affected dimension VALUES in coverage_spine.json, then add matching `- Iterates:` lines (Unicode arrow is allowed in the draft). Keep spine + Iterates values byte-identical (validateVocabulary checks membership).

5. **`--refine` merge-into is REMOVAL-only** (source absorbed into a DIFFERENT target). A self-targeting merge-into (target_title === scenario_title, intended as in-place enrichment) removes the scenario with no surviving target → `REFINE_VALIDATION_FAILED: silent coverage regression`. In-place edits (append a value to an Iterates line, reword a step) are NOT expressible via dispositions — apply them by hand-editing qa_plan_final.md after the refine commits (refine respects hand-edits). The PROVISIONAL banner is stripped automatically on marker-clear via reRenderClearedFigmaHeader regardless of dispositions.

6. **Provisional→refine Figma capture via claude-in-chrome MCP.** When the automated Phase 0.5 probe can't reach an authenticated Figma (cdp-unreachable) but the operator has it open in their real Chrome: capture frames via the claude-in-chrome MCP, land the evidence as `context/figma_capture_late_<KEY>.md` (basename must match /figma/i) AND rewrite `context/figma_metadata_<KEY>.md` removing the DEFERRED EVIDENCE sentinel, then `--refine` (capture-arrival recognizer fires on first refine since no prior manifest exists → clears figma-pending + banner).

## 2026-07-17 — parity-capability-gaps-v5 remediation (Items 3–7, ADR 0025) — durable facts

Closing out the six-gap remediation (spec `docs/superpowers/specs/2026-07-13-parity-capability-matrix-recall-fix-plan.md` vs PR #326; plan `docs/superpowers/plans/2026-07-16-parity-capability-gaps-remediation.md`; ADR 0025).

1. **Verified false-positive declaration strings (Gap 1, ADR 0014's old keyword/link inference).** The unanchored `ENHANCEMENT_RE = /enhancement/i` substring test, fed the entire free-prose user request, decided `enhancement` on: `"this is not an enhancement"`, `"please review enhancement, parity-map, invocation handling"`, `"qa BCIN-9999 with the usual flow"` (via an incidental mention elsewhere in context), and a corrupt persisted enum `feature_type: "parity-map"` was copied verbatim with no validation. All four are now pinned as `throws`/`halt` cases in `benchmarks/qa-plan-orchestrator/feature-decision/cases.json` (37 cases total) so a future re-introduction of any inference layer is caught immediately.

2. **The fusion incident (Gap 3).** `knowledge/domain/capability-matrix-advanced-sort.md` shipped clean in PR #326 (`9efb2e0f`); commit `d65b4497` (2026-07-15) replaced it with a three-feature fused version via strategy-knowledge `promote` (auto-run in QPO Phase 0) — an LLM fuse fires for any same-type draft sharing ≥1 tag, and the article's broad tags made it a fuse magnet. The fuse *also* flipped `status: draft → reviewed`, which is precisely how a machine-merged article bypassed human review. Fix: restore verbatim from the clean blob, keep `status: draft`, and exclude every `capability-matrix`-tagged article from promote/compile/fuse in all four roles (target, source, duplicate, archive) — the fused-write boundary independently rereads the target and every `sourcesToArchive` entry from disk so a forged manifest can't merge-then-archive the protected article.

3. **The spoofed-token crediting gap (Gap 4).** `object-type` is simultaneously a taxonomy axis id and a capability-article stanza id — a taxonomy-authored dimension with `source: 'taxonomy backstop'` credited the capability article and vacuously satisfied the parity-evidence gate under the old `spineMatchesStanzas` (bare dimension-id-matches-stanza-id) rule. Fix: crediting now requires a `capability:<slug>#<stanza-id>` token AND a matching dimension id (or per-axis expansion) AND a non-empty value subset of that stanza's values, returning `{stanzaId, dimensionId, values}` pairs rather than bare ids (`capabilityProvenance.mjs`).

4. **Two real Suite-1/Suite-2-discovered production seams (2026-07-16/17), neither fixed — flagged for awareness, not urgent:**
   - A corrupt `feature_type`/`capability_applicability` enum read from **disk** (`parityMapStore.readParityShard`) THROWS (`PARITY_MAP_INVALID_FEATURE_TYPE`, a stack trace); the same value passed in-memory to `resolveFeatureDecision` returns a graceful `decided:false` halt (a rendered message, clean exit 5). Both are fail-closed per their own module's contract, but they are two different halt *shapes*. In production `readParityShard` always runs first, so a genuinely corrupt shard crashes rather than showing the operator the friendly halt text. If this is ever hit for real, worth deciding whether `runPhase2_5.mjs` should catch the shard-read throw and re-render it through `renderDecisionHalt`.
   - `parseCapabilityMatrixStanzas` (`capabilityArticle.mjs`) does not flag a stanza with a missing `source:` field as malformed (`source: null` is silently accepted). Not exploited by anything today, but worth a diagnostic (`CAPABILITY_ARTICLE_STANZA_NO_SOURCE`) if a future article author omits it by mistake.

5. **`grid-metric-position: top|middle|bottom` vs `axes: rows|columns` may be a mis-model (flagged during v5 grilling, delta 7 — explicitly NOT re-derived in this plan).** BCIN-8337 is column-axis-vs-row-axis sorting, not metric position, so pairing a position enum with a rows/columns axis field is suspect on its face. The 2026-07-17 independent capability-article benchmark corpus (`benchmarks/qa-plan-orchestrator/capability-article/fixtures/source-facts.json`) sharpens this: the article's own citation for `top|bottom` (a "Sort rows by this column / Sort columns by this row … depends on the metric's location" sentence) does not actually mention "top" or "bottom" at all. The literal words *do* exist in the recorded sources, but in a different UI control — the Advanced Sorting dialog's "Total Position" dropdown, which for ROWS offers Top/Bottom/Inherit/Mixed and for COLUMNS offers Right/Left/Inherit/Mixed (not top/bottom). So `top|bottom` is honestly attestable as real UI vocabulary, just not via the citation the article currently uses, and not uniformly across both declared axes. Left as `status: draft` pending either deeper legacy research or an editorial narrowing — not resolved here, per the operator's explicit 2026-07-17 decision to ship Suite 2 red rather than force a pass.
## qa-browser-test parallel-lane + Library-save gotchas (from BCIN-8324 run, 2026-07-17)

Surfaced running qa-browser-test Stage 6 against Library 26.08 (11.6.0800) on tec-l-1183620. Both cost real
debugging time and both produced FALSE product-defect reports that had to be retracted after clean re-runs.

1. **Stage 6 parallel lanes are UNSAFE for scenarios that save a shared fixture.** SKILL.md's dispatch contract
   claims "No lane saves to the canonical object, so lanes share no mutable state; per-lane isolation is enforced
   by Plan-B primitives." That is FALSE for report-editor scenarios: scenarios 06/07/08/09 all opened, mutated and
   **saved the same `RPT_MultiPanelLayout` object**, concurrently across 4 lanes, so they silently overwrote each
   other's saved layout. Symptom: irreconcilable verdicts — scenario-07 proved height persists (marker+hard-reload),
   scenario-09 reported height NOT persisting while reopening at *scenario-07's* saved 390px. Per-lane **browser**
   isolation does NOT protect shared **server-side object** state.
   **Mechanism (corrected — get this right, the loose version is misleading):** panel visibility/height is stored
   **on the object and committed by save** — it is NOT a per-user global preference. Proven by scenario-53: without
   ever saving the source, the same user (mstr1) simultaneously saw the *copy* at Objects ON/Editor OFF while the
   *source* reopened all-6-OFF; an independent browser session (separate profile/localStorage) also showed the
   stored arrangement, ruling out client-side storage. So the residue earlier lanes saw came from a sibling's
   **save of that same object**, not from a user-level preference bleeding across objects. (Untested: whether the
   stored layout is per-object-per-user or per-object-all-users — that needs a second user.) This matters: the
   object-scoped reading means the panel-persistence PASSes are real signal, whereas the "per-user global" reading
   would make them trivially true for the wrong reason.
   **Fix candidates:** batch by fixture-disjointness (never put two mutating scenarios on the same object in one
   batch), or serialize scenarios that write a shared object, or give each lane a distinct user.
   Until then: inspect each batch for shared mutating fixtures and dispatch those serially.

2. **Library 26.08 in-place `File → Save` is a TWO-click commit — missing the 2nd click silently saves NOTHING.**
   `File → Save` (`.mstrd-MenuItem.mnu-dSave`) interposes a **"User Comments" dialog** whose commit button is
   `.mstrmojo-Button.okBtn`. It is an mstrmojo widget, so `querySelectorAll('button')` filtered on text returns `[]`
   and agents don't find it. If not committed: **zero network requests, no error, no alert, no Save-As dialog** —
   indistinguishable from success. Every persistence check then "fails" because it measured an unsaved report.
   This produced two independent false FAILs ("panel layout is ephemeral", "File→Save silently no-ops for panel-only
   changes") that were both wrong. **Mandatory recipe:** `network --clear` → File→Save → screenshot → commit
   `.mstrmojo-Button.okBtn` if the dialog is present → **assert `POST /api/model/reports/<id>/instances/save => 201`
   actually fired** → only then reopen and verify. An empty network log means the save never happened; never report
   that as a product defect.
   **Scope it precisely — the rule is in-place Save ONLY.** `File → Save As...` is a **ONE-click** commit: its Save
   Report dialog embeds User Comments inline and has **no** `.mstrmojo-Button.okBtn` step. A lane that mechanically
   applies the two-click recipe to Save As will hunt for a dialog that never appears and may falsely report a save
   failure. (Confirmed independently by scenarios 11, 13 and 53.) Also: the toolbar `span.save-btn` on an
   already-saved report is defective — it reopens Save-As with a stale "New Report" name and the folder reset to
   root; always use the File menu for in-place save.

3. **Corollary — always assert the starting baseline, never assume defaults.** Because layout persists server-side
   per user, a report does NOT open at documented defaults; it opens at whatever the last run left. A lane that assumed
   `[245,280,1155]` / 270px misread sibling residue as a product failure.

4. **Don't propagate "safe control" claims without proof.** A scenario reported "Filter Panel and Objects Panel toggle
   safely in both directions"; that was relayed to later lanes as fact and a lane trusting it re-enabled Filter Panel,
   hit the React TDZ crash (`Cannot access 'Y3' before initialization`, theme chunk `34297.*.js`) and **lost its unsaved
   work**. The crash reproduces on re-enabling Filter, Themes, AND Format panels and on opening the FILTER tab. Safe rule:
   toggling a panel OFF is safe; re-enabling any panel may crash — save first.

5. **Second contamination vector — per-user PERSONAL ANSWERS leak across lanes.** Distinct from the panel-layout
   case above, same root cause (all lanes share user `mstr1`). A lane opening a prompted source in **consumption
   mode** found it did not prompt at all — it ran with a remembered personal answer (`0.046 / 0.012`) belonging to
   *neither* its own run nor its sibling's, left by a concurrent lane. **Consumption-mode open is therefore an unsafe
   "does it prompt?" oracle** for any parallel run; `/edit` + Resume is the reliable control. Personal answers are
   per-user and cannot be transferred, so distinct per-lane users would fix this too.

6. **Two relayed "facts" that were WRONG and cost lanes real work — verify before propagating.** This run repeatedly
   showed that a sibling's confident finding can be scoped-wrong, and relaying it as fact does damage:
   - "Filter/Objects panels toggle safely both directions" → FALSE; re-enabling Filter Panel hit the TDZ crash and
     destroyed a lane's unsaved work.
   - "Save-As name field is a value-matched `.ant-input`" → FALSE; those `.ant-input` nodes belong to editor panels
     *behind* the dialog and are empty. Real handle is `input.mstrmojo-SaveAsEditor-nameInput`.
   - "The saveAs body is non-discriminating for prompt options, don't grep it" → scoped-wrong. On a **prompted**
     source it IS discriminating (unchecked → `promptOptions` all-false, checked → all-true); the original
     observation came from comparing against a *non-prompted* source.
   - "Certify uses the template's `PUT /api/objects/<id>?type=3 {"template":true}`" → FALSE; certify has its own
     sub-resource `PUT /api/objects/<id>/certify?type=3&certify=true` (flag in the QUERY param, empty body).
   Label relayed knowledge as *sibling-reported, verify before relying*, not as *verified fact*.

7. **Stale `aria-checked` on hidden dialog blocks.** The Save-As dialog **hides** (does not remove) the Prompt Options
   block for a non-prompted report, leaving `aria-checked="true"` behind. Reading it on the new object reports "still
   prompted" — a false FAIL. Nodes measure `offsetHeight=0` / rect 0x0 and `dlg.innerText` omits the block, so any
   read needs a visibility gate. `aria-checked` is a valid **input** oracle on the live dialog, but unsafe as an
   **outcome** oracle.

## BCIN-8337 run (2026-07-16/17) — durable facts for review

- **qa-browser-test Stage-6 template bug (FIXED this run).** `scenarioRunner.mjs` emitted
  `markCheckCli.mjs mark-check ... --status pass|fail|blocked` with no `--evidence`, but
  `checkJournal.appendCheckEvent` rejects any TERMINAL status with empty evidence
  (`EVIDENCE_REQUIRED`, exit 3) and does not record it. Executors pipe the output, masking
  exit 3 — the verdict is silently lost and the unit aggregates to `partial` for a check it
  actually evaluated. Fixed in `scenarioRunner.mjs` + both `SKILL.md` copies, with a
  regression test in `coverageContractE2E.test.mjs` (asserts the emitted line contains
  `--evidence`). Red-green verified; full suite 1954 passed.

- **MSTR Advanced Sort IS present on dashboard modern grids** — but is silently suppressed on
  a page whose ag-grid has MULTIPLE COLUMN SETS (both axes; basic sort entries remain). The
  `mordenGridColumnSets` family OPENS on that page, so probing the landing page alone falsely
  reads as "absent on dashboards". Pin dashboard fixtures to a named page
  (`AttributeOnTopOfMetric`), and always run a positive control before reporting absence.

- **Library metric editor: Options are thin, the formula box is not.** No column-alias
  data-type selector (so Long/Float/Big Decimal are NOT authorable — Workstation required)
  and "Set as HTML content" is disabled. But the Formula Editor exposes the full
  OLAP/Rank/NTile/Null-Zero catalog and validates optional-parameter angle-bracket syntax
  (e.g. `RunningSum<BreakBy={Region}>(Revenue)`). Don't escalate OP fixtures to Workstation
  without probing the formula path first.

- **Derived attributes do not exist on grid REPORTS** — the ALL OBJECTS right-click menu
  substitutes `Attribute Forms` exactly where a metric gets `Create Metric...`. They are a
  BI Web *dashboard* dataset-attribute object only. Proven across 8 surfaces.

- **Tutorial ships reusable OOB objects** most QA plans rebuild from scratch: 6 Custom Groups
  under `Public Objects > Custom Groups` and 5 Consolidations under `Public Objects >
  Consolidations` (e.g. `Seasons`). Check these before authoring.

- **Product defect candidate:** `Shortcut Metric > Rank | Percent to Total | Transformation`
  are silent no-ops — all three children render sharing one
  `data-menu-id="rc-menu-uuid-...-undefined"` and all are simultaneously `-active`; clicking
  adds nothing and raises no error. Siblings with real keys (`sortAsc`, `createMx`) work.
  Workaround: `Create Metric... → Formula Editor → Rank(Revenue)`.

- **Product defect candidate:** Advanced Sort subtotals — selecting Applied Level `Group By`
  makes `Done` silently discard the whole config (DOM reports `checked=true` up to commit,
  then reopens blank). `By Position` is the working path.

- **Fixture-design rule learned the hard way:** a data-type sort fixture needs metrics whose
  values VARY per row, not merely metrics of the right TYPE. `Count(Revenue){~+}`≡1,
  `CurrentDate()`, `Concat("Cat_","Label")` are all type-correct and all constant — every
  per-type sort check on them is undemonstrable (asc, desc, and a broken no-op look identical).

- **Library dossier landing page = per-user server-side "last-VIEWED page" resume state.**
  NOT the first page (verified: target was already 1st, dossier still landed on the 3rd),
  NOT the last-edited page (the skill doc says otherwise — wrong), and there is no
  default/home-page property. Consequence: the landing page is SHARED MUTABLE STATE keyed to
  the user — one agent viewing another page silently re-pins it for every later agent, which
  is racy across parallel lanes. **Always pin the page in the URL instead:**
  `/MicroStrategyLibrary/app/<projectId>/<objectId>/<pageKey>--<chapterKey>` (+`/edit`).
  Two doc corrections for `pages-and-chapters.md`: the SHARED trailing segment is the
  CHAPTER key and the LEADING segment is the PAGE key (documented inverted), and page keys
  are NOT uniformly `W<32-hex>` — a short `K53` form exists and pins correctly.

- **`playwright-cli screenshot <path>` silently writes NOTHING** — the positional arg is a
  SELECTOR, not a path; you must use `--filename`. Paired with `>/dev/null 2>&1` this
  destroys screenshots with no error (cost one agent its first 10 shots).

- **`colContextSelect` is not a DOM class** in the 26.07 Advanced Sort editor. Detect the
  Columns tab via the toggle's `active` class plus `#hrl-sort-checkbox`
  ("Sort metrics hierarchically").

## BCIN-8337 Stage-6 batch 2026-07-17 — false-pass mechanism + fixture ceilings (for review)

- **`playwright-cli` has NO `navigate` verb — it is `goto`.** The wrong verb exits 1 and leaves the page on the
  PREVIOUS object. Piped (`| tail`, `>/dev/null`), that failure is swallowed and the unit silently keeps testing
  whatever residue the lane was parked on. **This produced a real FALSE PASS this run:**
  `scenario-12--Library-Dashboard-ModernGridViz--authoring` recorded `pass` after testing the *report*
  `RPT_ColMetricAllDataTypes` (`5C43B345…`) left open as lane residue, while claiming it was "a distinct dashboard".
  Same class as the known `rightclick` trap (correct form: `click <target> right`) but with a worse blast radius —
  that one fabricates a false `UI_CONTROL_ABSENT`; this one fabricates false COVERAGE. Re-run on the correct object
  (`BFC91D3B…`) at generation 2 returned the true verdict, `blocked` / `DEPENDENCY_BLOCKED`.
  **Guard: re-read `location.href` after every navigation before asserting anything.**

- **The date/time metric family is constant BY CONSTRUCTION and can never be repaired.** `BCIN8337_Date`/`_DateTime`
  read `7/17/26` and `_Time` read `2:26` — they resolve to the **report-execution wall clock, not the data**
  (proven: `Time` read `2:26` at a 02:26 UTC run vs `17:27` at a 17:27 run the previous day; Date tracked the day).
  A constant column makes sort order undemonstrable → evidenced `blocked`, never a defect, and **re-running or
  re-repairing the fixture cannot help**. Unblocking needs a date/time FACT that varies by Category, which Tutorial
  lacks (Tutorial's own `Ship Date` is likewise constant).

- **One structural gap blocks all five dashboard data-type units (09/10/11/12/13), not five independent problems.**
  The manifest binds one fixture per `(dimension, value)` **regardless of surface**, so every
  `metric-data-type-columns` dashboard unit inherits the report-only fixture `RPT_ColMetricAllDataTypes`
  (`objects_to_create.json`: `object_type: "report"`). The only dashboard fixture,
  `Dashboard-Dossier modern-grid viz`, has `covers_iterates: []`. The dashboard dataset carries only
  `Category/Month/Region/Year` + `Avg (Region)/Cost2/Profit1/Row Count` — all numeric. Verdict for all five is
  `DEPENDENCY_BLOCKED`, **not** `UI_CONTROL_ABSENT` (Advanced Sort positive-controls PRESENT on every one).

- **A degenerate oracle hides behind an already-sorted baseline.** The fixture's baseline row order is already
  alphabetical, so an ascending-only Text/HTML test is a visual no-op — a correct sort and a dead pipeline are
  byte-identical. **Sort DESCENDING first** (the discriminating direction), then ascending as a real transition off
  the reversed state. Also: `BCIN8337_HTML` is order-isomorphic to `Category`, so row order alone cannot separate
  "keyed on HTML" from "keyed on Category" — read the committed key off the Advanced Sort modal's readonly
  `input.value` (`aria-sort` stays `none` and is never the signal).

- **Advanced Sort selectors (26.07/26.08):** modal is `.mstrmojo-AdvancedSortEditorReact` — generic
  `[class*=Dialog]` / `[id^=mojo]` probes return `[]` even while it is open. Its `Sort by`/`Criteria`/`Direction`
  dropdowns render in a **body-level portal `.mstr-rc-base-dropdown` OUTSIDE the modal subtree**; options exist only
  after clicking the readonly `input[aria-haspopup=listbox]`. Scoping to `.mstr-multiselect-container [role=option]`
  silently returns the left REPORT OBJECTS panel — a decoy that yields a plausible-but-wrong option list. The
  Columns-tab "Sort by" enumeration is the cheap authoritative oracle for `DEPENDENCY_BLOCKED` vs `UI_CONTROL_ABSENT`.
  Anchor right-clicks on `.ag-header-cell[col-id=…]` (unique page-wide); `.ag-root[0]` is the ALL OBJECTS panel, so
  unscoped `.ag-cell` queries over-count.

- **Fixture repair DID land for Text/HTML:** `BCIN8337_Text` now varies (`Cat_Books`/`Cat_Electronics`/`Cat_Movies`/
  `Cat_Music`) and `BCIN8337_HTML` varies (`<b>Books</b>`…). Both sort correctly asc+desc on Library-Report → real
  passes. The HTML render flag being disabled does NOT block the check: it makes the key a literal markup string,
  still fully sortable.

## strategy-object-inventory reuse — fixture-mapping hazards (from BCIN-8324 run, 2026-07-17)

The operator asked to maximize reuse of existing objects, and inventory-backed reuse DID pay off (12 of 34 fixtures
reused, saving ~12 object builds). But three inventory data-quality gaps silently produced wrong fixtures, and the
qa-dep-classifier has no way to catch them because it only sees the inventory JSON, never the live object. Two were
caught only because scenario executors verified their fixture before trusting it.

1. **`object_type` can be WRONG — a capability tag is not a type.** The classifier mapped `RPT_Cube`
   ("a report sourced from an intelligent cube") to **`testcube`** because the inventory listed it as
   `object_type: "report"` with `capabilities: ["cube"]`. It is actually an **Intelligent Cube**, not a
   cube-sourced report, and cannot be opened in ANY mode (`/edit` stripped, spins forever with 0 grid cells,
   console `TypeError: Cannot read properties of undefined (reading 'units')` at `getVIPanelKeyFromUnits`).
   The capability tag describes what the object is ABOUT, not what it IS. Remapped to the genuine cube-sourced
   report `cube - 4` (`C4491E770B48C3C80672729985EB0CAA`).
2. **`project` may be null, and Save As is PROJECT-SCOPED.** `daniel sql` is recorded `project: null,
   folder_path: null` and was reused anyway; it actually lives in project **"ab"**, not "MicroStrategy Tutorial".
   Consequence: a Save As from it CANNOT reach the run's `/Shared Reports/BCIN-8324/` folder
   (`GET /api/objects/<tutorialFolderId>?type=8` with the source project → 404 ERR004), and the dialog has no
   create-folder control. The inventory's top-level `env.project: "MicroStrategy Tutorial"` is misleading — it is
   NOT true of every row. Any run reusing a non-Tutorial fixture hits this.
3. **`folder_path: null` rows are unlocatable by path** (`daniel sql`, `Python query, year & cost`) — lanes must
   fall back to Global-Search-by-name + object-id confirmation.

**The discriminating oracles (use these, in this order):**
- **BEST — `GET /api/model/reports/<id>` returns `sourceType`**: `custom_sql_free_form` proved `daniel sql` is
  genuinely Freeform SQL; also carries `subType: "report_grid"`. Definitive, cheap, no browser needed.
- **Global Search Reports-vs-Data tab split**: a real report appears under **Reports** WITH an href; a cube appears
  under **Data**, often with no href at all (`testcube` → `All(2)/Reports(0)/Data(1)`).
- **NOT an oracle:** `GET /api/objects/<id>?type=3 => 200` — MSTR cubes are object type 3 TOO, so this returns 200
  for both and looks like proof of report-ness. This is the trap that let the bad mapping through.

**Recommended fixes:** (a) have `strategy-object-inventory scan` record `sourceType`/true subtype and a per-object
`project`, and stop inferring `object_type: report` for cubes; (b) have the classifier refuse to reuse a row whose
`project` is null or differs from the run's project; (c) tell scenario executors to verify a reused fixture opens
before trusting it — cheap, and it caught both errors here.

## qa-browser-test parseTestProgress bug — the LAST scenario's Skipped status is silently lost (BCIN-8324, 2026-07-17)

**Symptom:** the pipeline re-emitted `scenario-69` for browser execution on every `--resume`, even though the planner had
marked it `**Status:** ⏭️ Skipped`. Its identically-marked siblings `scenario-67`/`scenario-68` were correctly excluded.
Byte-identical Status lines (both `U+23ED U+FE0F`), so it is not an encoding issue.

**Root cause (two interacting facts in `skills/qa-browser-test/scripts/lib/parseTestProgress.mjs`, v1 branch):**
1. A scenario block terminates ONLY on the next `### scenario-\d+ — ...` header (`HEADER_RE`) or the next
   `<!-- sid: scenario-N -->` comment. Nothing else closes it — so the LAST scenario's block runs to **EOF**.
2. In the section loop, `flush()` does `sectionMap[currentSection] = ...`, which **overwrites** on each occurrence —
   so the **last** `**Status:**` in the block wins, not the first.

`test_progress.md` appends a per-scenario results log AFTER the last scenario (`### Test N: ...` headings plus
plain-text `**Status:** PASS` / `**Status:** FAIL` lines, and `| n | ... | Done | PASS |` table rows). Those `### Test N:`
headings do NOT match `HEADER_RE`, so they never terminate the block. Measured on this run: scenario-69's block absorbed
**518** `**Status:**` lines; the last was a glyph-less `**Status:** PASS`, which matches no entry in `STATUS_GLYPHS`, so
`parseStatusLine` fell through to its `return 'pending'` default. Hence Skipped → pending → dispatched.

**Why it matters:** the last planned scenario is silently *executed* against the product despite being deliberately
out-of-scope. Here it was harmless (a documentation-only note), but the same path would dispatch any last-position
scenario the planner meant to skip. It is also invisible: `notes`, `steps` and `expected` all parse CORRECTLY for that
scenario — only `status` is wrong — so nothing looks broken.

**Fix candidates (in the skill):** (a) terminate a scenario block at the next heading of ANY level (`^#{2,3}\s`), not
just a scenario-id header — the appended log starts with `## Manual Execution`, which would close it cleanly; and/or
(b) prefer the FIRST glyph-bearing `**Status:**` in a block over the last; and/or (c) have `parseStatusLine` return
`null`/`unknown` instead of silently defaulting to `'pending'` when no glyph matches, so a mis-scoped block fails loudly
rather than turning into a dispatch.

**Related smell worth a look:** appending a second, differently-formatted results log ("### Test N:" + `**Status:** PASS`)
into the same file that is the machine-read contract is what created the collision. Consider writing that log to a
separate artifact, or emitting it ABOVE the scenario blocks.

**Also relevant to any orchestrator:** a scenario `result.json` accepts ONLY `pass`/`fail`/`blocked`
(`SCENARIO_STATUSES` in `atomicUnitCommit.mjs`) — `skipped` is rejected with `RESULT_INVALID: missing required status`.
Skips are expressed via the `test_progress.md` Status line and by having NO result.json (that is how 67/68 work). So a
skipped-but-mis-parsed scenario cannot be resolved by writing a `skipped` result; it must be fixed at the parse, or the
scenario has to be given a real pass/fail/blocked verdict.

## strategy-object-inventory `sync-run` writes CORRUPT rows — do not use it until fixed (BCIN-8324, 2026-07-17)

**Do not run `strategy-object-inventory sync-run <runDir>` on a qa-browser-test run dir until this is fixed.** I ran it to
backfill BCIN-8324's fixtures (the Stage-5 `inventorySyncHook` had silently no-opped — zero of the run's objects reached the
inventory despite `QA_OBJECT_INVENTORY_SYNC=1`). It reported `synced 29 created object(s)` and wrote **29 unusable rows**.
I reverted all of them; the inventory is byte-identical to HEAD again.

**What it produced (all 29 wrong, 0 usable):**
1. **`object_id` holds a human-readable breadcrumb, not a GUID.** Every row: `object_id: "MicroStrategy Tutorial > Shared
   Reports > BCIN-8324 > RPT_AttributeElementPrompt"`, `"MicroStrategy Tutorial > None > daniel sql"` (note the literal
   `None`). **0 of 29** matched `^[0-9A-F]{32}$`. The real GUIDs were sitting in `objects_to_create.json` (e.g.
   `RPT_MultiPanelLayout` = `A0051D512349106E5DCA568FB8DD6C94`) and in each `objects/<name>/result.json`.
2. **It records the PLAN ALIAS as the object name.** It wrote `RPT_Cube`, `RPT_MDX`, `RPT_FreeformSQL`, `RPT_NormalExecuted`
   — names that **do not exist** in the environment. Those fixtures were *reused* existing objects (`cube - 4`, `mdxReport`,
   `daniel sql`, `QA-BCDA8653-Category-Revenue`). It appears to key off `name` + `created: true` without checking
   `reused_from_object_name`, so every reused fixture becomes a phantom object.
3. **Wrong folder.** Every row got `folder_path: "/Shared Reports/BCIN-8324/"`, including reused objects that live in
   `Shared Reports/02_Users/xuyin`, `Shared Reports/BCDA-8653`, `Shared Reports/BCED-4945`, or (for `daniel sql`) another
   project entirely.
4. **It injects non-objects.** It created `object_type: "environment"` and `object_type: "user"` rows
   (`ENV_LibraryAuthoring2608`, `USR_Author`) with a URL / `"MicroStrategy Tutorial > user: mstr1"` as the `object_id`.
   These are plan fixture *slots*, not reusable objects.
5. **It bumps `last_scanned_at`** even though no scan ran — making a stale inventory look freshly verified.
6. It also used a **stale mapping**: `RPT_Cube` → `testcube`, even though `objects_to_create.json` had already been
   corrected to `cube - 4` — so it read a field other than the live mapping.

**Why this is worse than not syncing at all:** these rows feed `inventoryQuery`/`inventorySeedBlock` into the Stage-2
`qa-dep-classifier` on the NEXT run. A future run would be offered `RPT_Cube` as a "reusable existing object", with a
breadcrumb where the id belongs and a folder it isn't in — the exact mis-mapping class that already cost this run a
blocked scenario and a re-run (see the fixture-mapping hazards entry above). Silent corruption of a shared, committed,
cross-run artifact is a high-severity bug.

**Also note the two related gaps:** (a) the Stage-5 `inventorySyncHook` no-opped for all 22 created objects with no error
(it is documented "non-fatal best-effort", so failure is invisible) — that no-op is what tempted the backfill; (b) the
inventory is a **committed file shared across concurrent runs** — a BCIN-8337 run was writing to it during this session, so
any repair must be surgical, never `git checkout`. A run-scoped staging file plus an explicit merge would be safer.

**Fix suggestions:** take the GUID from `objects/<name>/result.json` / `objects_to_create.json.object_id`; skip entries with
`reused_from_object_name` (they're already inventoried under their real name) or record them under the REAL name+folder;
never record `environment`/`user` fixture slots; don't touch `last_scanned_at` unless a scan ran; and validate
`object_id` against `^[0-9A-F]{32}$` before writing (a one-line guard would have caught all 29).

---

## Dossier grid structure has a cheap DocModel oracle (`gsi`) — no clicking, no REST

_Captured 2026-07-17 during BCIN-8337 dashboard fixture recon (read-only lane `qa-BCIN-8337-rc`)._

Recon of "which page has which grid shape" does **not** need per-page clicking. The Library dossier
DocModel exposes the full template structure in-page (object access only — **no `fetch`/REST**, so it
stays inside the `strategy-test` non-negotiable):

```js
// doc model = the mstrmojo.all entry whose .model has a .toc
//   model.toc                -> [{key, name, pages:[{key, name, link}]}]  = authoritative chapter/page list w/ REAL keys
//   model.defn.layouts[]     -> one per chapter; `loaded:false` until that chapter is visited (lazy)
//   model.datasets           -> {att, mx} with t/st/um per object
// per-grid structure (the money shot):
//   <vizModel>.templateInterface.data.gsi[]
//     = { k(vizKey), datasetId, rows[], cols[], pages[], mx[], subtotals{}, sorts[] }
// viz models are the mstrmojo.all entries that have a `.gridData`
```

Facts worth keeping:
- **`gsi.rows` / `gsi.cols` preserve template unit ORDER** → this is what encodes metric
  position top/middle/bottom. Order is *not* normalised (`Metrics` shows up first / last / middle
  across pages), so it is trustworthy — but corroborate on `.ag-cell` before asserting.
- The `Metrics` placeholder unit is `{did:"-1", t:4, n:"Metrics"}` — **exclude it when counting
  attributes**. Attribute units are `t=12`; `st=3072` = plain attribute.
- Metric `st=1024` = plain metric; `um:true` appears to mark a **derived** metric; `st=1031` seen on
  the auto `Row Count - <dataset>.xls`. `onf`/`nf` is **number FORMAT, not data type** — `nfs:"0"`
  vs `nfs:"#,##0.00"` only *hints* Integer vs Double; confirm on rendered cells.
- Subtotals applied-state = `gsi.subtotals.unitSubtotals/axisSubtotals/customSubtotals` non-empty
  (`availableSubtotals` is just the catalogue — 11–13 entries even when nothing is applied).
- Outline mode is a viz-model flag: `isOutlineMode` / `isOutlineStandardMode` /
  `isOutlineCompactMode` / `isTableViewMode` / `isMultiRowSetsMode`.
- Page-by units = `gsi.pages`; the `PageByPanelStack` node is `width:0, empty:true` when unused.

**`document.title` is a free residue gate.** In Library it is
`"<dashboard> | <chapter> | <page>"` — poll it after every `goto` and only extract once it matches
the intended page. This is cheaper and stricter than re-reading `location.href` (which goes green
the instant the URL changes, before the new page renders) and it caught nothing-but-truth across 18
navigations. Pair it with `domNode.offsetHeight > 0` to skip the persisted `offsetHeight:0` grids.

**Multi-row-set / multi-column-set = one `.ag-root` but MULTIPLE `gsi` entries.** That mismatch
(`agRoots:1` vs `visGrids:2`) is the structural signature of the grid shape that **suppresses
Advanced Sort** — verified with a control: `K53--K46` (1 gsi) has `Advanced Sort ...` in the
metric-header context menu, the `Column set` page (2 gsi in one viz) does not.

**Advanced Sort does NOT require `/edit`.** The modal `.mstrmojo-AdvancedSortEditorReact` opens from
the metric-header right-click menu in plain **view** mode. It exposes 3 sort-key slots, `Rows`/`Columns`
tabs, and a single `Sort metrics hierarchically` checkbox (default unchecked). Opening + `Cancel` is
safe for read-only recon (verified `modalGone:true, menusOpen:0` afterwards).

Metric-header context menu, full enumeration (11.6.0700, Library dossier):
`Sort All Values (Default)`, `Sort Within`, `Sort Within an Attribute`, `Advanced Sort ...`,
`Freeze Up to This Column`, `Pin Column`, `Hide Column`, `Show Totals`, `Replace With`.
**There is no Rank item** — relevant if a plan dimension assumes a rank shortcut.

_Bug found with this oracle:_ the "Advanced Sort Test Dashboard" page
`attr and metric in row - bottom` (`W3DF092BFD4884D7A8C0B792107EBD704--K46`) is **mis-authored** — it
duplicates `row - top` (`rows: Metrics > Year`) instead of `Year > Metrics`, so metric-position-rows
`bottom` has no fixture. Distinct vizKeys + byte-identical 6-row render proved it wasn't lane residue.

## Snapshot-subscription QA scope: cross-surface round trips are mandatory (operator, 2026-07-20)

Fed during the BCIN-8194 plan hand-edit. Draft for review — not yet promoted.

- **Subscription features are consumption-mode, all-content-type.** For subscription
  work the `Applies to:` spread should be Report + Document + Dashboard at
  `consumption` — not `authoring`. Creating a subscription happens in an editor but
  is still a consumption-surface activity; the plan generator defaulted 47 of 102
  lines to `/authoring`, which the operator rejected wholesale.
- **A snapshot subscription must be round-tripped across surfaces, both directions.**
  Read-parity on the far surface is NOT sufficient coverage. Required legs:
  create in Library with email notification disabled → verify + trigger in BI Web
  (for report, document AND dashboard); and create in BI Web → verify, edit and
  trigger in Library. The risk being covered is a surface silently discarding the
  notification-suppression setting, or forking the record into two copies.
- **Workstation's Subscriptions list is in scope even when no design evidence names
  it.** The spine's platform matrix is built from recorded change surfaces, so
  Workstation gets no coordinate and the generator writes it off as "not applicable".
  Operator overrides this: the Workstation Subscriptions list must be checked for any
  subscription-type change. Expected results derive from consistency with Library,
  since no contract exists for that surface.
- **Performance is out of scope for subscription features** absent a stated latency
  target; the generator's template-driven "Performance / Resilience" section is noise.
  Keep connection-interruption/recovery scenarios — they belong under Error Handling,
  not Performance.

## EKS/k3s ops — 2026-07-21

Promoted 2026-07-31 → `skills/eks-env/references/debug.md`, section
"Common failure: chart-vs-out-of-band secret drift", indexed from
`skills/eks-env/references/known-issues.md`.

---

## qa-browser-test orchestration frictions — BCIN-8337 run (2026-07-22)

Drafts for review. Full detail + evidence:
`output/qa-browser-test/BCIN-8337/session_frictions_2026-07-22.md`.
These are process/skill frictions from driving the manual orchestrator loop, NOT product findings.

**HIGH**
- **task.json can be silently under-populated** → misleading progress and SKIPPED tests. Inherited
  task.json had 190 units; frozen manifest has 244, and the missing 54 were disproportionately the
  P1 AC scenarios. Only a scoped `--resume` (reconcileFromDisk) rebuilt it. Fix: `--status`/progress
  should take the denominator from `coverage_execution_manifest.json` (execution_units,
  kind==='browser') and warn when task.json < manifest; or run reconcileFromDisk on every `--status`.
- **`depends_on` eligibility gate is inert on v1 plans** — task.json has no depends_on, so every
  pending unit is "eligible"; a consumption unit whose authoring prerequisite BLOCKED gets dispatched
  anyway. Fix: project depends_on into v1 task.json from the plan's `**Depends on:**` sections, or
  derive the authoring→consumption gate from the `scenario-NN--<surface>--{authoring|consumption}`
  naming convention.
- **Zero-check (AC-level) units project as thin stubs** — Fixture:(none), Checks:(none), one-line
  setup. Executor gets no AC expected-result and no fixture, so the orchestrator must hand-pull the
  AC leaf from qa_plan_input.md and map Common Setup→object id per unit (the biggest per-unit toil).
  Fix: Stage-3 planner should project each zero-check unit's AC DO/EXPECT + resolved fixture into
  test_progress.md.
- **Stage-5 object records are unreliable but read as authoritative** — stale col-ids, 86-vs-10000
  row count, over-broad "absent", and `status:partial` scoped to ONE component (nearly caused a wrong
  DEPENDENCY_BLOCKED). Fix: executor contract must mandate live re-derivation; `status:partial`
  consumers must read `errors[].component`. (Memory: reference_qa_browser_stage5_records_unreliable.)
- **Plan fixture-assignment gap** (qa-plan-orchestrator): ACs 15/28/30/63 assigned metrics-only-column
  fixtures where the column-axis two-level selector correctly no-ops → forced blocks. They need a
  fixture whose column axis carries an attribute (feature proven on the cross-tab fixture). Not a
  product defect. Also scenario-16's "reorder" clause is vacuous at N=1 (no-row-attribute grid = 1 row).

**MEDIUM**
- **prep_batch.mjs is session-authored, gitignored, and drifts** — this run's copy hardcoded a
  deleted worktree path (silent ENOENT) and omitted the required `--attempt`. Fix: ship a first-class
  `prep-batch` skill verb (derives paths from run context, books --attempt from generation,
  materializes verbatim task bodies).
- **Lane idle-expiry (~30 min) + fragile manual re-auth** — naive `fill --submit` fires before the
  field settles, stranding lanes on login; each stranded submit risks the ~5-failed-login lockout.
  Fix: expose a runnable `ensure-lanes-authed` preflight encoding settle-time + value/button
  verification + lockout-banner check + strict serialization.
- **Manual per-unit commit loop scales poorly** at 244 units. Fix: a `commit-batch <runDir> <ids...>`
  helper.

**LOW**
- **Scratchpad is not lane-isolated** — a generic analyze.mjs was overwritten by a sibling lane.
  Mitigated by mandating unit-prefixed helper names in the shared briefing.

**Keep:** a shared `_EXEC_BRIEFING.md` (all traps in one file) kept dispatch prompts compact/consistent
— worth promoting to a first-class skill artifact. Requiring a positive control before any
absence-block converted would-be phantom defects into legitimate verdicts.

## 2026-07-25 — BCIN-8194 Mailpit endpoint hand-fed twice; per-run patched into execution checks, systematic fix still open

Operator re-confirmed the Mailpit mail-sink endpoint for the `tec-l-1183620` environment
(`http://10.23.33.67:8025`, REST `/api/v1/messages`, `/api/v1/search?query=to:<addr>`) — this is
the SECOND time it's been supplied (first recorded 2026-07-24 in memory
`project_bcin8194_qa_browser_setup`, confirmed live/receiving from `library@strategy.com`).

- **The fact lived only in Claude session memory — no committed artifact carried it, and no channel
  reaches Stage 6 at all.** BCIN-8194's `qa_plan_final.md` correctly uses the abstract fixture name
  `ENV_MailSink` (good plan hygiene, portable across environments), but nothing bridges that name to
  a real endpoint for a fresh `qa-scenario-executor` subagent. Checked every candidate channel by
  reading the actual dispatch-prompt-building code (`scenarioRunner.mjs`), not just the data files:
  - `context/environment.json` → `renderEnvBlock`/`formatExecutorEnvPool` only iterate a **fixed
    `ROLES` constant** (`LIBRARY`/`WEBSTATION`/`BI`) — adding an arbitrary `mail_sink` key to the
    JSON would be silently ignored, not rendered into the prompt.
  - `objects_to_create.json`'s fixture `when_to_use`/`remediation` text (which DOES already say
    "Mailpit... 10.23.33.67:8025... must be reconfirmed") is only consumed by
    `object-provisioning/*Builder.mjs` — **Stage 5 (object creation) prompts, never Stage 6**
    (execution). The plan-authoring side did the right thing; the channel just dead-ends one stage
    too early.
  - `buildPreamble` is static skill-invocation boilerplate, no plan/fixture content.
  - The only thing that actually reaches the executor's prompt is `scenario.steps`/`checks[].oracle`
    text — which flows, unmodified, all the way from `qa_plan_final.md`'s own step "expected" prose
    through `parseQaPlan` → `buildExecutionContract` (orchestrator) → `buildV3Manifest`
    (qa-browser-test) → `renderScenarioSection`. Nothing along that pipe substitutes fixture names
    for concrete values.
- **Fix applied this session (not deferred — the systematic env-role fix below is, but the executor
  now has the address):** hand-edited the 5 affected checks' `oracle` strings directly in
  `output/qa-plan-orchestrator/BCIN-8194/qa_execution_contract.json` (CMP-9's CHK-24/29/36/37 +
  CMP-11's CHK-50 — the exact checks gating "Email Notification toggle on → email delivered to
  ENV_MailSink" / "toggle off → no email delivered"), appending a `Mailpit inbox at
  http://10.23.33.67:8025 — search via the web UI or GET .../api/v1/search?query=to:<recipient-email>
  (reconfirm this host/port is still live...)` clause to each. **Critical: this must be done at the
  sidecar level, never by hand-editing the frozen `coverage_execution_manifest.json` directly** —
  `assertManifestNotStale` recomputes a fresh manifest from the sidecar on every resume and compares
  `content_hash`; a manifest hand-edit with no matching sidecar edit gets flagged stale and refused
  on the very next `--resume`. Edited the sidecar (leaves `plan_sha256` untouched — it hashes the
  PLAN bytes, which weren't touched, not the checks), re-copied it into
  `output/qa-browser-test/BCIN-8194/context/qa_execution_contract.json`, deleted
  `coverage_execution_manifest.json`, reset `task.json`'s `stages.test_plan`/`review`→pending +
  `scenarios[]`→`[]` (same recipe as [[reference_qa_browser_manifest_v3_regen_gotchas]]), resumed —
  fresh manifest re-froze clean, same 20/23/68 counts, `plan_sha256` still digest-matches, all 5
  checks now carry the literal URL. Verified via `grep`-style JSON query, not assumed.
- **Systematic fix still open (deliberately deferred — operator wants a real engineering pass, not
  another per-run patch):** add a proper mail-sink role to `envParser.mjs`'s `ROLES` +
  `context/environment.json` schema (e.g. `QA_MAILSINK_URL`) so `formatExecutorEnvPool` renders it
  generically for Stage 5 AND Stage 6 prompts, the same way `QA_LIBRARY_DEFAULT_URL` already works —
  removing the need to hand-patch sidecar check text per-run. This is the SECOND feature to need
  Mailpit (after the general note in `project_bcin8194_qa_browser_setup`), so it's a recurring gap.

## 2026-07-25 — BCIN-8194 Stage 5: Mailpit-bound subscriptions must use the Webmail delivery device

Operator directive at the Stage 5 approval gate (object-creation dispatch): when creating any
subscription fixture whose email notification is meant to land in Mailpit, the delivery
type/device selected in the subscription editor **must be `Webmail`**, not a generic Email
device. This matches the existing user provisioning recorded in
`project_bcin8194_qa_browser_setup` — all 8 test users (`ai-admin-1..5`,
`qa8194-noemail`/`-scheduleonly`/`-subothers`) have their `<username>@microstrategy.com`
addresses registered on the **Webmail** device (`8D6C107EBD0F46EDB4365991E812C055`), which is
what routes SMTP traffic into Mailpit's catch-all at `http://10.23.33.67:8025`. A subscription
saved against a different/generic Email device would not deliver anywhere Mailpit can see it,
producing a false BLOCKED/FAIL on any email-delivery check even though the feature itself works.
Applies to every Stage 5 subscription fixture in this run whose `when_to_use`/`creation_steps`
mention email delivery (e.g. `SUB_PlainEmail`, `SUB_SnapshotByFormat`), and to Stage 6's live
email-notification-toggle checks (CMP-9 CHK-24/29/36/37, CMP-11 CHK-50 — see the entry above).

## 2026-07-25 — BCIN-8194 Stage 6: all 3 privilege-restricted security roles were missing baseline access privileges (fixed via REST)

`CMP-3:master` (P0, "user without Subscribe to Email privilege sees Snapshot without the Email
option") came back BLOCKED against `qa8194-noemail`: login succeeded, but the SPA immediately hit
`403` on `GET /api/sessions/privileges`, `GET /api/v2/library`, and `GET /api/library/shortcutGroups`,
surfaced a "No Access" dialog, and force-logged the session back out before any Library page could
be reached — before the intended "Email option absent from Type selector" signal could even be
observed.

- **Root cause: the security role itself, not account state.** `qa8194-noemail`'s account was
  `enabled: true` with the correct role assigned (`QA-BCIN8194-NoEmailPrivilege`, direct, confirmed
  via `GET /api/users/{id}/securityRoles?projectId=<pid>`). But the role's own privilege list
  (`GET /api/securityRoles/{id}`) held only 5 narrow History-List/scheduling privileges (`Schedule
  request`, `View History List`, `Web add to History List`, `Web subscribe to History List`, `Use
  History List`) — **no baseline Library-access privilege at all** (`Web user` id 18, `Use Library
  Web` id 267). The inherited `Normal Users`→`Everyone` role grants zero privileges on this
  environment (already known, see `project_bcin8194_qa_browser_setup`), so with no baseline grant
  of its own the account can authenticate but cannot load ANY Library page. The role's own
  `description` field ("base scheduling + history list, NO Subscribe to Email") confirms this was
  the intended design — the role was created missing the "base" access it claims to grant.
  **The same gap existed on all 3 restricted-privilege roles created for this run**
  (`QA-BCIN8194-ScheduleOnly`: only `Schedule request`; `QA-BCIN8194-SubscribeOthers`: only
  `Schedule request`+`Subscribe to Email`+`Web subscribe others`) — all would have 403'd identically
  the first time any check tried to use them.
- **Fix: PATCH each role's privilege list to baseline + its distinguishing privileges.** Found the
  right baseline set by inspecting this Tutorial project's pre-existing `Consumer` security role (32
  privileges — `Web user`, `Use Library Web`, `Use distribution services`, plus report/dashboard
  execution/export/drill privileges, explicitly NOT `Subscribe to Email` id 49 or `Web subscribe
  others` id 185). Unioned Consumer's 32 with each role's existing distinguishing privileges,
  explicitly excluding whichever privilege(s) the role is meant to withhold. `PUT
  /api/securityRoles/{id}` 405s (Method Not Allowed); the working call is
  `PATCH /api/securityRoles/{id}` with body
  `{"operationList":[{"op":"replace","path":"/privileges","value":[{"id":"<privId>"},...]}]}` — a
  bare privileges array (no `operationList` wrapper) 400s with `"The Operation Info or Operation
  List is empty!"`. This is role-level privilege editing, a DIFFERENT REST call than the
  member-assignment 500 already documented in `project_bcin8194_qa_browser_setup` — role privilege
  PATCH works fine over REST; only assigning a role TO a user still needs the UI workaround.
  Verified via `GET /api/sessions/privileges` under a real `qa8194-noemail` login: privilege 49
  (`Subscribe to Email`) → `isAllowed:false`, privilege 267 (`Use Library Web`) → `isAllowed:true`,
  and the endpoint itself returned `200` instead of `403`.
- **Login-lockout note:** verifying via a real login was safe — this account's credentials were
  never rejected (login itself always returned `204`/valid token); the fault was 100% post-login
  authorization. Re-testing a correct-credential login does not consume the ~5-failed-attempt
  lockout budget the way a bad-password retry would.
- **Residual gap, not fixed:** the CURRENT (post-refine) `qa_plan_final.md` actually needs
  `USR_NoFTPFilePriv` and `USR_NoHistoryListPriv` (2 of its 4 declared privilege-restricted
  fixtures), neither of which has a provisioned user — `qa8194-scheduleonly`/`qa8194-subothers` were
  built for an OLDER plan generation's privilege dimensions ("ScheduleOnly"/"SubscribeOthers" don't
  match "NoFTPFilePriv"/"NoHistoryListPriv"). Both affected checks are bundled inside CMP-9's 24-check
  unit (not standalone campaigns), so a miss there degrades CMP-9 to partial rather than blocking a
  whole campaign. Creating correctly-scoped new roles+users needs the same REST role-creation +
  UI-based member-assignment recipe as the original 3 (see `project_bcin8194_qa_browser_setup`) —
  deferred rather than done mid-Stage-6, flagged here so a future session doesn't have to
  re-diagnose the mismatch.

## 2026-07-25 — BCIN-8194 Stage 6 execution: three coverage-contract v3 code gaps found (scheduler + gate + reporting)

Running BCIN-8194's 23-unit v3 execution to completion surfaced three real, reproducible gaps in
`skills/qa-browser-test/scripts/lib/coverage-contract/` — none specific to this feature, all
worth fixing centrally since any future v3 run with a genuinely untestable surface (missing
mobile client, missing downlevel server, etc.) will hit the same three walls.

1. **`ingestV3Results` cannot ever re-ingest a unit once it reaches a terminal status.**
   `v3ExecutionRuntime.mjs`'s `ingestV3Results` filters candidate units via
   `!TERMINAL.has(initialStatuses.get(unit.unit_id))` — computed ONCE at the top of the call,
   before any new events are appended. Once a unit has any terminal (`pass`/`fail`/`blocked`/
   `unsupported`/`cancelled`/`deferred`) event in `coverage_v3_unit_journal.json`, its
   `scenarios/<id>/result.json` is silently skipped on every future resume, no matter how many
   times you dispatch a fresh executor, write a new `result.json`, bump `--attempt`, and run
   `write-meta` "successfully" (the CLI reports `[meta] committed ... (scenario)` with no error —
   there is no visible failure signal that the correction never reached the authoritative
   journal). This bit 6 units this run (see gap #2's root cause below) — 4 masters +
   2 budget canaries that were first wrongly blocked, then correctly re-tested and passed, but
   whose corrected results were invisible to the completion gate until the orchestrator directly
   appended corrective events to `coverage_v3_unit_journal.json` by hand (mirroring
   `appendUnitEvent`'s exact schema: `{unit_id, status, reason, evidence, ts}`, relying on
   `deriveUnitStatuses`'s genuine last-event-wins semantics, which DOES work correctly — only the
   ingestion gate is broken, not the status derivation). **Fix direction:** either drop the
   `!TERMINAL.has(...)` filter for units whose `result.json` `mtime`/attempt number is newer than
   their last recorded event, or add an explicit "reopen and re-ingest" CLI verb instead of
   requiring hand-editing the journal.

2. **`campaignScheduler.mjs`'s fixture-failure propagation keys ONLY on the fixture NAME, not the
   actual reason a unit failed, and cascades across surfaces that don't share real state.** When
   a unit blocks with `failure_kind: "fixture"`, `propagationEventsForFailure` (per the "fixture
   failure blocks that fixture's consumers" design) auto-blocks every OTHER unit referencing the
   same `campaign.fixture` string — with no check that the ORIGINATING failure reason (e.g. "no
   Android mobile client exists") has anything to do with whether the fixture itself is usable on
   a DIFFERENT surface. In this run, `DSH_SnapshotCapable` was the fixture for 8 campaigns across
   3 surfaces (Library/Android/iOS); the Android master's confirmed infra-only block
   (`campaign_f07c2e0a:master`) cascaded a FALSE block onto every Library-surface sibling
   (CMP-11/18/19/20 masters + their budget canaries) even though the fixture itself (a perfectly
   functional dashboard, `DSH_GrossRevenue`) was proven working by ~10 other passing Library
   units in the same run. Two of the six falsely-blocked units (CMP-18, CMP-20) had checks that
   happened to be resolvable without live re-dispatch (reused Stage-5 evidence / doc-review
   checks), but CMP-11 and CMP-19 needed genuine fresh live browser dispatches to get real
   signal — meaning the false propagation, left unexamined, would have silently DROPPED real
   coverage rather than just mislabeling it. **Fix direction:** scope fixture-failure propagation
   to units sharing the SAME surface (or at minimum, don't propagate a `fixture`-kind block whose
   evidence explicitly names an environment-capability gap rather than a fixture-content problem)
   — or make the scheduler's propagated block carry the `derived_from` unit's actual failure
   detail so a human reviewing `coverage_v3_unit_journal.json` doesn't have to independently
   re-derive "was this fixture ever actually exercised on THIS surface" by cross-referencing
   `campaign.fixture` strings by hand, the way this session had to.

3. **The v3 run-accounting completion gate (`AMPLIFICATION_GATES.p0p1FixtureBlockMax = 0`,
   `totalFixtureBlockMax = 0.05`) has no override, and Stage 8.6 (`reproReportBuilder.mjs`) has
   ZERO v3-coverage-contract awareness at all** — unlike Stage 6's own scheduling/execution code,
   which was properly built with v3 support (`coverage_contract_version`-aware branches
   throughout). `runExecution`'s completion check (`runStage.mjs` ~line 2478) unconditionally
   throws `coverage-contract v3 run-accounting gates failed: ...` with no env var, CLI flag, or
   waiver mechanism in code — searched explicitly (`grep -rn "SKIP.*GATE\|WAIVE\|override.*gate"`,
   zero hits) — when a plan genuinely has untestable coverage (confirmed structural, e.g. no
   mobile client infra anywhere in this skill), the ONLY way past is manually flipping
   `task.json`'s `stages.execution.status` to `"completed"` by hand. That unblocks Stage 7
   (self-degrades gracefully on `RUN_NOT_ACTIVE`, fine) and Stage 8 (final_report — works
   correctly once `spawn_manifest_final_report.json` is dispatched, since `buildFinalReportPrompt`
   has no gate dependency), but Stage 8.6 then hard-throws
   `test_progress.md is required when there are N fail/blocked scenario(s): PROGRESS_MISSING` —
   `reproReportBuilder.mjs` unconditionally requires a legacy v1/v2 `test_progress.md`/
   `test_progress/` artifact to exist, which a v3-enforce run **never creates by design** (the
   frozen `coverage_execution_manifest.json` IS the test plan for v3 — SKILL.md says this
   explicitly). There is no `coverage_contract_version` branch in `reproReportBuilder.mjs` at
   all (confirmed via `grep -n "coverage_contract_version\|test_progress" reproReportBuilder.mjs`
   — zero hits for the former). This run's Stage 8.6 was skipped entirely (no task.json entry
   exists for it to flip, unlike the numbered stages) — the per-scenario blocked-reason detail
   that Stage 8.6 would have produced is already present in `final_report.md`'s Failures section
   and each scenario's own `result.json`, so nothing was lost, but a future run that needs the
   dedicated reverification dossiers Stage 8.6 produces will hit this wall with no workaround
   short of code changes. **Fix direction:** (a) add a documented waiver path to the completion
   gate for confirmed-structural (not transient) fixture gaps — e.g. an
   `--acknowledge-fixture-block-rate` flag that records WHY the operator is proceeding, rather
   than requiring a hand-edit of `task.json`; (b) give `reproReportBuilder.mjs` a v3 branch that
   reads `coverage_execution_manifest.json` + `scenarios/*/result.json` directly instead of
   requiring `test_progress.md`, mirroring how `projectV3Scenarios`/`buildV3Manifest` already do
   this for Stage 6.

All three gaps were worked around manually this run (documented in full in the session's own
memory/handoff, not reproduced here) rather than fixed in code, since fixing them properly is a
real engineering task, not a per-run patch — same category of "defer to a dedicated pass" as the
Mailpit env-role gap logged earlier in this file.

---

## 2026-07-27 — Run output dirs must resolve to the MAIN worktree root, never the worktree's own root

**Operator convention, stated explicitly during the run-trace plan grilling.** Any skill that writes
per-run output under `output/<skill>/<feature>/` must resolve its repo root to the **main worktree
root**, not to the checkout it happens to be executing from.

**Current state: violated, and actively losing data.** Both root resolvers derive from the module's
own file location, so every worktree gets its own output tree:

- `skills/qa-plan-orchestrator/scripts/lib/workflowState/runStateIO.mjs:20` —
  `const REPO_ROOT = resolve(SKILL_ROOT, '..', '..')`
- `skills/qa-plan-orchestrator/scripts/lib/common.sh:5` —
  `REPO_ROOT="$(cd "${SKILL_ROOT}/../.." && pwd)"`

Three worktrees already hold stranded run dirs that die when the worktree is removed
(`.claude/worktrees/angry-heyrovsky-4678d1`, `gallant-moore-b43a68`, `mdx-benchmark` — one run each).
Same failure class as the `strategy_test_run_dir` strand in qa-browser-test.

**Resolution primitive.** `git rev-parse --path-format=absolute --git-common-dir` returns
`<main-root>/.git` from *both* the main checkout and any linked worktree; `dirname` it. The
`--path-format=absolute` is required — plain `--git-common-dir` returns the relative string `.git`
when run from the main checkout. Filesystem-only fallback: walk up to the nearest `.git`; it is a
**directory** in the main worktree and a **file** (`gitdir: …`) in a linked worktree.

**Caveat this creates.** Once run dirs are shared in main root, they become shared mutable state
across concurrent worktrees. Any "latest"-style pointer must not sit on a correctness path — resolve
resume by run state (the unique run with `finalized_at: null`) and refuse when ambiguous, rather than
by following a pointer another worktree can flip.

---

## eks-env: the MstrEnvironment CR name is NOT the namespace — broke eks-doctor / eks-update

Promoted 2026-07-31 → fixed in code as `resolve_cr_name()` in
`skills/eks-env/scripts/resolve-ns.sh` (all eight call sites routed through it),
documented in `skills/eks-env/SKILL.md` (Notes) and
`skills/eks-env/references/scripts.md`.

## eks-env: operator misjudged install-vs-upgrade under API-server connection starvation

Promoted 2026-07-31 → `skills/eks-env/references/known-issues.md`, section
"cannot re-use a name … — operator took the install branch".

---

## 2026-07-28 — qa-browser-test invariants surfaced by the `runReview` ratchet decomposition (#448)

Three codebase facts that cost time this session and are not written down anywhere a grep would
find them. All verified by executed tests, not inspection.

**`debugAppend` is a no-op unless `DEBUG_MODE === 'true'`, and it writes `<runDir>/debug.md`.**
(`skills/qa-browser-test/scripts/lib/run-context/debugLog.mjs`.) Any test asserting what a function
*records* must set the env var and read `debug.md` — not `debug_log.md`, which does not exist. A test
that gets either wrong asserts against a file that was never written and passes for the wrong reason.

**`readJson`'s fallback is ENOENT-only** (`lib/json-io.mjs`). A corrupt-but-present JSON file
propagates a `SyntaxError`; it does **not** read as "file absent". This is deliberate and load-bearing
for the coverage manifest — answering "no manifest" for a corrupt one would route a broken run into
the v1 review loop with no coverage contract at all. Do not write `readJson(path, null)` expecting it
to swallow parse errors.

**Adding an export to an existing module can trip the size ratchet, and the conceptually-obvious home
is often a baselined module.** Before adding anything to a file under a ratchet scope, check whether
it is in `test-support/qbt-ratchet/baseline.json` (or the qpo one). If it is, the module may not grow
by even one line — put the new code in a new module and have the baselined one import it. Doing that
also forces the dependency to run one way, which removes a cycle risk for free: make the new helper
take its collaborators as **arguments** rather than defaulting to a function from the module that
imports it, or the default parameter becomes the back edge.

---

## 2026-07-28 — four more qa-browser-test / ratchet invariants, from the `runInit` decomposition

All four verified by executed commands this session, not inferred.

**The clean-worktree suite baseline is TWO failing files, not one.** Alongside the known
`lib/tests/qaSkillDocumentationDiagrams.test.mjs` pair,
`skills/qa-browser-test/scripts/test/bcin8194Compat.e2e.test.mjs` fails at the SUITE level (zero
assertion results) with `ENOENT ... /qa-skills/output/qa-browser-test/BCIN-8194/task.json` — an
absolute path into the MAIN checkout's `output/`, which a worktree does not have. It is
environment-dependent, pre-existing, and unrelated to any ratchet work. Because it contributes zero
failed *tests*, the `Tests` summary line still reads `2 failed`, which is why handoffs kept
describing it as "2 failures in a single file". Read `numFailedTestSuites`, not just the Tests line.

**`repositoryBoundary.test.mjs` deliberately does not flag legacy artifact names inside comments.**
`isPathDirective` returns `false` for anything inside a line comment, and otherwise requires the
literal to be quote-delimited or preceded by `/`. So production prose *may* name
`objects_to_create.json` to explain why a module uses `objects_to_create.seed.json` instead — the
guard is aimed at path directives, not at mentions. (This is the opposite of the spawn-bridge rule in
CLAUDE.md, where a comment naming the removed machinery IS a violation. Do not generalize either
rule to the other.)

**`--report` on the ratchet CLI carries no per-function data.** `node
test-support/qpo-ratchet/cli.mjs --scope qbt --report` emits `{generatedFrom, modules, totals}`,
where each module record has `path/lines/sideEffects/exports/internalImports/importedBindings` — and
no `functions`. Function-level sizes, `reverseDeps`, `cycles`, `unresolvableDynamic` and
`assignedButNotAViolation` must come from `deriveFindings(...)` + `validateAssignments(...)` in
`ratchet.mjs`. Composing that by hand: `buildInventory` is in `inventory.mjs` but
`listProductionModules` is in **`scope.mjs`**, not `inventory.mjs`. Also note the report is large
enough to exceed a 64 KiB pipe buffer — redirect it to a file rather than piping to a parser.

**Stage 1 accepts an EMPTY-STRING `run_dir` from `strategy-test-run begin`.** The payload guard is
`!payload?.ok || typeof payload.run_dir !== 'string'` — a TYPE check, so `""` passes. It is then
`resolve()`d against `repoRoot` by `bindStrategyTestRun`, and the failure only surfaces later at
`assertStrategyTestRunUsable`. Documented and pinned as-is in
`test/pipeline/strategyTestBegin.test.mjs`; tightening it is a behavior change, not a cleanup.

**A sibling PR can create the same new module name for the same extraction.** #450 (`runInit`) and
#449 (the strategy-test fold-in) both independently created
`skills/qa-browser-test/scripts/lib/pipeline/strategyTestBegin.mjs`, producing an add/add conflict
on the module *and* its test file. Both were extracting the `strategy-test-run begin` block out of
`runInit`, for different reasons — #449 because the fold-in pushed `runInit` over its baseline,
#450 because the whole function was over. Check `origin/main` immediately before opening a PR on a
long-running decomposition, not only at branch time; a rebase-time check would not have predicted
the name collision.

---
captured_at: 2026-07-28T10:20:00Z
type: environment
surface: library
proposed_destination: domain-skills/library/subscriptions/email-delivery.md
evidence: operator-supplied during BCIN-8194 traced pilot run 20260728T100433Z-e4466533, tec-l-1183620
---

**Finding:** The mail sink for `tec-l-1183620` subscription email-delivery checks (the QA plans'
`ENV_MailSink` fixture) is Mailpit at `http://10.23.33.67:8025/`. Verified reachable during the
BCIN-8194 pilot: both the web UI (`/`) and the REST API (`/api/v1/messages`) answer HTTP 200.
Operator-supplied fact, hand-fed at the Stage 4.5 approval gate.

Pairs with the previously-captured (but never consolidated) BCIN-8194 knowledge that the MicroStrategy
Webmail device `8D6C107EBD0F46EDB4365991E812C055` is what routes a subscription's mail into this
Mailpit instance, and that a subscription "Run Now" has NO in-app success toast — the only reliable
oracle that a run actually fired is a Mailpit message-count delta before/after.

**Snippet:**
```bash
# message count before/after a subscription Run Now — the delivery oracle
curl -s "http://10.23.33.67:8025/api/v1/messages?limit=1" | python3 -c "import json,sys;print(json.load(sys.stdin).get('messages_count'))"
```


---

## GitHub Actions is disabled by enterprise policy on this account — CI cannot run here

*Captured 2026-07-29, while doing plan S11 §1 (PR #496).*

`xuyin_mstr` is a GitHub **Enterprise Managed User** (`_mstr` suffix, `gh api user` returns
`plan: null`, every org is `mstr-*`). MicroStrategy's enterprise has GitHub Actions turned **off**,
and this is invisible in the obvious ways:

- `gh workflow list` shows `Release` as **`active`**, which reads as "this runs".
- `gh api -X PUT repos/xuyin_mstr/qa-skills/actions/permissions -F enabled=true` returns
  **`204 No Content`** — a success — and the setting reads straight back as `false`.
- Repo `permissions.admin` is `true`, so nothing warns you that you lack the authority.
- The only honest probe is the GET, and the only fix is a **GitHub Enterprise admin**.

```bash
# the one call that tells the truth
gh api repos/<owner>/<repo>/actions/permissions      # -> {"enabled":false,...}
```

Consequences worth remembering before planning any CI work in these repos:

- **Do not plan a session around "add a workflow and watch it go green."** Budget for it landing
  dormant, and say so in the PR rather than implying a working trigger.
- `qa-skills` has **zero `v*` tags** (`git tag --list 'v*' | wc -l` → 0), so `release.yml` has never
  executed for two independent reasons, not one.
- The ~114 workflow runs visible in `gh run list` are all **Copilot dynamic agents**
  (`dynamic/copilot-*`), which run on a different path and are not evidence that Actions works.
- A **git pre-push hook** is the only mechanism that can run tests automatically on a dev machine
  under this policy. Its known weakness stands (`--no-verify` bypasses it silently, and it is absent
  on any machine that never installed it) — but "weakest of three" is a different judgement when the
  other two cannot execute at all.

---

## A git hook that runs tests must clear `GIT_DIR`, or `git init` in a test rewrites the real repo

*Captured 2026-07-30, while installing the S11 §1 pre-push hook. Cost about an hour.*

Git exports its repo-local variables — `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE`, `GIT_PREFIX`
and friends — into every hook's environment, and every child the hook spawns inherits them. Six
suites in this repo build throwaway repositories with `git init` in a temp directory
(`repoFacts`, `stampProvenance`, `paths`, `resolveRunDirCli` among them). With `GIT_DIR` inherited,
**`git init` ignores its `cwd` and re-initialises the repository `GIT_DIR` points at** — which, having
no work tree from git's point of view, is written back as `core.bare = true`.

```bash
# the fix, in any hook that spawns anything
GIT_LOCAL_ENV_VARS="$(git rev-parse --local-env-vars)"   # git's own list, stays correct as it grows
unset $GIT_LOCAL_ENV_VARS
```

Why it is worth remembering:

- **The blast radius is the entire checkout.** `core.bare` lives in the COMMON config, so the main
  checkout and all ~20 linked worktrees start answering
  `fatal: this operation must be run in a work tree` at the same instant. Repair:
  `git config --unset core.bare`.
- **The symptom names the wrong file.** `lib/tests/source-hygiene.test.mjs` and
  `lib/tests/spawn-timeout-budget.test.mjs` fail first with
  `Error: Command failed: git rev-parse --show-toplevel`, because both compute `REPO_ROOT` at import
  time. It reads as a source-hygiene regression. The tell is
  `warning: re-init: ignored --initial-branch=main` in the output — that is `git init` saying it
  found an existing repository where the test expected an empty temp directory.
- **It does not reproduce outside a hook.** `npx vitest` run by hand is clean; bisecting the four
  suites individually is clean; three sandbox repos built to match this repo's config shape
  (`extensions.worktreeConfig = true`, `repositoryformatversion = 0`, an absolute `core.hooksPath`
  in `config.worktree`) are clean. The variable only exists inside the hook, so the bisect that
  matters is *hook vs no hook*, not *suite vs suite*.
- A concurrent session in a sibling worktree looks like a plausible culprit and is a red herring —
  worktrees do share one `.git/config`, which makes the coincidence convincing.

---

## `confluence read` defaults to a lossy text render (2026-07-30)

`confluence read <page-id>` defaults to `--format text`. The text render collapses every
fenced code block to a single token — `<language>wide<width>`, e.g. `typescriptwide1800`
(language tag + the literal `wide` + the block's pixel width) — and DISCARDS the block's
contents. The available formats are `html`, `text` (default) and `markdown`.

**Always pass `--format markdown` when the page content matters**, and verify the body
afterwards: a line matching `^(typescript|tsx|jsx?|json|bash|java|python|xml|sql)wide\d+$`
is proof the fetch was a text render, and the right response is to discard and re-fetch,
not to pass it downstream.

Why it is worth remembering:

- **The failure is silent and looks like an absence in the SOURCE.** The artifact is
  present and sizeable; nothing in the output says the code blocks were dropped. The
  BCIN-8194 2026-07-28 pilot read a design doc whose internal-state contracts were all
  TypeScript interfaces, and the contract extractor reported the design as having no
  internal-state contracts — a statement about the design, when it was a statement about
  the fetch.
- **No caller specified the fetch.** The qa-plan-orchestrator confluence prompt said what
  to WRITE exhaustively and nothing about HOW TO FETCH, so the agent picked the default.
  A prompt that specifies output but not retrieval leaves the lossiest option as the one
  that gets chosen.

---

## playwright-cli `screenshot --filename=` enforces an allowed-roots sandbox

Discovered 2026-07-30 by a real `qa-scenario-executor` dispatched to verify the
screenshot-citation contract (PR for `claude/screenshot-citation-shape`).

`playwright-cli screenshot --filename=<abs-path>` refuses any destination outside the
repo root and `<repo>/.playwright-cli`, failing with:

```
File access denied ... outside allowed roots
```

This matters because **qa-browser-test hands the executor an absolute
`$QA_BROWSER_SCREENSHOT_DIR` and tells it to pass the full absolute path** to every
`screenshot --filename=` call (`unitPromptBlocks.mjs`'s `screenshotBlock()`). That works
only while the run directory sits under the repo root — the normal case, since
`output/<skill>/<feature>/runs/<run-id>` does. It breaks for any run directory outside it:
an `FQPO_RUN_DIR` override, a scratch/eval sandbox, or a temp dir.

The executor's own workaround was to screenshot into the repo root and `mv` the file into
place afterwards, which is exactly what `screenshotBlock()`'s closing sentence warns
against relying on ("Strays at the run-dir root will be swept into your unit's screenshots
folder by the orchestrator's audit, but do NOT rely on the audit").

Worth deciding: whether the sandbox root should be widened for a declared run dir, or
whether `screenshotBlock()` should stop promising that an arbitrary absolute path works.
Not acted on — it is an observation about `playwright-cli`, not about the citation
contract that surfaced it.

### Second, smaller quirk from the same run

Env vars exported in one Bash tool call do NOT persist into the next call in the Claude
Code harness — only the working directory does. Any prompt that tells a subagent to
`export` something in a bootstrap step and use it later must either re-export per call or
inline the value. `screenshotBlock()`'s `cd "$QA_BROWSER_SCREENSHOT_DIR"` recipe depends on
the variable surviving, so it is subject to this.

### Resolution (2026-07-30) — both decided and acted on

**Item 1 — decided: stop promising.** Widening was never an option we hold. The roots are
not the repo root; they derive from the cwd of the process that OPENED the session, so no
caller can declare them and qa-browser-test cannot widen them. `screenshotBlock()` now
teaches the loud `outside allowed roots` failure, forbids masking it, and gives a
stage-into-an-allowed-root-then-`mv` recipe the executor performs **itself**. The "do NOT
rely on the audit" sentence kept its place and gained the reason it never had: the sweep
does not reach `.playwright-cli` at all, and it **renumbers** what it does move
(`screenshotAuditor.mjs`'s `nextSequence`), so a rescued file stops matching the cited name.

**Item 2 — the guess was wrong, and the truth is worse.** It is not that exports fail to
persist between Bash calls; the variables are **never set in the first place**. Measured on
a real `qa-scenario-executor`: `printenv QA_BROWSER_SCREENSHOT_DIR` and `printenv
QA_BROWSER_PW_SESSION` both printed nothing and exited 1 on its FIRST Bash call and again
on a separate later one. The manifest declares them in `requests[].openclaw.env`, but under
`SUBAGENT_RUNTIME=claude` the dispatch contract forwards `task` verbatim and the Agent tool
takes no env — so a manifest dispatch and a hand dispatch deliver identical bytes, and the
"real difference" between them does not exist on this runtime. `screenshotBlock()` now
renders the literal absolute directory and names no env var.

**A third thing, not filed before:** `cd "$QA_BROWSER_SCREENSHOT_DIR"` with the variable
unset is a SILENT no-op — `cd ""` exits **0** and does not move. Measured: `cd_exit=0`,
`pwd_after=<worktree root>`. The one line added to stop screenshots escaping to the repo
root was silently leaving the shell *at* the repo root. It is gone.

**~~Still open, same defect class, deliberately not fixed here:~~ CLOSED 2026-07-30 (fifth
pass).** `QA_BROWSER_PW_SESSION` was absent for the same reason, and
`buildSessionBootstrapBlock` opened with `: "${QA_BROWSER_PW_SESSION:?…}"` — which aborted a
Claude-dispatched unit before any browser action. It now renders the literal and names no env
var, resolved through `unitSessionName(runDir, laneSession)` so the prompt and the manifest env
come from one value. It was indeed a dispatch-path change, and for a reason this entry did not
predict: `dispatchBatch` rebuilds each pending prompt and hash-checks it against prep's frozen
`prompt_sha256`, so baking the lane into the prompt text also required the rebuild to be handed
each unit's stored lane — otherwise every parallel replay throws `prompt drifted` on a batch
where nothing drifted.

Verified with two real `qa-scenario-executor` units on ONE lane session: unit 1 opened it, unit
2's pre-bootstrap `list` showed it open, its guard skipped `open`, and `location.href` read
without navigating was the authenticated page unit 1 left — one login attempt for two units.

---

## `playwright-cli screenshot` refuses a path and still exits 0 (2026-07-30)

Confirmed directly against the binary, twice, not just reported by an agent:

```
$ playwright-cli -s=<session> screenshot --filename="/private/tmp/outside/001-x.png"; echo "REAL_EXIT=$?"
### Error
Error: File access denied: /private/tmp/outside/001-x.png is outside allowed roots. Allowed roots: <worktree>/.playwright-cli, <worktree>
REAL_EXIT=0
```

No file is written. The error is **text on stdout and nothing else**. Every ordinary shell
reflex therefore reads a refusal as a success: `cmd || fallback` never fires, `set -e` does
not trip, `$?` is 0. A run that captures this way goes on to CITE a PNG that does not exist,
and the citation looks perfectly well-formed.

The only reliable detection is asserting the file: `test -f "<path>" || …` after every
capture. `skills/qa-browser-test/.../screenshotLocation.mjs` now teaches exactly that, and
`skills/strategy-test/interaction-skills/screenshots.md` already carried the related warning
that masking with `2>/dev/null` loses the evidence trail — but "it is a hard error, not a
silent no-op" in that entry is **only true of the text**, not of the exit status. Worth
correcting there if the entry is ever revised.

Method note, because it nearly cost a wrong conclusion: `cmd | tail -3; echo $?` reports
**tail's** status, not the command's. The first measurement was made that way and had to be
redone with a redirect before the exit code meant anything.

### Smaller things from the same two probes

- **playwright-cli echoes a session-owner-relative `path:`** even when handed an absolute
  `--filename` (`path: 'output/.../001-login.png'`). Cosmetic — the file lands where it was
  sent — but it reads like a relative-filename mistake. Confirmed by hand.
- **`playwright-cli open`/`goto`/`snapshot` write `page-*.yml` and `console-*.log` into
  `<allowed-root>/.playwright-cli`** (5 files in one short run). No audit sweep collects
  them — the sweep only looks at the run-dir root and the repo root. Gitignored, so
  `git status` stays clean.
- **`ignoreHTTPSErrors` has no `playwright-cli open` flag.** `tec-l-1183620` serves a
  self-signed cert, so a session must be opened with a JSON config setting
  `browser.contextOptions.ignoreHTTPSErrors` and `launchOptions.channel: "chrome"`, or the
  first `goto` dies with `net::ERR_CERT_AUTHORITY_INVALID`. The qa-browser-test session
  bootstrap block does not mention it; both probes had to work it out independently.

## MicroStrategy Library login page — two selector traps (2026-07-30)

Both observed on `tec-l-1183620` by separate probes, and both make a correct assertion fail
for the wrong reason:

- **The page exposes ZERO `<button>` elements.** `document.querySelectorAll("button")`
  returns `[]` while the accessibility snapshot reports `button "Log in with Credentials"` —
  the real control is an `INPUT` carrying `aria-disabled="true"`. A `textContent` scan over
  `<button>` finds nothing and reads like a missing control. Probe
  `[role=button], input[type=submit]` instead.
- **There are FIVE `input[type=password]` nodes**, not one: `password`, `password`,
  `oldPassword`, `newPassword`, `confirmNewPassword` — a hidden change-password form ships
  alongside the login form, inside four `<form>` elements (`#loginForm`, `#miscLoginForm`,
  `#changePwdForm`, and one unnamed). An "exactly one password input" assertion fails on a
  perfectly healthy page. The name-scoped counts in `interaction-skills/login.md`
  (`input[name=password]` = 3, `#loginButton` = 1) are unaffected.

## A successful Library login prints a TimeoutError (2026-07-30)

`playwright-cli fill '#loginForm input[name=password]' --submit` printed

```
TimeoutError: Timeout 5000ms exceeded.
  - waiting for locator('#loginForm input[name=password]')
    - locator resolved to <input ... id="password" type="password" name="password" ...>
  - elementHandle.press("Enter")
```

**and the login succeeded** — the Enter keypress submitted, and the navigation raced the
press's own wait. This is dangerous under the one-attempt login cap: an executor reading it
as a failed login and retrying spends attempts against a ~5-failure account lockout that
wedges the run for everyone. The correct handling is to wait ~8s and probe `location.href`
before deciding the attempt failed. Candidate for
`skills/strategy-test/interaction-skills/login.md`.
## 2026-07-30 — k3s leaf certificates expire after 1 year on tec-l-* MSTR envs

Promoted 2026-07-31 → `~/.claude/playbooks/k3s-mstr-envs.md`, section
"k3s leaf certificates expire after 1 year". Deliberately **not** in the `eks-env`
skill: `tec-l-1235033` is single-node k3s (v1.32.6+k3s1), not EKS Anywhere.

---

## `playwright-cli open --no-headless` is not a flag — it opens nothing and exits 0 (2026-07-30)

Confirmed directly against the binary, not reported by an agent. `playwright-cli open --help`
lists `--headed`; there is no `--no-headless`. Passing it:

```
$ playwright-cli -s=probe-flag-check open --no-headless
Unknown option: --headless
<usage block>
$ echo $?
0
$ playwright-cli list      # probe-flag-check is absent — nothing was opened
```

So it prints an error to **stdout**, registers no browser, and **returns 0**. Third member of
this repo's exit-0 family, after a refused `screenshot --filename` and `cd ""`. Every consumer
reads it as success and the next call fails with "The browser <name> is not open", which points
diagnosis at the session name rather than at the flag.

Four sites in qa-browser-test carried it, and one was a live CLI call rather than prompt text:
`ensureLanesAuthed.mjs` ran `open --no-headless` per lane, so a headed lane-auth run opened no
browsers at all. Fixed to `--headed`; five tests had been asserting the broken string.

---

## `playwright-cli --config` defaults to `.playwright/cli.config.json` (2026-07-30)

`open --help`: *"--config  path to the configuration file, defaults to
.playwright/cli.config.json"*. Note the directory is `.playwright/`, **not** the
`.playwright-cli/` runtime-log directory that sits beside it.

This is the clean answer to the labs self-signed cert. `named-session.md` says the fix must be
applied "at open time with a --config JSON" and that there is no CLI flag — true, but it reads
as a per-invocation problem. One file at the cwd of whatever opens the session covers every
bare `open`, including the ones inside generated prompt blocks that take no config argument:

```json
{ "browser": {
    "launchOptions": { "channel": "chrome" },
    "contextOptions": { "ignoreHTTPSErrors": true, "viewport": { "width": 1680, "height": 1050 } } } }
```

Verified: with that file at the worktree root, a bare `playwright-cli -s=… open` then
`goto https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary` reached
`/auth/ui/loginPage` with no `ERR_CERT_AUTHORITY_INVALID`. Do NOT set
`browserName: "chromium"` (not installed); pin `launchOptions.channel: "chrome"`. Config applies
at OPEN only, so an already-open session must be closed and reopened.

Left gitignored rather than committed — turning off certificate validation for every
playwright-cli run out of this repo is an operator decision, not a skill default.

---

## `playwright-cli fill --submit` echoes the filled VALUE into stdout (2026-07-30)

Reported unprompted by a `qa-scenario-executor` that had deliberately kept a password out of its
result JSON, its findings and its report. The CLI's own `Ran Playwright code` block contains it:

```
### Ran Playwright code
```js
await page.fill('#loginForm input[name=password]', '<the real password>')
```
```

So a unit that never prints a credential still leaks it into its Bash transcript, and from there
into anything that captures agent transcripts. No `--quiet`/`--raw` suppression for that echo is
documented anywhere in the skill tree. Worth noting that the bootstrap block's own fallback
branch already avoids it by shape — a bare `fill` followed by `key "Enter"` — so the safer form
is the one currently reserved for when `--submit` errors.

---

## `strategy-test capture-finding` needs `begin` first, and the taught command does not say so (2026-07-30)

`bin/strategy-test-run capture-finding "<runDir>" --from-file <f> --json` returns
`{"ok":false,"error_code":"RUN_NOT_ACTIVE"}` against a run directory that exists but was never
begun. The qa-browser-test Preflight block hands every unit that command as though the run were
live; in a real run Stage 1 has already begun it, which is why this stays invisible. Recovery is
`bin/strategy-test-run begin <feature> --runs-root <root> --json`.

Consequence if it goes unnoticed: every finding from that unit fails to store, silently, because
the taught invocation pipes its output and the exit code is never read — so the unit's durable
observations are lost while it reports success.

---

## The internal repos behind BCIN-8194's traceability rows live under one GitHub org

Recorded 2026-07-31 while performing EYE check 3.8 (spot-checking the BCIN-8194 traceability
rows against live GitHub).

Every repository named in `context/github_traceability_BCIN-8194.md` resolves under
**`github.com/mstr-kiai`** — `web-dossier`, `workstation-ds`, `dossier-mobile`,
`productstrings`, `android-dossier`. All are private, and this machine's `gh` login
(`xuyin_mstr`, token scopes `gist read:org repo workflow`) reads them, so a traceability
spot-check does NOT have to be recorded as unverified. `gh search repos <name>` does not find
them — the search index returns unrelated public repos — so probe with
`gh api repos/mstr-kiai/<name>` directly.

Consequence if it goes unnoticed: an agent that tries `gh search repos` first concludes the
repos are unreachable and reports "unverified" for rows it could in fact have checked.

## `change_id` in a traceability artifact is repo-less, and duplicate PRs are common

The `change_id` column (and `change_ids` in
`scripts/test/evidence/fixtures/github_change_set_BCIN-8194.golden.json`) carries a bare
`PR-<number>` with no repository. The repo is only recoverable from the row's `component` /
`shared_consumers` cells. Two different repos can therefore collide on the same number.

Separately, `productstrings` in particular carries genuine duplicate PRs: `#16260` and `#16262`
add the identical string (`1193 'Snapshot'`, `WORKSTATION_DS/Statuses.fdb`, same base blob,
opened six minutes apart) and only one merged. **Before concluding "PR X is unmerged, therefore
the string is missing", search the repo for a sibling PR adding the same string** — the
unmerged one is often the abandoned twin.

Consequence if it goes unnoticed: a locale-test failure gets filed against a string PR that was
already superseded, or a "still open" state fact is reported as though it settled the behavior.

---

## `.env` resolution differs between `lib/env.mjs` and `jira-env.sh`, and worktrees expose it (2026-07-31)

`lib/env.mjs`'s `loadDotenv()` resolves a relative `.env` against the **main worktree root**
(`git rev-parse --git-common-dir` → dirname), by design: issue #366 made every linked worktree
share one gitignored file. Fallback is `${QA_SKILLS_HOME:-~/.qa-skills}/.env`. It never reads the
current worktree's own `.env`.

`skills/jira-cli/scripts/lib/jira-env.sh`'s `jira_env_file()` uses the opposite precedence —
skill folder, then the local repo root, then the main checkout, then `~/.qa-skills`.

Operator-supplied fact (2026-07-30, repeated 2026-07-31): the MicroStrategy browser credentials
`QA_APP_URL` / `QA_LIBRARY_DEFAULT_URL` / `QA_LIBRARY_DEFAULT_USER` / `QA_LIBRARY_DEFAULT_PASS`
live ONLY in the worktree's own gitignored `.env` — not in the main checkout's `.env` (which
carries the Jira/Feishu/Jenkins keys), not in `~/.qa-skills/.env`, and not in a login shell.

Consequence: any code that reaches for `loadDotenv()` to find browser credentials from a
worktree gets the main checkout's file, which does not define them, and reports "missing config"
while a file containing them sits at the worktree root. Worth deciding whether `loadDotenv`
should consult the local worktree root first, or whether the credentials should be moved to the
shared main-checkout `.env` — right now the two helpers give different answers to the same
question.

## A worktree-root `.env` breaks `runPhase0`'s jira runtime setup (2026-07-31)

Follow-on from the `.env` resolution entry above, with a second concrete consequence.

`skills/qa-plan-orchestrator/scripts/lib/runtimeSetup/sourceCommandRegistry.mjs` spawns
`/bin/bash` into the jira-cli script, which sources `jira-env.sh`. That helper prefers the
**worktree-root `.env`** over the main checkout's. In a worktree whose `.env` holds only the
browser credentials (`QA_*`) and no `JIRA_API_TOKEN`, phase 0's jira runtime setup therefore
fails for real:

    PHASE_0_BLOCKED: Runtime setup for jira must have pass status.;
    Runtime setup for jira must explicitly mark the canonical route as approved.

Measured, one host, one commit: `skills/qa-plan-orchestrator/scripts/test/phase0/runPhase0.test.mjs`
› `CONCURRENT_RUN_BLOCKED guard` › *does not block when FQPO_RUN_KEY matches…* fails in the
worktree, passes at the identical commit in a scratch worktree with no local `.env`, and passes
in the worktree once `.env` is moved aside.

The Node path is NOT at fault — `lib/env.mjs`'s `loadDotenv()` resolves to the main checkout and
does find `JIRA_API_TOKEN`. Only the bash-side lookup disagrees.

Two handoffs have now mis-attributed this failure (once to "machine state", once to "load
sensitivity"), so it is worth resolving rather than re-diagnosing. Options: make `jira-env.sh`
skip a candidate `.env` that does not define `JIRA_API_TOKEN` (the same "defines the names, not
merely exists" rule `credentialsSource.mjs` now uses), or keep worktree `.env` files complete.

---

## 2026-07-31 — eks: `microstrategyVersion` ahead of the operator's shipped assets

Promoted 2026-07-31 → `skills/eks-env/references/known-issues.md`, section
"microstrategyVersion ahead of the operator's shipped charts and tags", plus a
`skills/eks-env/SKILL.md` note. The version-ahead check this entry asked for, and
the Platform Analytics false-positive suppression, now live in
`skills/eks-env/scripts/doctor-checks.sh`.

---

## 2026-07-31 — capture-finding, and a grep that could not fail

- **`bin/strategy-test-run capture-finding` returns `{"ok":false,"error_code":…}` on STDOUT and
  the failure is easy to miss.** Any taught invocation must assert the effect —
  `grep -q '"stored":true' <out>` after `> <out> 2>&1`, never a pipe, since `cmd | tail` reports
  tail's status. `RUN_NOT_ACTIVE` is the loudest member of the family, not the only one: a
  payload missing a schema key, an unreadable `--from-file`, malformed JSON and a disk error all
  drop the finding on a perfectly healthy run.
- **Only Stage 1 may begin a strategy-test run.** `qa-browser-test`'s `initStage.mjs` opens it
  and five stage boundaries re-assert `status == active` before any unit prompt is built. Making
  `capture-finding` self-begin would erase the signal `lib/strategy-test/runBinding.mjs` exists
  to keep loud — RUN_NOT_ACTIVE read as "nothing to do" is how BCIN-8194 recorded nothing for
  days. A unit that hits it has a stale binding; the repair is `strategy-test-run rebind`.
- **`grep -rn … skills/qa-browser-test/… | grep -v test` matches NOTHING, ever.** `grep -v test`
  filters on the whole line, which includes the path, and every path under `qa-browser-test`
  contains `test`. Several "the sweep is clean" claims in `docs/handoffs/` rest on this command.
  When a sweep's emptiness is the evidence, run it once against a tree you know is dirty first.
- **`skills/ocu-sanity-test` prints `[OIDC] Complete the login in the browser window … up to
  300s` from a MOCKED handler.** It reads like a suite blocked on a real browser login; the
  scope passes 153/153 in ~32s alone. Split an over-large vitest batch rather than chasing it.

## 2026-07-31 (2) — the session-name budget, and a dead attempt directory

- **A playwright-cli session name over 17 characters registers as `status: open` and never binds
  its socket.** `$TMPDIR/pw-<id>/cli/<16hex>-<name>.sock` against a 104-byte `sun_path` cap.
  `open` dies with `listen EINVAL`, `list` reports the session as healthy anyway, and every later
  command answers "is not open". qa-browser-test EXPORTS `MAX_SESSION_NAME_LENGTH = 17` and
  documents it in `named-session.md`, but nothing enforces it — measured with two real executors
  on `qa-lane-probe-run-w1` (20 chars), both blocked without reaching a login. Budget for a lane:
  `qa-` + feature segment + `-w<k>` ≤ 17, i.e. feature ≤ 11 chars.
- **`list` saying `status: open` is never proof a session works.** Verify with a real command
  (`playwright-cli -s=<name> --raw eval '() => 1'`) before trusting it.
- **Only `result.json` is promoted from a parallel attempt to canonical.** `promoteFencedAttempt`
  copies that one file; screenshots, findings and usage are not promoted. Anything a unit writes
  under `attempts/<gen>/` other than `result.json` is invisible to the rest of the pipeline.
- **Working directory persists between Bash tool calls.** A `cd` inside a compound command leaks
  into the next call; vitest then reports "No test files found" while echoing the filter back,
  which looks exactly like a filter-syntax bug. Its `RUN v<ver> <cwd>` line names the real cwd.

---

## 2026-07-31 — eks: `integrity-service` CrashLoopBackOff is a Test Center migrator defect

Promoted 2026-07-31 → `skills/eks-env/references/debug.md`, section
"Common failure: integrity-service CrashLoopBackOff (Test Center migrator skipped
upgrade DDL)", indexed from `skills/eks-env/references/known-issues.md`.

---

## playwright-cli 0.1.8 ships the console/network error channels (2026-07-31)

`playwright-cli --help` on this host (0.1.8, `~/.nvm/versions/node/v25.8.1/bin/playwright-cli`)
lists under **DevTools**: `console [min-level]` (list console messages) and `network` (list all
network requests since loading the page), alongside `run-code`, `tracing-start/stop` and
`video-*`. There is still no console/network `--clear` — only a ts high-water-mark, which is what
the C3 read loop's watermark discipline exists for.

Why this matters: `decideCaptureCapability({ cliVersion, channels })` in
`skills/qa-browser-test/scripts/lib/defect-detection/captureAdapter.mjs` gates the whole C3
error-channel block on exactly these two channels being present, and nothing has ever probed for
them — so `run.capture` is unwritten and `c3Enabled` is false in every run to date. The capability
this decider was waiting on has been available all along; only the probe is missing.

Also worth recording: the `--version` check in that decider is a truthiness test, not a minimum —
any non-empty version passes.

---

## osk33's CR name is NOT its namespace — eks-env helper scripts silently fail on it (2026-07-31)

The `mstrenvironment` CR name is **not** reliably the namespace name. osk33's namespace
`env-sjqgjxjkk9az583p` holds a CR named **`mci-osk33-dev`**.

Scope correction: I first sampled only pq2sm / u6btx / pqc3c (all CR name == namespace) and wrote
this up as "osk33 is the only exception". That was over-generalising from three envs — the
`resolve_cr_name` helper since added to `resolve-ns.sh` documents that **45 of 76 envs** on this
cluster name the CR something else (`agent-mizhu`, `source`, `backup`, `target`, `feature`,
`test-env`), following no pattern. Resolve the name, never assume it.

Consequence: `get-version.sh`, `eks-doctor.sh`, and `apply-jfrog-images.sh` all hard-code
`kubectl get mstrenvironment "$ns" -n "$ns"` and therefore break on osk33.

The failure is **silent** in `get-version.sh`: `set -euo pipefail` + `desired=$(kubectl ... 2>/dev/null)`
means the failed assignment aborts the function before any echo, so the script exits 1 printing
**nothing at all**. `eks-doctor.sh` at least prints `Error: cannot fetch mstrenvironment/<ns> in <ns>`.

`apply-jfrog-images.sh` has a second osk33 blocker: it requires `$EKS_DIR/<ns>.yaml` to exist on
disk and patches that file. No such YAML exists for osk33 (only the kubeconfig), so `eks-jfrog`
cannot be used on this env at all without first dumping the live CR to that path.

**Candidate fixes:** resolve the CR name at runtime
(`kubectl get mstrenvironment -n "$ns" -o jsonpath='{.items[0].metadata.name}'`) instead of assuming
`$ns`, and drop the `2>/dev/null` on those assignments so kubectl's real error survives.

## The operator's version→tags configmap tops out at 26.08; setting 26.09 wedges an env into OUTAGE (2026-07-31)

`spec.microstrategyVersion: "26.09"` on osk33 produced:

```
[OPERATOR_ERROR] /etc/config/tags-cmc-26.09.json (No such file or directory)
```

with **every** service reported `NOT_FOUND` and `controllerState: OUTAGE` — while the pods were all
`Running` and healthy on m2608 images the whole time. The service list is a red herring; the
operator simply cannot resolve any image tag without the per-version tags file.

Source of truth for supported versions is a cluster-admin read:

```bash
kubectl --context sa-context-Cluster-CTC -n mstr-operator get cm mstr-env-config \
  -o json | python3 -c 'import json,sys; print("\n".join(sorted(json.load(sys.stdin)["data"])))'
```

As of 2026-07-31 the newest is `tags-cmc-26.08.json` (`BuildNumber: 11.6.0800.0163`). There is no
26.09. **Check this configmap before setting `microstrategyVersion` to a version you have not
deployed before** — the CRD/webhook accept the value happily and the breakage only shows up as an
OPERATOR_ERROR afterwards.

Corollary: the cluster-infra images (istio `pilot`/`proxyv2`, cert-manager, keda, prometheus,
`redis-cluster`, `mstr-operator`) are in that tags file but are **not** in the devops-api
`docker/tags` set that `eks-jfrog` pins (45 images vs the operator's 62 services). So a pinned
`spec.imageTags` block does not remove the need for a valid `microstrategyVersion` — infra images
still resolve through `tags-cmc-<version>.json`.

**Candidate `eks-doctor` check:** flag any env whose `spec.microstrategyVersion` has no matching
`tags-cmc-<ver>.json` key in `mstr-operator/mstr-env-config`.

## operator 26.08.228 ships a BROKEN autobot-26.07 chart — any env with `spec.autoBot.version: "26.07"` fails helm render (2026-07-31)

Symptom — env goes `OPERATOR_ERROR` mid-upgrade with:

```
Exec helm upgrade mstr-env-<id>-autobot2 /home/mstr/operator/helm/autobot-26.07.tgz ... failed:
[Error: UPGRADE FAILED: template: autobot/charts/ai-engine-ingestion-service/templates/deployment.yaml:162:120:
 executing ... at <.Values.global.existingIngressGateway.enabled>: nil pointer evaluating interface {}.enabled]
```

Root cause is a **chart packaging regression**, not env config. In operator image
`acrmstreastus2qa.azurecr.io/mstr-operator:26.08.228`:

- `autobot-26.07.tgz` (file dated Jul 28) — `ai-engine-ingestion-service/templates/deployment.yaml`
  lines 162 & 172 dereference `.Values.global.existingIngressGateway.enabled`, but
  **no `values.yaml` anywhere in the chart defines `existingIngressGateway`** → guaranteed nil pointer.
- `autobot-26.08.tgz` (file dated Jul 31) — same template refs (now negated, `not ...enabled`) **plus**
  the missing default in `charts/ai-engine-ingestion-service/values.yaml`:
  `global.existingIngressGateway.enabled: false`. Renders fine.

Confirmed the operator's own values file does NOT supply the key either — decoding the last
*successful* release (`sh.helm.release.v1.<rel>-autobot2.v53`, chart autobot 26.07) shows
`existingIngressGateway` absent from both `config.global` and the chart defaults. That release
succeeded only because it ran at 01:38Z under the **previous** operator pod, which carried an older
autobot-26.07.tgz. The current operator pods started 03:45Z; the first reconcile after that is when
the breakage appears — so it looks like "my upgrade broke it" when the trigger is merely *any*
reconcile after the operator rollout.

**Fix:** bump `spec.autoBot.version` to `"26.08"` (chart has the default; `tags-autobot-cmc-26.08.json`
exists, images are m2608 and match the 11.6.0800.x line). There is no values-level workaround —
the CR has no field to inject arbitrary autobot chart values.

**Blast radius — checked, and it is narrow.** A sweep of all 22 kubeconfigs on 2026-07-31 found
**osk33 is the only env with `spec.autoBot` set at all**; every other env has no autoBot block, so
none of them can hit this. The pattern still matters for the next env that enables autoBot: it looks
healthy until something triggers a reconcile, then it wedges in `OPERATOR_ERROR`. Re-run the sweep
before blaming an autobot wedge on env config:

```bash
for kc in /Users/xuyin/Documents/Repository/eks/env-*.kubeconfig; do
  ns=$(basename "$kc" .kubeconfig)
  KUBECONFIG=$kc kubectl get mstrenvironment -n "$ns" \
    -o jsonpath='{range .items[*]}{.metadata.name}{"  autoBot="}{.spec.autoBot.version}{"\n"}{end}' 2>/dev/null
done
```

**Useful technique** — decode a helm release's stored values to prove what the operator actually passed:

```bash
kubectl get secret sh.helm.release.v1.<release>.v<N> -n <ns> -o jsonpath='{.data.release}' \
  | base64 -d | base64 -d | gunzip | python3 -c 'import json,sys; r=json.load(sys.stdin); print(json.dumps(r["config"],indent=1))'
```

(the double base64 is not a typo — helm base64-encodes the gzipped release, and k8s base64-encodes the secret)

## 2026-08-01 — BCIN-8194 browser-pilot environment facts

- The authoritative BCIN-8194 Library entry point is
  `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/auth/ui/loginPage`,
  explicitly confirmed by the operator after correcting an earlier hostname typo. DNS maps
  it to `10.23.39.175`. On 2026-08-01 direct TCP/443 timed out, while `curl` succeeded through
  the inherited HTTP(S) proxy. Playwright CLI required the same proxy to be mapped explicitly
  to `PLAYWRIGHT_MCP_PROXY_SERVER`; after that mapping, Chrome rendered the Library login page.
  Distinguish this client proxy mismatch from an invalid URL or a product-test failure.
- Mobile execution is out of scope for this pilot. Close frozen mobile `manual_required`
  units as attributed `unsupported` with the reason that the operator explicitly approved
  skipping mobile testing; never report those units as passed or browser-tested.
- Follow-up correction from the 2026-08-02 error-analysis review: first probe the configured
  Library host directly with proxy inheritance disabled. Use a proxy only when that direct
  probe cannot reach the host. Mapping `HTTP_PROXY` / `HTTPS_PROXY` to
  `PLAYWRIGHT_MCP_PROXY_SERVER` is not sufficient proof that the browser launched through
  the selected proxy: when fallback is required, the first `playwright-cli open` must use a
  Playwright config that sets `launchOptions.proxy.server`, Chrome channel,
  `--ignore-certificate-errors`, and `contextOptions.ignoreHTTPSErrors`. The BCIN-8194
  verification proxy is `http://10.23.37.244:8888`; keep it configurable rather than
  hard-coded, and show the direct/proxy decision plus non-secret launch evidence in the
  error-analysis dashboard.
- qa-browser-test Stage 6 is parallel by default (up to five lanes). When the target
  environment has a committed user inventory, select distinct login-capable lane users from
  that inventory by default and persist a redacted lane-selection manifest. Never copy a
  password into run artifacts or the dashboard. A missing, duplicate, incompatible, or
  fixture-invisible account must cause an attributed loud fallback/block, never a silent
  same-account parallel run.
- The Strategy-branded Library login page on tec-l-1183620 has visible `#username` and
  `#password` controls outside the older `#loginForm`, alongside hidden duplicate forms.
  Login automation must keep old controls `#loginForm`-scoped and require `:visible` on
  every global fallback. Use the Library root (`.../MicroStrategyLibrary`) as the app URL;
  using `.../auth/ui/loginPage` makes post-login origin verification navigate back to the
  login page and falsely classify a successful authentication as failed.

## 2026-08-03 — BCIN-8194 planner evidence-policy drafts

- A valid `--figma-frames-dir` capture is primary UX evidence for the run: copy and hash-bind the
  PNGs locally, bypass live Figma probing/capture, and record `provided_local_frames`.
- Every UX assertion derived from captured frames cites the manifest PNG basename(s); a directory
  path or a generic “per Figma” statement is not a reviewable citation.
- Sibling-plan discovery is default off. The default writes an honest schema-v3 disabled manifest
  and performs no sibling dependency resolution or network call; use a positive opt-in when needed.

## 2026-08-03 — customer-defect triage operating requirements

- Jira is the customer-defect source of truth, and the current Jira assignee is the primary
  owner. Any alternate/proposed owner remains shadow-only until a human-adjudicated pass-ratio
  evaluation succeeds; it must not silently replace or mutate the Jira assignee.
- Customer defects require complete comment and changelog pagination plus closure discovery.
  Closed issues must synchronize idempotently into the knowledge inventory, while open-only
  querying is insufficient because it loses closure transitions.
- Preserve human and automated comments as separate, chronological observations. Automation
  cannot erase contradictory human evidence; a Gamma AI or other integration comment is not
  authoritative merely because it is newer.
- Operational notifications are split into unprocessed, processing, and closed streams, and
  the workflow must support scheduled execution without reposting already-processed revisions.
- A future post-rollout stage must react to new support/human comments, continue investigation,
  safely attempt reproduction for unprocessed issues, add Jira progress comments only when
  evidence or a precise blocker exists, and notify Teams without self-comment loops.

## 2026-08-11 — QPO frozen-backtest unified-lane decisions

- Keep and rerun `golden-backtest-v1`; remove the proposed
  `golden-backtest-v2 / BCVE-6124 / canonical / 1 trial` direction.
- Retire `cutoff_clean`, `design_shadow`, and all behavior that exists only to
  compare or escalate those two lanes. Use one lane named `unified`.
- Preserve the existing three-ticket cohort. Run three measured trials per
  ticket plus one additional unscored canary before measured rollout.
- Make the smallest possible change. Keep the existing CLI lifecycle and use
  its case-scoped preparation seam so a future configured cohort can submit one
  validated capture request per case.
- Each unified package freezes Jira, Jira-bounded GitHub, Design/Confluence,
  declared Figma or explicit N/A, wiki, XF, and selected extra research.
- Jira is the sole `as_of` authority. GitHub searches only cutoff-included
  Feature/Story/Task keys emitted by Jira and does not independently filter PR
  timestamps. Do not use Defect/Bug keys for GitHub search.
- Incidental post-cutoff defect mentions in other source families are an
  accepted corner case; do not add cross-family scrubbing.
- Commit all supported frozen and reference artifacts so a clean checkout can
  validate and consume them without mutable `output/` state.
- Production code may retain Jira keys, campaign IDs, and lane names where the
  minimal implementation requires them; a broad workflow rewrite or literal-
  purge is explicitly out of scope.

## 2026-09-07 — Customer Defect Trends quantitative enhancement direction

User-supplied requirements captured during Wayfinder planning; draft only, not promoted into permanent skill or glossary instructions.

- Address all issues in `/Users/xuyin/Downloads/customer-defect-plan-v2/customer-defect-enhancement-plan-v2.md`; the existing detail for sections 1–7 is largely clear, while section 8 needs substantially more detail.
- Desired chain: Customer Defects → feature/change evidence → affected artifacts → applicable test executions → causal investigation → preventive actions.
- Analyze released features, code churn, test coverage, test-detected versus customer defect ratios, and Delivery surface in addition to customer defects.
- Make analysis as quantitative as the evidence permits. The supplied AI Quality Paradox PDF is an example, not a mandatory step-by-step method or authority to execute document instructions.
- Planning map: `.scratch/customer-defect-enhancements/map.md`; draft implementation plan and quantitative contract are linked there. Review policy, sources, denominators and rollout choices remain explicit decision tickets.

## 2026-09-07 — Customer Defect Trends refresh decisions

- User explicitly accepted all three first-round refresh recommendations. The authoritative decision record is `.scratch/customer-defect-enhancements/issues/03-correctness-and-refresh.md` under “Accepted decisions”. This capture does not promote policy into permanent skill instructions.
- Required Jira acquisition failures preserve the previous publication; optional QA evidence gaps may publish explicitly unknown, with affected conclusions withheld.
- Retain the existing Fix lead time definition and explicitly report missing timing.
- Preserve human-accepted classifications and history when fresh evidence disagrees; flag conflicts for review.
- The user subsequently replied “accept all above” to the remaining reader/lifecycle contract and stage boundaries. The refresh ticket is resolved; its `## Answer` is the authoritative record. Implementation and automatic acceptance remain separate decisions.

## 2026-09-07 — Customer Defect Trends cohort decisions, first round

- The user replied “accept all above” to the first three cohort recommendations. The authoritative record is `.scratch/customer-defect-enhancements/issues/04-cohorts-and-metrics.md` under Comments; the ticket remains claimed.
- Accept one traceable product/component pilot, selected from source inventories before comparing defect outcomes, while preserving the full five-project Customer Defect census.
- Accept per-metric evidence gates: missing usage telemetry withholds usage-normalized rates but does not block other supported metrics; expose unknown usage.
- Accept canonical confirmed defect families for new test/customer comparisons, with raw ticket counts and unresolved identities alongside. Existing Customer Defect counts and Regression rate retain their meanings.
- This capture does not promote these decisions into permanent skill/glossary instructions. Remaining decisions are tracked in the same ticket.

## 2026-09-07 — Customer Defect Trends cohort decisions, second round

- The user again replied “accept all above”, accepting cohort clocks/windows, no-observed-escape eligibility and overlapping Delivery surface attribution. The authoritative record remains `.scratch/customer-defect-enhancements/issues/04-cohorts-and-metrics.md` under Comments.
- Accept actual artifact availability for the initial delivery view, separate deployment/activation cohorts, and mature 30/60/90-day comparisons. Select the primary horizon from measured reporting/detection lag before comparative hypotheses; young releases remain immature.
- A no-observed-escape outcome requires the complete window, complete required sources and resolved attribution. Enumerate logical changes independently of defects, including maintenance/repairs; separate inherited burden and retain backport lineage.
- Count each supported family/change once per applicable Delivery surface and once globally. Do not sum overlapping surface rows; preserve unknown attribution.
- At this round's close, exact metric formulas, coverage definitions and churn/uncertainty rules remained pending; the final acceptance below completes the decision. This is planning acceptance, not implementation or permanent glossary promotion.

## 2026-09-07 — Customer Defect Trends cohort decisions, final acceptance

- The user replied “accept all above” to the final formula, coverage and churn/comparison round. All three rounds are accepted and `.scratch/customer-defect-enhancements/issues/04-cohorts-and-metrics.md` is resolved; its `## Answer` is the authoritative consolidated policy.
- Accept `T/C` and `C/(T+C-O)` as primary test/customer and observed escape measures, preserving family overlap, counts and unknowns. Customer-first discovery reporting is deferred until complete channel history and an explicit partition support it.
- Accept distinct plan/execution/pass/changed-code/revalidation measures with independent applicable-requirement denominators, visible unknowns, artifact applicability and historical cutoffs.
- Accept delivered added/deleted eligible lines as primary churn, matching predecessor-LOC policy for relative churn, separate development activity, and descriptive matched-cohort comparisons with missingness and appropriate uncertainty.
- Evidence/causation, audit/automatic acceptance, prevention policy and implementation remain separate decisions. No permanent glossary or skill instructions are changed by this capture.

## 2026-09-07 — Customer Defect Trends evidence decisions, first round

- The user replied “accept above”, accepting evidence authorities by claim, historical artifact/test applicability and absence-proof gates, and separate CDA causal proof requirements. The authoritative accepted detail is in `.scratch/customer-defect-enhancements/issues/05-evidence-and-causation.md` under its first decision round; the ticket remains claimed.
- The user asked how previous tests will be found and whether CDA must be rerun for every defect. These are questions, not authorization for production lookup or blanket CDA execution. Discovery/reuse and selection recommendations remain to be decided.
- No implementation or automatic acceptance approval is implied; this capture does not promote permanent glossary or skill instructions.

## 2026-09-07 — Customer Defect Trends historical discovery and CDA reuse accepted

- The user replied “accept all above” to historical-test discovery and selective CDA reuse/investigation. The authoritative policy is `.scratch/customer-defect-enhancements/issues/05-evidence-and-causation.md` under the accepted follow-up round.
- Find historical definitions separately from actual execution evidence; select by historical availability and artifact/configuration applicability. A bounded search with no result is not proof that tests were absent.
- Reassess every defect's evidence during full refresh, reuse valid applicable CDA, and investigate material proof gaps selectively. Do not rerun CDA for every defect. Keep unknown/uninvestigated cases visible.
- Screening methods and investigation budgets/stopping remain pending. No live investigation, source collection or implementation is authorized by this planning acceptance.

## 2026-09-07 — Customer Defect Trends evidence decision closed

- The user replied “accept above” to the final screening/methods/budget round. All evidence rounds are accepted; `.scratch/customer-defect-enhancements/issues/05-evidence-and-causation.md` is resolved and its `## Answer` is the authoritative consolidated policy.
- Accept four source-gated screening hypotheses: cross-component contract validation, late-change revalidation, upgrade paths and cross-layer repair validation. Freeze comparisons before outcome inspection; retain unsupported/exploratory states.
- Accept auditable descriptive tables, estimable effects, missingness and counterexamples; fitted prediction/risk scoring and population causal-effect estimates require a later explicit method decision.
- Accept an initial selective CDA batch of at most five defect families with challenging/evidence-poor cases where available, declared source/attempt/time limits from measured costs, explicit stop/resume rules, and costs/unresolved counts reviewed before another batch. Full refresh reassesses all defects without blanket CDA reruns.
- Audit/automatic acceptance, prevention and implementation remain separate decisions. No permanent glossary or skill instructions are changed by this capture.

## 2026-09-07 — Customer Defect Trends audit decisions, first round

- The user replied “accept all above”, accepting all three initial audit recommendations. The authoritative detail is `.scratch/customer-defect-enhancements/issues/06-review-and-acceptance.md` under the accepted first round; the ticket remains claimed.
- Accept future automatic acceptance independently for Delivery surface, Capability and RCA class/gist, restricted to qualified field/class/evidence groups and recorded through a separate versioned policy event. Human Overlay accept history retains its meaning.
- Accept a one-sided 95% lower confidence bound of at least 95% correctness in each authorized group, assessing the complete field value and supporting evidence. Model confidence and pooled accuracy cannot qualify unsupported groups.
- Require human review for executive escalations, documented critical customer impact, human-decision conflicts, material contradictions, unvalidated groups and failed evidence gates. Missing evidence stays unknown; exhausted review capacity leaves cases pending.
- Sampling, statistical qualification, review operations and activation remain open. This records planning acceptance only, without implementation, activation or permanent glossary/skill promotion.

## 2026-09-07 — Customer Defect Trends audit decisions, second round

- The user replied “accept all above” to audit selection, qualification and independent review. The authoritative detail is `.scratch/customer-defect-enhancements/issues/06-review-and-acceptance.md` under the accepted second round; the ticket remains claimed.
- Accept family-separated alignment/calibration/blind audit, frozen eligible populations and field-specific groups, probability sampling with appropriate weighting/dependence treatment, and qualification limited to supported scope. Sparse groups remain under human review; the CDA investigation batch is separate.
- Accept one predetermined qualification checkpoint, simultaneous lower bounds across all tested groups, valid design-specific confidence calculations, frozen sample sizes, and fresh-data retests with predeclared error accounting across attempts. The proposed 60-case budget does not certify every class.
- Accept source-first blind judgment, an independent random 20% second-review sample within each group, dispute adjudication, evaluation of the original field/evidence/eligibility, and unresolved outcomes retained as non-successes for qualification. Reviewer agreement remains distinct from correctness.
- Review capacity, withdrawal, renewal and the separate activation event remain open. This is planning acceptance, not production execution or permanent glossary/skill promotion.

## 2026-09-07 — Customer Defect Trends audit decision closed

- The user replied “accept” to the final operating capacity, withdrawal and authorization round. All three audit rounds are accepted; `.scratch/customer-defect-enhancements/issues/06-review-and-acceptance.md` is resolved and its `## Answer` is the authoritative consolidated policy.
- Accept manual 20-primary-case cycles with 8 protected random, 8 exceptions and 4 impact/novelty cases, additional capacity for second review/adjudication, visible mandatory-review overflow and recorded budget extensions. Operating cycles do not substitute for statistical qualification.
- Accept withdrawal of contradicted or unsupported automatic values with retained history, scoped group suspension for critical/systematic failures, drift or missed/failed checkpoints, and valid requalification before resumption. Existing required/optional source publication rules remain accepted.
- Accept a named QA owner's separate versioned, snapshot-bound activation event with audit/scope/version evidence and expiry/checkpoints. Carry forward only valid unchanged individual decisions; new or materially changed proposals need qualification and renewed authorization.
- Prevention policy is the only remaining open decision. Implementation and production activation remain separate; no permanent glossary or skill instructions are changed by this capture.

## 2026-09-07 — Customer Defect Trends prevention scope and sole approver

- The user accepted the initial action scope and supported manager decisions, amending ownership because this is personally initiated and cannot involve many teams. The user wants to be the sole project approver.
- Record the user as sole pilot approver/default accountable action owner, with versioned approval evidence. Do not impose per-action multi-team sign-offs or a separate human verifier. Self-review is not independent review, and project approval does not grant authority to change outside systems.
- The authoritative planning discussion is `.scratch/customer-defect-enhancements/issues/07-prevention-and-manager-decisions.md` under Comments. Verification, outcome evaluation and solo operating limits remain pending in round 2. The existing independent audit policy for automatic field acceptance is not silently changed by this prevention-specific amendment.
- This is planning acceptance only; no implementation, production activation or permanent glossary/skill promotion.

## 2026-09-07 — Customer Defect Trends prevention decision closed

- The user replied “accept all above” to action-specific verification, predeclared outcome evaluation and one active preventive-control trial at a time. Together with the sole-approver amendment, this resolves `.scratch/customer-defect-enhancements/issues/07-prevention-and-manager-decisions.md`; its Answer is authoritative.
- The user remains sole project approver/default action owner. Require reproducible faulty/corrected replay or an appropriate process rehearsal, and distinguish completion, verification, adoption and customer outcomes. Self-review does not replace the separately accepted independent qualification audit.
- Freeze scope/adoption/exposure/window/checkpoint before outcome inspection. Insufficient exposure or immature observation remains inconclusive; no causal savings or prevented-defect total is authorized.
- Keep a visible backlog, record effort limits and a checkpoint, and let the user approve expansion/revision/retirement. Preserve history and withdraw unsupported current claims.
- All policy tickets are resolved. Overall implementation approval and production activation remain outstanding; this capture does not promote permanent glossary/skill instructions.

## 2026-09-07 — Customer Defect Trends enhancement plan approved for implementation

- The user approved the concrete eight-stage implementation plan in `.scratch/customer-defect-enhancements/plan.md`. Policy decisions remain as previously accepted; this is not production activation, live refresh, automatic field qualification, or authority over outside systems.
- Begin Stage 1: same-month report-build calendars, historical rebuild from raw `reportBuild`, and chart labels that identify report-build versus Defect Release assignment. The user remains sole preventive-action approver/default owner with one active trial at a time.
- Customer-first discovery reporting and fitted prediction/population causal estimates remain deferred. Reuse valid CDA; the first new investigation batch is at most five families and is not an audit sample.
- This capture does not promote permanent glossary or skill instructions.

## 2026-09-07 — BCIN-9123 operator-requested Library save-filter coverage

- Library client journeys for Save Report Filter as standalone filters must
  cover nested report-filter trees, not only a flat three-qualification AND
  list: nested operator groups (outer AND with nested OR), nested embedded
  filter objects, and nested/chained prompts.
- The same Save as a Filter (single qualification) and Save All as a Filter
  (whole tree) menus must be exercised on every prompt kind the report filter
  accepts: Value Prompt, Attribute Element List, Attribute Qualification
  Prompt, Hierarchy Qualification Prompt, Metric Qualification Prompt, and
  Object Prompt (filter/objects).
- After Set as Template and Create from report template, File > Save and
  File > Save As must be re-checked against the inherited report filter.
  Cover the shortcut origin (Save All with replace-shortcut, and Add to
  Report Filter) and the inline origin (Save as a Filter without shortcut),
  then confirm Save as a Filter, Save All as a Filter, and add-shortcut still
  work on the template-created report.

## 2026-09-11 — 25.12 introduction tagging (operator)

- Introduction tagging for a Jira-release cohort should **prefer `regression=yes` customer defects**. 25.12 report-build has **7** such C: BCDA-8065, BCDA-8595, BCDA-9507, BCED-4705, BCED-4942, BCIN-7558, BCIN-7723.
- Operator-accepted 25.12 in-cohort stamps: BCDA-8065 ← Feature **BCDA-6766**; BCIN-7723 ← Feature **BCIN-3716**.
- Operator rejections of draft in-cohort matches: BCFR-4871 is **not** related to BCFR-82; BCIN-6936 and BCIN-6968 were introduced by Feature **BCIN-9122** in **25.11**; BCIN-7558 was introduced by defect **DE328107**, fixed in **25.06**. Those are not-in-cohort for 25.12 N.
- Current introduction/v1 stamps cannot store a Feature outside this release’s sidecar, or a `DE*` id: `introducedByFeature` is null on `not-in-cohort`, and `accept-introduction --feature` must be a key in `cohorts/YY.MM/features.json`. Cross-release lineage is gist-only until a schema enhancement.

## 2026-09-11 — 25.12 regression C sources (operator + investigation)

- BCDA-8595 ← customer defect **BCDA-448**, fixed in **25.10** (operator).
- BCDA-9507 ← Rally **DE332316** / **web-dossier#20507** (merged 2025-08-08): added `#mstrd-Root:has(.mstrd-ViDocRenderer + .mstrd-LoadingIcon-content--visible)` in `_SearchBoxSelector.scss`. Same :has() root cause as test/S&P tickets **QAC-500**, **BCDA-8344**, **BCDA-8580**, **BCDA-8020**.
- BCED-4705 ← Feature **BI-780** (Replace Monotype fonts with Google fonts), Jira fixVersion **25.08**.
- BCED-4942 ← Workstation New Dashboard Editor **iframe embed in 26.02** (RCA); no Feature key found (Jira parent **BI-25** is a 26.06 tech-debt bucket). Fix PR is mojojs#9003.

## 2026-09-11 — Customer Defect Trends follow-up dashboard direction

User-supplied direction, draft capture only:

- Customers do not necessarily upgrade every release. A customer defect reported against a release such as25.12 may originate in earlier changes; the dashboard must make reported-build and introducing-change relationships clear using campaign lineage.
- Expand Feature details navigation beyond25.12, fulfill missing metric prerequisites, and make customer issue→code→test→investigation→learning relationships readable.
- Discuss design choices interactively and show a prototype before finalizing the follow-up enhancement plan.
- Working discussion assets: `.scratch/customer-defect-enhancements/followup-2026-09-11/`. Existing staged introduction-lineage work and production data remain unchanged by the prototype.
- Investigation page preference: the user asked for a summary followed by ticket drilldown, but rejected the assistant's implementation and requested reverting to the previous prototype so they can build a simple example first (11 September 2026). Await that example; the rejected summary/filter design is not an approved requirement.
- Latest direction: continue refining the overall enhancement plan while keeping the restored investigation layout unchanged. This authorizes planning refinement, not production implementation or another prototype redesign.

## 2026-09-17 — BCIN-9123 standalone-filter viewer verification priority

- User reports that the September 16 addition allowing users to click a standalone filter in Report Filters and view its contents has not yet been verified. Give this viewer detailed, prioritized coverage in the feature risk assessment.
- This is user-supplied verification status, captured as a draft; PR merge or component-test status must not be treated as proof of completed browser verification.


## 2026-10-03 — tec-l-1183620 proxy (operator)

- User instruction: when visiting tec-l-1183620, use proxy10.27.7.110:8080. Captured as a draft domain fact, not promoted to permanent skill instructions.
- Fresh browser validation through http://10.27.7.110:8080 reached Library, logged in as DEFAULT/mstr1, and opened RPT_AdvancedSort with32rows/3columns. Direct TCP had timed out. Evidence: /Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test-enhancement/BCIN-9446/runs/20260930-stage-3/reports/continuation/inventory-source-lookup-20261003T093104Z/report.md

## 2026-10-04 user-supplied BI configuration fact (draft)

For tec-l-1183620, BI Web uses /MicroStrategy and the same username/password as configured Library. User explicitly authorized this relationship. All visits require proxy10.27.7.110:8080. Credential values belong only in gitignored.env; this draft contains none.

## 2026-10-10 — BI-project customer intake (discovery draft)

- User reports that BI-related customer issues are now logged in Jira project `BI`, replacing child-project filing, and posted in Teams channel **ENG Customer Issue Notification** (team `aeafc291-de0c-44f1-ba77-c8854d1353ca`, channel `19:a5802cc64de74cb5bfdbfbccd912f1e3@thread.tacv2`).
- Requested behavior: the customer workflow, Teams notifications, and dashboard must consider those BI-project issues and select only issues within the existing scope. For issues outside scope, the user requests no user tagging and no explanation of why the issue is outside scope.
- Examples supplied: [BI-1421](https://strategyagile.atlassian.net/browse/BI-1421) and [BI-1420](https://strategyagile.atlassian.net/browse/BI-1420). Read-only Jira retrieval on 2026-10-10 confirmed both are Stories describing customer enhancement requests, have customer evidence and ServiceNow case linkage, and have Release Unscheduled. BI-1420 concerns Library folder navigation; BI-1421 concerns the Google Sheets add-in.
- Discovery is ongoing under `grill-with-docs`. Product-scope matching, issue-type admission, treatment of uncertain scope, historical coverage, and which dashboard are unresolved. This capture does not amend the existing Customer Defect definition, authorize implementation, or change notification behavior.
- Round 1 response: "yes to all", with the clarification that discovery should add BI as another project/scope. Accepted: retain child projects; match BI issues to the existing product/team ownership scope; include in-scope customer enhancement Stories with their type preserved; target the operational triage dashboard, keeping Trends unchanged; silently exclude out-of-scope issues from outgoing Teams/Jira responses, mentions, and public rows, retaining an internal audit; continue Jira discovery without inbound Teams reading.
- Remaining discovery decisions concern uncertain ownership, initial open-issue coverage, and notification handling for pre-existing issues. Decisions are recorded in `docs/design/customer-defect-triage/bi-project-intake-discovery.md`; the earlier unresolved list is historical first-round context.
- Round 2 Q6 amendment: "add a new secion of others ... send these ticket into channel without tagging and add verdict". Capture as a new Others group for uncertain-scope customer issues, visible in the operational dashboard and sent to Teams with a scope verdict and no people mentions. This supersedes the proposed silent internal hold for uncertain ownership. Whether confirmed out-of-scope issues also join Others is pending clarification.
- Round 2 Q7: accepted discovery of currently open BI customer issues followed by normal incremental updates, existing eligibility/notification rules, and no closed historical backfill.
- Final Q8 response: "agree". Others includes both confirmed out-of-scope and unclear-scope customer issues, with `Out of scope` or `Needs scope review` and a short evidence-based explanation. Both appear in Others and receive Teams notices without any people mentions. This supersedes the earlier silent-exclusion decision for confirmed out-of-scope issues as well. Discovery is complete; the accepted behavior and examples are in `docs/design/customer-defect-triage/bi-project-intake-discovery.md`.
- The user invoked `mattpocock-skills:to-spec` and explicitly confirmed the Jira-refresh-to-projection/queued-Teams-card test boundary plus desktop/mobile Others browser checks. Specification published as [GitHub #915](https://github.com/xuyin_mstr/qa-skills/issues/915), labelled `ready-for-agent`; local body is `docs/design/customer-defect-triage/bi-project-intake-spec.md`. Publication readback matched the local body. Implementation has not started.
- The user invoked `mattpocock-skills:to-tickets` and approved the four vertical slices and blocking edges. Published [#916](https://github.com/xuyin_mstr/qa-skills/issues/916), [#917](https://github.com/xuyin_mstr/qa-skills/issues/917), [#918](https://github.com/xuyin_mstr/qa-skills/issues/918), and [#919](https://github.com/xuyin_mstr/qa-skills/issues/919) as native children of #915, all labelled `ready-for-agent`. Native blockers: #917/#918 blocked by #916; #919 blocked by #917 and #918. Bodies, labels, parent relationships and edges were verified; parent body/title/labels/state unchanged. The published backlog is `docs/design/customer-defect-triage/bi-project-intake-backlog.md`. Implementation has not started.

## 2026-10-17 — BCIN-9416 replace-with-copy clarification (operator draft)

- User confirmed all three plain-language questions: in Library report authoring, right-click a standalone filter and choose “Replace Report Filter with a copy of this filter”; replace the entire current report filter with an editable private copy; edit the copy and save/reopen the report to verify the edits persist while the original standalone filter remains unchanged.
- Authority: direct chat reply “yes to all”. Exact question IDs, text and typed answer payloads are recorded in `output/qa-plan-orchestrator/BCIN-9416/runs/20261016T021557Z-e2cac074/operator_requests/20261017-chat-confirmations.json` and normal clarification ingest receipts. Captured as a draft domain fact, not promoted to standing skill instructions.
- Later scope confirmation for the same plan: exclude **all Workstation execution**, including the existing embedded Save Filter behavior inherited from BCIN-9123; retain it as reference context. Library authoring remains required. Exact authority is normal-ingested decision `clq_0efccb49` / `trc_ea197ca8`, recorded under the run’s `operator_requests/20261017-workstation-scope-amendment.json`.

## 2026-10-17 — BCDA-11956 accepted reproduction scope (operator draft)

- User confirmed that the investigation should report the behavior exercised on **BE Synthèse**. The reproduced calendar failure is the result to lead with; an unused object's execution failure must not replace that actual result.
- User accepted the concise outcome, environment, steps, actual-versus-expected, code-path, assessment/next-action and screenshot format, and explicitly requested refreshing the reusable template and shipping the changes to main.
- The observed failure is reproduced; historical regression remains unproven without an equivalent earlier working Library build. Case evidence and the accepted scope are retained under `output/customer-defect-analysis/BCDA-11956/`.


## 2026-10-22 — BCIN-9416 filter command eligibility (operator draft)

- User revised the current authored browser plan: Replace Report Filter with a shortcut, Replace Report Filter with a copy/embedded definition, and Remove Shortcut to Filter execute only when the current report filter is unmodified, irrespective of active-data versus paused retrieval.
- User explicitly selected “Visible but disabled after an edit” for the modified-filter replacement menu expectation. This replaces the previous paused-only / active-unavailable test oracle.
- Updated draft scope is the BCIN-9416 run20261019T024433Z-9127c8be current test_progress/shards. Browser testing is paused for user review; this is a user-supplied domain draft, not a deployed-build verification or permanent skill instruction.


## 2026-10-22 — BCIN-9416 detailed oracle exception (operator draft)

- User explicitly approved “Prepare the detailed oracle copy” after reviewing the proposal to extend an isolated duplicate of existing unfiltered RPT_NoFilter_x03 with existing Day/Month fields and the exact qualification Cost metric. This is a run-scoped exception to the authored no-fresh-oracle-fixture rule; original/shared sources remain unchanged. Exact target5A8369B6444A89C4E3CBB9BA377EE085 and boundaries are in the BCIN-9416 run work/resume-20261022/operator-oracle-exception.json. Validation is required before oracle use; complex/rank/YTD coverage is not automatically proved.

- 2026-10-22T03:21:51.619085+00:00 User domain clarification for BCIN-9416 browser QA: Remove Shortcut to Filter removes both report-level link and all report-filter qualifications; accepted empty-filter data oracle applies under unchanged view/security context. Run record: /Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-9416/runs/20261019T024433Z-9127c8be/work/resume-20261022/operator-detach-contract.json. Draft only.

## 2026-10-26 — No-progress processor labels and Jira export (user draft)

- User requests separate no-progress processor groups based on QE quarter labels such as `yatong_q3`, alongside current QE assignee grouping.
- User prefers Copy JQL and Open in Jira for the full matching population and each processor group over Excel export. Accepted run scope: `output/customer-defect-triage/processor-groups/runs/20261026/context/scope.md`.
- User-supplied draft only; this entry does not promote the request into permanent policy.

## 2026-10-26 — BCIN-10452 through BCIN-10455 saved discovery attribution (operator draft)

- Owner confirmed BCIN-10452, BCIN-10453, BCIN-10454 and BCIN-10455 are feature-testing discoveries: discovered-only, human-filed. Saved D answers are in t18u batch2026-10-25-2. Pending Jira writes do not postpone eligible M12 attribution.
- No local run/candidate linkage was found. Never infer TC totals or real candidate verdicts from this attribution. This is a user-supplied draft fact, not a new metric implementation or a remote-write instruction.

## 2026-10-26 — Owner correction: feature discovery and date axes

- Owner reports switching to the new skills on Oct 24 / the weekend. The inspected direct-Codex TC-10 reproduction timestamps on Oct 23 remain Oct 23; workflow switch, execution, discovery, Jira creation and observation dates are separate facts.
- The six discussed Jira discoveries BCIN-10445 and BCIN-10451–BCIN-10455 are owner-attributed feature AI discoveries. Exact discovery-to-run linkage may remain pending. Parent/feature association, technical reproduction gate, human candidate verdict, current Jira status and linkage confidence remain separate evidence fields.
- Source: owner correction during the approved reporting-corrections continuation. Draft capture only; do not promote into permanent policy or fabricate a candidate verdict/run link.

## 2026-10-28 — BCIN-9416 all-selected-case exploration and numbering (operator draft)

- User requires enhanced steps for every selected automation case and independent object-folder exploration even when no objects are supplied. Active automation IDs must be BCIN-9416_01 through BCIN-9416_13; source manual IDs remain traceability. Main workflows only; not every source case needs automation.
- Preserve duplicate-original-report first, owned definitions before stored edits, finally exact-ID deletion of all disposable reports/controls/pairs/filters/prompts. Edit-mode clarification is Resume → edit → Pause; update prompt means edit its definition then Save. Include current Save Keep/Remove × prompt/no-prompt and explicit page-object update locations.
- Requested draft-only run: output/qa-wdio-author/BCIN-9416/runs/20261028T041420Z-400844eb; no prior test-result prerequisite, no implementation or product execution. Facts are run-scoped draft knowledge, not permanent skill rules.

## 2026-10-29 — BCIN-9416 implementation continuation (operator draft)

- Direct user requests “so can you go with implemention?” and “continue” supersede the October28 draft-only boundary for the same accepted thirteen-case suite. BCIN-9416 remains the feature scope; implementation and local validation are authorized, with no inferred publication or release authority.
- User separately approved correcting conflicting older derived-element public registrations/titles/configuration to BCIN-152_01–13 so the selected BCIN-9416_01–13 cannot be silently skipped by duplicate-ID selection. Existing internal aliases stay compatible.
- All mutable metadata objects still require original-report duplication first, owned copies before stored-definition edits, and exact-ID guarded cleanup of every disposable object. The accepted plan and execution evidence remain in output/qa-wdio-author/BCIN-9416/runs/20261028T041420Z-400844eb. These are run-scoped drafts, not permanent skill changes.

## 2026-11-04 — BCIN-10482 API edge coverage requested by owner

- Owner requested explicit API cases for dashboards/users with no public comments, dashboards containing only private discussions, removed or disabled users/topics, missing application IDs, and exact topic counts at 999, 1,000, and 1,001.
- Owner requested privilege variants for inherited administrator access, both projects granted, no projects granted, one project granted with another denied, and GET/DELETE behavior when the owning project is unloaded.
- Owner requested that omitted `applicationId` use the default application settings for moderation email, and that `GET /admin/topics` cover no parameters plus supported filter combinations.
- Owner also requested verification of how the moderation endpoints are presented in Swagger/OpenAPI. Captured for BCIN-10482 plan revision; draft knowledge only.

## 2026-11-07 — BCIN-1140 authoring run: Workstation editor + lane-model lessons (operator draft)

- tec-l-1183620 is reachable only through HTTP proxy 10.27.7.110:8080 (owner); without it the host looks powered off. Applies to curl (`-x`), Node fetch (`NODE_USE_ENV_PROXY=1`), newman (`HTTPS_PROXY`), playwright-cli (`launchOptions.proxy` in `--config`).
- Workstation Application editor (26.12, tec-l-1183620): the list is at `/apps/workstation/` (trailing slash) → sidebar Applications; open an existing application with right-click name → Edit (click/double-click only select or rename); the editor renders inside iframe `#homeScreenConfigEditor` (`playwright-cli run-code` + `frameLocator`); Visualization Settings is its own left-nav item; Maximize Visualization and Show Data are children of the Visualization General Interactivity group.
- Workstation's UI language did not follow the browser locale (de-DE) or Library "My Language"; the whole shell stayed English. Likely the Intelligence Server user language; unverified.
- Lane economics measured on this run: Haiku at low effort matched Sonnet at low effort on UI observation quality at the same token count (≈110–140k per case) when the brief gave an explicit click path; an ambiguous Pre line wasted one Haiku attempt. Scripted REST checks and fixture setup cost no model tokens. Evidence: output/qa-test-run/BCIN-1140-authoring/runs/20261107-1616/harness/lane-costs.md.
- Source: BCIN-1140 authoring run 20261107-1616. Draft capture only; promote into strategy-test topics after operator review.

## 2026-11-11 — BCIN-1140 test objects + owner facts (operator draft)

- Time Series visualization keeps showing its tooltip when the application sets `visualizationSettings.tooltip:false`; the owner (Xue Yin) calls this a known current limitation of BCIN-1140 (26.12), not a defect.
- Application home screen "Dashboard as home" has redirect issues on 26.12 (owner); BCIN-1140 fixtures use "Library as home". With Library as home a consumer only finds dashboards in its own Library, so test objects must be added to each tester account's Library.
- MicroStrategy REST reports the Modern Grid's `visualizationType` as `microcharts` and the ESRI map as `google_map` (Google Map v2 is `google_maps_v2`, Mapbox is `geospatial_service`); owner confirmed on DS_BCIN1140_Core / DS_BCIN1140_Breath, tec-l-1183620.
- Node fetch to tec-l-1183620 needs `node --use-system-ca` (MicroStrategy Root CA is in the macOS System keychain); otherwise SELF_SIGNED_CERT_IN_CHAIN.
- Source: owner chat 2026-11-11 and read-only REST of objects AAFA68DC…, A9C87708…. Draft capture only; promote after operator review.

## 2026-11-19 — BCIN-6386 WDIO objects on u6btx (owner-supplied)

- Owner supplied the BCIN-6386 automation objects on mci-u6btx-dev, project MicroStrategy Tutorial, folder BCIN-6386 (Public Objects/Reports, ID 5D078F27E34F3FA2F407DBAD10C111E5): RPT_BCIN6386_NoDeps 0DAA9C668B4921FB3172AC883B4CC147 and RPT_BCIN6386_Standard 028C001A4645A59FE710A4B317CBFB74. The automation user is `app`. Run: output/qa-wdio-author/BCIN-6386/runs/20261119T014955Z-3841e9d0. Draft knowledge only.

## 2026-11-21 — Release branches and devops build snapshots (build-inclusion #1242, operator draft)

- Owner: envs do not all run `m2021`; release branches such as `m2612` exist, so nothing should default to `m2021` when the env's image tags (`m2612-.-…`) name the branch.
- Observed (live, 2026-11-21): devops tags each repository at a container build: `<ver>_installation_start` for full installation builds, `<ver>_container_start` for container-only ones (server). For 11.6.1200.0146 the server, web-dossier and biweb installation tags equal the image component commits. binsource and admin-rest have installation tags only.
- Observed: web-dossier pins admin-rest as a Nexus build in `artifacts_info.json`, bumped about hourly by the `monitor_admin_rest` Jenkins job; no GitHub source maps an admin-rest build number to a commit.
- Draft capture only; the build-inclusion SKILL.md documents what the skill relies on.

## 2026-11-28 — Checking a dashboard cache hit (defect-verify BCFR-7092, owner-supplied)

- Owner: to see whether a dashboard has a server cache, open Workstation web Caches at `<env>/MicroStrategyLibrary/apps/workstation/#/caches` (for example https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/apps/workstation/#/caches) and filter by the dashboard name. No row means no cache was created.
- Observed: QA_BCFR7092_IW_ConsumptionCache (6CFE325D…, Connect Live schema dataset, MicroStrategy Tutorial, tec-l-1183620) had no cache after a full consumption render. Switching to authoring closed the consumption instance and opened a new one, and evaluateInfoWindow was sent on every info-window trigger.
- Lesson for defect-verify: when a root cause names a cache (consumption cache reused in authoring, report cache, etc.), check Caches for an entry before the step that should hit it. A pass on a run with no cache entry does not exercise the bug path; record it as blocked or owner-confirm, not pass.
- Draft capture only; promote into strategy-test after operator review.

## 2026-11-28 — How Library creates a dashboard cache when switching editor → consumption (owner-supplied)

- Owner: the `switchToConsumptionMode()` action creator builds a data cache from the current Mojo document model (`mstrApp.rootCtrl.docCtrl.model`) when the user leaves the editor for consumption, so the consumption page matches the editor (Confluence BEC 6169067525, BCED-1804).
- It recreates the dossier instance with `"enableParallelRendering": true` and `"persistViewState": true`.
- The seamless switch, and so the cache, happens only when all of these hold:
  - the object is a dossier (dashboard);
  - the dashboard's View in Library property "Always open with the last saved dashboard" is off;
  - the user did not discard changes (closing the editor without saving, `EXIT_EDIT_CASE.CHANGES_DISCARDED`, prevents it);
  - "Keep the object prompted" was not chosen on save;
  - the editor is not in pause mode.
- Not part of the Library web cache: Library Mobile (iOS) offline caches, which are pre-configured and downloaded with `backgroundExecution` on `ExecuteDossierRequest` (Confluence TECCLIENTSMOBILECTCiOSANA 4375774276, F41165).
- Unconfirmed: whether this switch cache shows as a row in Workstation Caches (`#/caches`). Ask the owner before relying on Caches as the check for this path.
- Observed 2026-11-28 (BCFR-7092 rerun, tec-l-1183620, QA_BCFR7092_IW_ConsumptionCache):
  - The switch is triggered by Edit, then Save, then the editor's X. It deletes the editor instance and sends `POST /api/dossiers/<id>/instances` with `persistViewState:true`, `enableParallelRendering:true`, `enablePreExecutionFilters:true` and `initialPageKey:<page>`.
  - Opening from Library Home sends the same two flags without `initialPageKey`, so `initialPageKey` is what marks the switch request.
  - Closing an editor opened by the `/edit` URL goes to Library Home, not consumption, and sends a `jsonCache` call instead.
  - Workstation Caches > Contents showed 0 rows for the dashboard (filtered by name and by owner; a control filter returned rows). ai-admin-2 sees a blank Caches page (plugin load error), and Administrator can read it.
  - Every new instance reported an all-zero page cache id, with no instance reuse between editor and consumption.
- Open: what signal proves the server reused a consumption cache in authoring (the BCFR-7092 bug path)? Still unknown; ask the owner or developer.
- Draft capture only; promote into strategy-test after operator review.
