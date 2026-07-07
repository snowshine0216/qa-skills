# Five-Skill + Repo Consistency Review — 2026-07-07

Scope: `skills/strategy-test`, `skills/qa-plan-orchestrator`, `skills/qa-browser-test`,
`skills/qa-summary`, `skills/eks-env`, plus a repo-wide contract audit.
Method: six parallel review agents, each verifying findings by reading files (read-only).
All file:line references were verified at review time.

---

## Executive synthesis

**The code layer is consistently stronger than the doc layer.** Across all five skills the
scripts are well-engineered (deterministic validators, resumable file-based state, atomic
writes, per-unit commits, honest failure states), but SKILL.md and references describe
older architectures. Every "operational gotcha" in the operator's personal memory
(approval env vars, manifest re-emit rules, per-unit .env.sh, ACR pre-checks) was
confirmed to be **real behavior that is documented nowhere in the repo** — the docs have
drifted to the point that the operator's memory is the only accurate manual.

**Ranked cross-cutting risks:**

1. **Secrets in git** — `skills/strategy-test/env.json` (plaintext mstr1/123456 + lab
   host, violating the skill's own three "no secrets" rules) and `skills/eks-env/env.json`
   (orphaned, contains expired AWS STS presigned tokens).
2. **Safety-critical doc-code drift** — qa-summary's approval gate, qa-plan-orchestrator's
   bridge/attempts contract, qa-browser-test's result.json contract: in each case the
   documented protocol is wrong at exactly the step where a driving model must not guess.
3. **Pass-bias in qa-browser-test aggregation** — three independent points default
   missing/invalid scenario status to "pass"; never-completed scenarios vanish from the
   final report Total.
4. **qa-summary can publish false results** — phase 2 silently yields "zero defects" under
   the mandated SPAWN_BRIDGE=orchestrator; phase 5 publishes without checking approval and
   replaces the whole Confluence page body.
5. **qa-plan-orchestrator review-loop termination is broken** — documented 3-round cap is
   unenforced; the real 5-attempt guard fires mid-round-3 and discards work; validation
   failure creates an undocumented no-respawn stuck loop.
6. **Repo-level split-brain** — CLAUDE.md routing table points at 7 nonexistent gstack
   skills; a committed `.claude/skills/fix-batch` shadow diverges from the canonical
   skill; 15 agents exist only in `.claude/agents/` despite copilot being the documented
   default runtime; README covers ~19 of 33 skills.
7. **strategy-test lazy loading defeats its own non-negotiables** — the REST ban and
   crash-inducing `click <x> <y>` warnings live only in SKILL.md while individual topics
   instruct the opposite; the safety-critical `known-product-gaps.md` is unreachable from
   the Topic Map.
8. **eks-env codifies only ~40% of operational memory** — and the missing 60% clusters on
   ambiguous signatures (collab CrashLoop triad, transient PG-on-NFS outage, nightly
   22:33 reverts) and dangerous remediations (unconditional operator restarts with no ACR
   pre-check or stop-loss).

---

## Appendix A — strategy-test (agent report)

**F1 — HIGH — Committed plaintext credentials in `env.json`, contradicting the skill's own non-negotiables.**
`env.json` is git-tracked and contains `"username": "mstr1", "password": "123456"` for all three surfaces plus a lab hostname. This directly violates SKILL.md:9 ("no credentials persistence"), SKILL.md:73, and SKILL.md:232 ("No secrets, cookies, or session tokens anywhere under `skills/strategy-test/`"). SKILL.md documents only the `QA_<ROLE>_<SLOT>_*` env-var contract (SKILL.md:63–73, mirrored correctly by `.env.example`) and never mentions env.json at all — yet 4 topic files treat env.json as a live registry (`domain-skills/bi-web/prompt-authoring.md:163`, `workflows/report-based-authoring.md:192`, `domain-skills/bi-web/document-authoring.md:94`). Bonus bugs: the bi-web URL has a trailing space (env.json:3), and env.json contains none of the folder IDs the docs claim come from it — the IDs are actually hardcoded in the topic files.

**F2 — HIGH — Two true orphan topics, one safety-critical.**
Every Topic Map entry exists on disk; the reverse fails:
- `domain-skills/library/known-product-gaps.md` is referenced by nothing inside the skill. It contains a mandatory executor contract (lines 7–11: on gap match run only the confirm_hint, record status blocked / PRODUCT_GAP, stop) whose purpose is preventing false defect reports. A subagent following the Topic Map can never discover it. Only inbound link is external (`skills/qa-browser-test/scripts/lib/knownProductGaps.mjs`). Also the only topic violating the "Purpose + Related on lines 1–2" non-negotiable.
- `interaction-skills/cdp-attach.md` is referenced by nothing and is actively wrong (see F3).
- Semi-orphans reachable only via `domain-skills/library/README.md`: element-selector-error.md, prompt-answering-ui.md, prompt-concepts.md, preferences.md, report-editor.md, system-status-banner.md, api-patterns.md.
- `domain-skills/library/personal-views/README.md` is an abandoned stub beside a 199-line personal-views.md.

**F3 — HIGH — Retired vs current session model contradiction.**
`cdp-attach.md:1` declares CDP attach "the default entry point for every strategy-test scenario"; `named-session.md:32` says "CDP-attach is retired for qa-browser-test runs." SKILL.md Quick start uses the named-session model. `waits.md:4–13` and `benchmarks/README.md:11` still assume CDP. cdp-attach.md should be deleted or marked retired.

**F4 — MED — Phantom consumer `strategy-browser-test`.**
SKILL.md frontmatter and benchmarks/README name `strategy-browser-test` as the not-yet-implemented consumer. No such skill exists; qa-browser-test is fully implemented and wires strategy-test into Stages 1, 6, 7. The benchmarks README's stated blocker has been false for some time.

**F5 — HIGH — REST-API prohibition contradicted by three topic files.**
SKILL.md:234 forbids REST during browser tests (single explicit-user-confirmation mock exception). But `session-handling.md:22–30` gives API re-auth as the standard recovery with no guardrail; `workflows/report-based-authoring.md:180` recommends "create it via task API (fastest)" as the preferred path (contradicting `prompt-authoring.md:102` which frames the same API as last-resort-with-confirmation); `login.md:67` TODO proposes an API login fallback. Because lazy loading is the core contract, a subagent reading only those files violates the ban without ever seeing it.

**F6 — MED — `click <x> <y>` recipe that its own siblings say crashes the CLI.**
`waits.md:49` and `dashboard-authoring/lifecycle.md:29` state `click <x> <y>` "is invalid and crashes the CLI". `dashboard-authoring/information-window.md:18` instructs exactly that (correct mechanic is mousemove; mousedown; mouseup — used correctly at line 86 of the same file).

**F7 — MED — Folder-ID drift.** `workflows/report-based-authoring.md:192` says document folder "not yet discovered"; `document-authoring.md:137` has the ID discovered. One consolidation updated the topic, not the workflow.

**F8 — MED — Stray Topic-Map entry stranded in the Capture section** (SKILL.md:154, `pin-filter-summary-bcda-9233.md`) with a ticket-scoped filename violating the naming rule (SKILL.md:193) and the durability promotion bar (SKILL.md:207).

**F9 — MED — The "spec" (§5/§6) cited at SKILL.md:210,216,233 is never linked.** It lives at `docs/superpowers/specs/2026-04-22-strategy-test-design.md` but no path appears in the skill.

**F10 — LOW — 200-line cap violated by six topics**, worst `library/report-authoring.md` (459 lines, append-only findings dump defeating lazy loading).

**F11 — LOW — Session debris**: `.playwright-cli/` under the skill root (~50 logs/snapshots, gitignored, undocumented).

**F12 — MED — Lazy-loading contract relies on model judgment and the map is provably incomplete.** Routing is one-line prose; no keyword index; no error→topic table beyond 3 items (SKILL.md:222–224). Needs either a machine-readable reader-side index or a hard rule "always read the surface README first; the SKILL.md map is a subset."

**F13 — LOW — Capture loop closed for orchestrated runs, manual path can strand findings** (gitignored drafts/inbox.md; "Stage the edits for a PR" has no owner; dual capture contracts never tell orchestrated agents to skip the inbox path).

**F14 — MED/HIGH — No versioning/deprecation mechanism for selectors.** personal-views.md does version branching well; no skill-wide convention (`verified_on:`, supersede markers, upgrade sweep). The 11.6.0700 ag-Grid migration is reflected in report-authoring.md:132 but nothing marks pre-migration selectors invalid.

**F15 — MED — benchmarks/ unwired, premise stale** (waits on "strategy-browser-test", encodes retired CDP fixtures).

**Weak-model traps:** F16 buried non-negotiables + lazy loading = guaranteed violations; F17 unguarded `$QA_BROWSER_PW_SESSION` in Quick start; F18 undefined `pc('resize', …)` helper in waits.md:9 (also conflicts with the 1680×1050 Library sizing); F19 "verify via API" ambiguity at SKILL.md:124; F20 Library-first rule vs BI-Web-only workflow with no tie-break; F21 two competing element-list-prompt recipes with no primacy marker.

---

## Appendix B — qa-plan-orchestrator (agent report)

**F1. HIGH — SPAWN_BRIDGE documentation stale and self-contradictory.** SKILL.md:252 documents `copilot|api|claude|codex|stub|auto` with a GITHUB_TOKEN-based auto-detect; reality (`lib/spawn-bridge.mjs:5,31-35`): copilot/api throw "removed"; valid set is stub|claude|codex|orchestrator; auto-detect is claude→codex→stub. Table omits `orchestrator` — the value SKILL.md:264 itself mandates and `requireOrchestratorBridge` (spawnAgents.mjs:124-133) hard-requires for 5a/5b. run.sh:25 repeats the stale list.

**F2. MED — Docs say Teams, code sends Feishu.** SKILL.md:36,251 + workflow HTML say Teams. runPhase.mjs:671-693: notifyFeishu always attempted; notifyTeams only under undocumented `NOTIFY_TEAMS=true`. FEISHU_APP_ID/SECRET/CHAT_ID absent from the env table.

**F3. MED — Phase 4.5 missing from the phase table; its drafts invisible to draft discovery.** run.sh:161-162 and workflowState.mjs:14 run phase_4_5_xf_audit between 4b and 5a; SKILL.md:23-36 has no row; the draft-discovery regex (workflowState.mjs:312,823) cannot match `phase4_5` names; `selectPromotionSource` fallback omits it — if task.json is lost, recovery silently promotes the pre-XF phase4b draft.

**F4. MED — Agent mirror drift:** `.github/agents/` missing qa-reviewer and qa-wiki-compiler (dispatched by promptBuilders.mjs:741, runPhase.mjs:438) — phases 5a/5b and phase-0/7 wiki compile break under the copilot runtime.

**F5. MED — `references/docs-governance.md` governs files that don't exist** (reference.md, references/qa-plan-contract.md → moved to archive/, evals/evals.json, README.md).

**F6. MED — `templates/qa-plan-template.md` unwired and contradicts the enforced draft contract** (lacks required H1 + metadata table per phase4a.mjs:24-40; shows forbidden subcategory `<P1>` tags per promptBuilders.mjs:542).

**F7. MED — "Required" env vars never validated; load-bearing ones undocumented** (FQPO_PHASE_MAX_ATTEMPTS, NOTIFY_TEAMS, FEISHU_*, FQPO_SUPPORTING_SOURCES, JIRA_CLI_SCRIPT/CONFLUENCE_BIN/GH_BIN).

**F8. LOW — `--resume` is parse-and-discard** (run.sh:44); plain re-run is identical.

**F9. LOW — "Promise.all() parallelism" claim wrong for non-orchestrator bridges** (sequential loop, spawnAgents.mjs:62-68).

**F10. HIGH — Documented "max 3 rounds" is arithmetically unreachable; real cap is 5 attempts and fires mid-round-3.** Attempts increment on every runSpawnPhase entry including post-validation --resume; each completed round costs 2 attempts; round-3 validation is attempt 6 → OrchestratorMaxAttemptsError discards round-3 work and dies with a divergence error, not the documented graceful halt.

**F11. HIGH — Post-validation failure = no-respawn stuck loop.** Validator failure writes feedback + halt file and throws; round never advances; round-numbered output still exists so runSingleAgent returns cached output without re-spawning (spawnAgents.mjs:100-110); nothing deletes stale outputs; the in-prompt feedback path is dead code in orchestrator mode. Escapes (hand-edit draft, delete phase output) documented nowhere.

**F12. MED — Manual-resume handshake half-documented.** Resume detection = output_file exists non-empty; forgetting to write it silently re-emits the manifest and burns an attempt per cycle. SKILL.md:274 never states the re-emit consequence (confirmed = the user's memory note). Phase 7 objects_to_create.json via qa-dep-classifier confirmed (objectsManifestEmitter.mjs:122-151, idempotent).

**F13. MED — Verdict gates format-fragile but validated (good); dead `awaiting_approval` state never set; no human approval gate anywhere — Phase 7 finalizes and notifies fully automatically. Corrupt task.json silently degrades to defaults instead of halting.**

**F14. MED — Phase 4.5 injections outside the 5a preservation baseline.** resolvePreviousDraftPath maps 5a's "before" to phase4b (runPhase.mjs:1418-1424), not the XF-injected draft — an XF-injected scenario deleted during 5a passes preservation; 5b reconciliation records drops as legitimate OVERRIDDEN_BY_REVIEW, never challenges them; reconciliation is non-fatal.

**F15. LOW — Phase 7 bypasses runSpawnPhase: unbounded manifest re-emits possible; re-archives qa_plan_final on every spawn cycle.** XF retrieval determinism itself checks out (token-bag, minOverlap 2, no LLM in retrieval).

**F16. LOW — QA Plan Portal delivery tail (tools/qa-plan-portal/publish.sh) undocumented in the skill.**

**Weak-model traps:** F17 conflicting output-draft targets (manifest's output_draft_path = current round's seeded copy vs SKILL.md:305-307 r<N+1> instruction — overwriting destroys the round audit trail); F18 ambiguous "address every item, then re-run with --resume" (the intuitive reading is wrong in orchestrator mode); F19 no artifact records the round count (round numbers skip, e.g. r1→r3); F20 phase table omits 4.5 and Phase-0 wiki-compiler manifests, so a table-driven model won't expect those SPAWN_MANIFESTs.

---

## Appendix C — qa-browser-test (agent report)

**F1. HIGH — SKILL.md:137 claims subagents write `result.json`; the executor agent card (line 48: "Output a JSON summary:" — inline) and the generated prompt (scenarioRunner.mjs:256) never instruct it — the path exists only in the manifest's args.output_file.** Memory-verified reality stands: orchestrator must materialize the file; SKILL.md's claim is the drift. The loop step "Verify output_file exists" (SKILL.md:113) detects the miss but doesn't assign responsibility.

**F2. HIGH — Executor agent card instructs the retired CDP attach.** `.claude/agents/qa-scenario-executor.agent.md:22` "Attach to Chrome: playwright-cli attach --cdp=chrome" vs SKILL.md:348 "CDP attach is retired… must NOT". Same in the .github copy.

**F3. MED — Four agents missing from `.github/agents/`** (qa-test-planner, qa-test-reviewer, qa-run-summarizer, improvement-suggester) — under the default copilot runtime they fall back to general-purpose, silently losing qa-test-planner's `model: opus`. Also: reviewer/dep-classifier/summarizer/scenario-executor/standalone-file-creator/improvement-suggester have NO model: field at all — they inherit the parent model rather than "staying Sonnet".

**F4. MED — .github executor card still mandates the retired usage sidecar** ($QA_BROWSER_USAGE_PATH section, lines 77-96) which SKILL.md:406 says is retired (usage now estimated by commitUnit). The .claude copy was updated; the mirror was not.

**F5. MED — `lessons_learned.md` is a phantom artifact** (named as input by improvement-suggester + qa-run-summarizer cards; nothing produces it). improvement-suggester also claims cost_report.json is written by Stage 8 — it isn't.

**F6. MED — `--reconcile-progress` wired to the retired legacy layout** (matches only `scenario_result_scenario-\d+.json` at run root, which the current layout never produces and the reconciler hard-fails on) — silent no-op, still advertised in reference/cli-flags.md:72.

**F7. LOW — Broken/ambiguous refs:** "(see SKIPPED.md)" (SKILL.md:441) unresolvable (real one: docs/2026-06-10-qa-browser-defect-detection/SKIPPED.md); "10-stage pipeline" vs 13 stage handlers; Stage 8.6 runs before 8.5; runStage.mjs:958 says "Stage 3.5" for what SKILL.md calls 2.5; cli-flags.md omits --repro-report and QA_BROWSER_HEADLESS; SCENARIO_DEGRADED hint points at a model field that doesn't exist; orphan docs/workflow-diagram.html + benchmarks/.

**F8. LOW — strategy-test delegation contract consistent both sides (verified). One stale pointer: executor topic map sends Dashboard work to `dashboard-authoring.md` which is now a directory.**

**F9. HIGH — Pass-bias at three aggregation points.** reconciler.mjs:178 `status: result.status || 'pass'` (no enum validation); runStage.mjs:1239 same default; runStage.mjs:1621-1625 coerces any off-enum status to 'pass' in the final report AND `total: scenarioResults.length` counts only scenarios WITH a result.json — crashed/capped scenarios are excluded from Total entirely. Object-side worse: reconciler.mjs:103-109 defaults invalid object status to 'created'. The one strict gate (commitUnit RESULT_INVALID → exit 3) fires only if the orchestrator calls write-meta and heeds exit codes — SKILL.md never documents exit-code handling.

**F10. MED — Object-creation failure fallback undefined; dependents of failed scenarios silently stranded.** failed is terminal; no retry/re-dispatch path; Stage 5 completes with no signal; Stage 6 dispatches dependent scenarios ungated (non-matrix path); dependency gating requires deps === 'pass', so dependents of failures stay `pending` forever, never `blocked`, and vanish from Total (F9). MAX_SPAWN_ATTEMPTS=3 exits the same invisible way.

**F11. MED — Lane instrumentation-residue half-addressed.** Prevention exists (network-injection.md:54 restore-always); but zero guidance to re-verify a suspicious TypeError in a pristine session before recording a defect — the exact memory failure mode. Plan-B mechanical isolation isolates artifacts, not browser-page state.

**F12. MED — Claude-runtime env injection undocumented (the .env.sh gotcha).** Manifests carry entry.openclaw.env (PW_SESSION/SCREENSHOT_DIR/UNIT_ID/USAGE_PATH); bootstrap hard-fails without it; but the Agent tool can't set per-subagent env and 5 parallel lanes need different PW_SESSION values — the working per-unit .env.sh pattern appears nowhere (grep = 0). Compounding: the prompt renders a WRONG screenshot path (`<runDir>/screenshots/<id>/` vs actual `<runDir>/scenarios/<id>/screenshots/`).

**F13. LOW — Pacing encoded ✓ (unitPromptBlocks.mjs:11); TMPDIR=/tmp NOT encoded (zero hits, still tribal); authToken redaction FIXED (defectFingerprint.mjs:22-27 + tests); ErrorSignal via page.on ✓; resume real ✓; but lessonsText always passed as '' (runStage.mjs:1481) so "Lessons from Prior Scenarios" never activates.**

**Weak-model traps:** F14 "Retry up to 3 times before marking the run degraded" / "ask the user to re-run the subagent" name actions with no mechanism; F15 Stage-6 dashboard-editor preflight has no skip rubric for non-dashboard runs (a literal model will fail-fast a runnable Report Editor run); F16 resumability whiplash (SKILL.md:28 "not resumable" vs :71 `--resume`); F17 invisible control loops (Stage-4 review FAIL → reset 3-4, max 3, unparseable verdict silently proceeds as PASS — all undocumented; 8.6-before-8.5 reads as an error).

---

## Appendix D — qa-summary (agent report)

**1. HIGH — Phase-4 approval handshake is pure tribal knowledge.** QA_SUMMARY_APPROVAL_DECISION/FEEDBACK read only in phase4.mjs:36-37; zero mentions in SKILL.md/references. SKILL.md:62-71's loop says "If verdict accept: proceed to phase 5" but the real path (phase4.mjs:266-284) sets awaiting_approval, prints "Awaiting APPROVE", exits 2. Docs and state machine diverge at the most safety-critical step.

**2. HIGH — Confluence title claim false for update_existing.** SKILL.md:91 "Always set to `<KEY>: <summary>`"; update mode passes only --page-id and the publisher updates only the body — title never applied (matches memory "phase 5 rename via REST"). Documented nowhere.

**3. HIGH — Publish merge contract contradicts code (data-loss hazard).** references/publish-and-notification.md:7-14 requires preserving non-summary page content; mergeConfluenceMarkdown.mjs:124-130 deliberately returns the bare summary for both modes — wiping any other content on the target page. The merge functions above are dead code.

**4. MED — references/runtime-and-state.md stale on nearly every contract** (run root, manifest schemas, removed qa-summary-review skill, nonexistent notify_feishu.sh path).

**5. MED — Inputs table mismatch.** SPAWN_BRIDGE "claude|codex|api|stub|auto (default auto)" (SKILL.md:81) contradicts SKILL.md:49 and CLAUDE.md; TEAMS_WEBHOOK_URL read by no script; undocumented functional vars: DEFECT_REUSE_CHOICE, REFRESH_MODE, PUBLISH_MODE, NOTIFICATION_TARGET, SKIP_NOTIFICATION, PLANNER_RUN_ROOT, DEFECTS_RUN_ROOT, PUBLISH_SPACE/DEFAULT_PUBLISH_SPACE, SE_DESIGN_URL, approval vars; PUBLISH_TITLE collected but never used; FEISHU_* "Required: Yes" yet phase 6 silently skips without FEISHU_CHAT_ID.

**6. MED — config mismatch:** phase5.mjs:346-348 reads default_publish_space that no config defines; two divergent hardcoded default spaces ('QA' at :344, dead 'CQT' at :92).

**7. MED — Skill-reuse partially violated:** phase1.mjs:34,102 and phase5.mjs:165 spawn bare `jira` (bypassing jira-run.sh's load_jira_env → silent metadata fallback); phase5.mjs:190-218 hand-rolls Confluence REST search.

**8. MED — qa-reviewer agent missing from .github/agents/** (dispatch by name fails under default copilot runtime).

**9. MED — NO_PROXY/.atlassian.net 503 fact undocumented anywhere** (surfaces only as "BLOCKED: Confluence access validation failed").

**10. LOW — Residual stale mentions** (summary-formatting.md:52 assigns verification to the removed qa-summary-review skill).

**11. HIGH — Phase 2 defects-analysis auto-invoke silently produces false "zero defects" under the mandated bridge.** phase2.mjs:294-298 spawnSync's defects-analysis/orchestrate.sh with inherited env; with SPAWN_BRIDGE=orchestrator the child exits 0 at its FIRST SPAWN_MANIFEST with no artifacts; nobody spawns the child's manifest; phase 2 proceeds unconditionally; the defect-summary subagent finds an empty dir and writes no_defects.json — a plausible-looking wrong "no defects" summary. No post-invoke artifact-existence gate; 5-minute watchdog unrealistic anyway.

**12. HIGH — Phase 5 has no approval gate.** runPhase5 never checks overall_status === 'approved'. Combined with finding 1 (docs say accept → phase 5), publish is reachable without human approval, violating publish-and-notification.md:26.

**13. OK — Missing-planner fallback well-defined (phase0 pre-validation with actionable BLOCK; PLANNER_PLAN_PATH override documented).**

**14. MED — Review convergence depends on running the undocumented --post.** MAX_ROUNDS=3 enforced only in --post; round increments only via --post; SKILL.md's loop never says run --post → unbounded loop bounded only by agent discipline. Reviewer is report-only; orchestrator LLM is the fixer; no escapeTablePipes re-run after manual edits.

**15. MED — Phase 6 re-runs spam Feishu** (no already-sent guard; resolveResumePhase returns 6 after completion, so re-invoking orchestrate.sh re-sends every time). Confluence side better (update idempotent; create dedups by title) though title instability can fork a duplicate page, after which the exactly-one-match resolver BLOCKs.

**16. MED — Feishu env/cwd and chat-id plumbing bugs (explains "phase 6 needs .env").** notify_feishu spawned with cwd=runDir; loadDotenv('.env') resolves against cwd → looks in output/qa-summary/<KEY>/.env then ~/.qa-skills/.env; repo-root .env never loaded. Phase 6 resolves chatId honoring NOTIFICATION_TARGET but never passes it; notify_feishu re-derives from FEISHU_CHAT_ID only.

**17. LOW — Secrets handling compliant.**

**18. MED — Upstream coupling convention-based; one hardcoded relative path breaks under custom run-dir** (build_feature_context_spawn_manifest.mjs `${runDir}/../../../output/qa-plan-orchestrator/...`); phase2 status buckets omit Reopened/Blocked.

**19. LOW — ~1,300 lines of dead drafting code** (buildSummaryDraft.mjs etc.) implying script-generated drafting, contradicting the actual LLM-driven phase 3 and the repo anti-pattern.

**Weak-model traps:** 20 SPAWN_BRIDGE table invites bridge-less runs (stub can fabricate outputs); 21 "YOU apply fixes… Loop back to step 1" with no rubric and no --post → frozen round counter and unapproved publish; 22 "Re-run the same phase with --post" ambiguous (orchestrate.sh resume re-emits the identical manifest forever); 23 output_file pattern (1) never used by qa-summary manifests — pattern-matching models may clobber subagent JSON; 24 awaiting-approval exits 2 like BLOCKED — a model treating exit-2 as failure retries instead of asking, and the env-var resume mechanic is undocumented so it can't discover APPROVE.

---

## Appendix E — eks-env (agent report)

**F1. MED — env.json fully orphaned** (zero refs; 5 of 22 envs; dated April 27; contains expired AWS presigned URLs with STS session tokens checked in). Superseded by scripts/migration-config.json.

**F2. MED — references/debug.md lines 42–115 and 117–189 are an identical duplicated Elasticsearch section.**

**F3. MED — Script spot-checks match; drifts:** scripts.md:78-118 documents --restore-mysql but not --restore-sap (update-env.sh:23 + SKILL.md:117 support it); eks-doctor.sh:13 header stale (says restart operator; preferred fix per debug.md:837 is eks-resume — runtime output at :361 is correct); backup-sso-s3.sh --region/--image undocumented.

**F4. MED — backup.md embeds a stale foreign copy of the script** (EKS_DIR=/Users/xuezhang/…; 11-env alias map). Real backup-to-s3.sh:34-50 has a private to_namespace() (11 aliases) instead of sourcing resolve-ns.sh (22) — SKILL.md:39 "All scripts accept either the short alias…" is FALSE for eks-backup (`eks-backup 54nav` → "Unknown alias").

**F5. LOW — zshrc alias block missing 4stze/osk33/54nav; resolve-ns.sh covers all 22 (+ undocumented ywtn typo-alias).**

**F6. — migrate-nfs well documented (current, tested, includes viz-plugin capture from 3efb08e8).**

**F7. MED — backup-sso-s3.sh uncommitted modification undocumented and untested** (multi imagePullSecrets copy for 401 on cold nodes; Ready timeout 120→300s; failure dumps pod events) — backup.md silent, header stale, test has zero assertions on it. Shipped ahead of its test per the repo's own TDD contract.

**F8. HIGH — No deterministic OUTAGE triage order.** debug.md = 3 generic commands + 11 "Common failure" sections in discovery order. Only prioritized triage is eks-doctor.sh:360-368's verdict list, and nothing says "run eks-doctor first". Collab CrashLoopBackOff has ≥3 memory-documented causes (GC spiral, stale istio sidecar, redis secret projection) — zero are in the skill; the only collab text (debug.md:205) calls it "collateral, not the root cause".

**F9. HIGH — Destructive-action guardrails absent where it hurts most.** Present: SLOW-cp, USL coordinator, PA columns, operator-owned secrets, Retain-before-PVC-delete. Missing: operator restart has NO preconditions (no ACR pre-check — restarting during ACR outage traps you wedged; no stop-loss — SKILL.md:241 says "restart again", memory says stop after ~2 and escalate; the hourly cron alert actively instructs the trap); no "do NOT delete the repository pod" for the PG-on-NFS startup race (not in the skill at all); "Delete an environment" (SKILL.md:253-257) is a bare kubectl delete with the PVC/MstrEnvironmentRecord caveats living only in migrate-nfs.md Gotchas.

**F10. MED — No symptom→section runbook index;** some lessons exist only as one-paragraph bullets in SKILL.md Notes (webhook race, strict-decoding); nightly-revert traps entirely absent (zero hits for nightly/22:33).

**Gap analysis — keyword scan:** covered: informer, helm lock/pending-upgrade, etl_pa_version, internalRevision, nfs_wait (init-job case only). NOT covered: ACR-outage, cgr/chainguard, synchronous_commit, stale istio sidecar-as-cause, redis-password projection, DSSMDJRNINFO/jrninfo, cordon, pg_cancel, nightly/22:33, force_status, cloud-connector jar. Roughly 12 of ~30 memory lessons codified.

**Top 10 missing lessons to port:** (1) ACR reachability (20.49.102.149:443) before ANY operator restart; (2) persistent informer-race stop-loss (100+× = stop after ~2 restarts, escalate); (3) collab CrashLoop triad (V8 GC spiral → 4Gi + NODE_OPTIONS; stale Envoy 15012-refused → delete pod; redis-master projected redis-password → delete redis then collab); (4) nightly ~22:33 reverts (collab resources; postgres RHEL→Chainguard en_US.utf8 FATAL, interim lc_*→C.UTF-8 or pin RHEL tag); (5) repository PG-on-NFS startup race self-heals 90s–75min, do NOT delete pod; (6) iserver OUTAGE = node-local NFS wedge (D-state nfs_wait; cordon + force-delete); (7) restart NFS metadata-migration kill-loop (synchronous_commit=off + reload, then RESET); (8) pk_jrninfo dup-key = benign downstream of Memory Contract Manager OOM (fix 32Gi); (9) cgr family (PRE_CHECK deadlock manual-roll; byob return-1 configmap patch; cloud-connector .00039 corrupt jar → pin .00023); (10) 409+rejected-resume = healthy MONITORING_UPGRADED just wait; 0202/0217 requests>limits; usl-cleanup-orphans; PA hourly-ETL login hang (pg_cancel_backend).

**Weak-model traps:** SKILL.md:237-241 restart loop with no preconditions; debug.md:205 "collateral" sentence over-generalizes to "collab CrashLoop = ignore"; debug.md:1023-1026 "operator won't advance while paconsumer ERROR" read alone hides the wedged-operator-pod case (check pod AGE); debug.md:977-987 two-step status→spec patch loses the race (memory fix = single combined merge patch); SKILL.md:255 bare delete; eks-operator-watch.sh:8 cites the user's private memory key as documentation.

---

## Appendix F — Repo-wide audit (agent report)

**1.1 HIGH — README covers ~19 of 33 skills** (missing: agent-browser, agent-idempotency, android-jobs-analyze, eks-env, fix-tracker, library-language-users, locale-test, ocu-sanity-test, pptx, qa-plan-gap-miner, strategy-knowledge, strategy-object-inventory, tavily-search, qa-skills-upgrade).

**1.2 — VERSION/CHANGELOG fresh ✓ (0.15.31.7 both).**

**1.3 MED — Frontmatter contract:** 5 skills missing `command:` (agent-browser, eks-env, fix-batch, fix-script-failure, qa-skills-upgrade); AGENTS.md additionally requires `version:` which only eks-env has — AGENTS.md and CLAUDE.md disagree on the contract.

**1.4 MED — Test-location convention violated** by jenkins (9 colocated), analyze-job-report (4), qa-plan-orchestrator (3 in scripts/lib), rca-orchestrator (2), bin (4), lib/teams + lib/feishu clients and ~7 template tests.

**1.5 — Spawn-bridge docs match code ✓; ADRs clean (11 spot-checked).**

**2.1 HIGH — Agent mirror substantially broken:** 15 agents ONLY in .claude/agents/ (qa-reviewer, qa-test-planner, qa-test-reviewer, qa-run-summarizer, qa-wiki-compiler, rca-writer, testing-plan-generator, explain-defect-writer, daily-update-writer, ci-batch-report-analyzer, improvement-suggester, image-comparison-reviewer, android-console-log-analyzer, android-image-comparison-reviewer) despite copilot default reading .github/agents/. 4 mirrored pairs drifted (qa-object-creator, qa-scenario-executor, qa-standalone-file-creator carry a usage-sidecar section only on the .github side; qa-refactor minor). model: fields agree where present.

**2.2 HIGH — Committed shadow copy `.claude/skills/fix-batch/`** with a different contract than skills/fix-batch (Claude-sequential-all-TCs + lint_run_dir.sh gate vs Copilot one-TC-per-session); lint_run_dir.sh exists ONLY in the shadow. Also committed-real: .claude/skills/employee-review (no skills/ counterpart), .claude/skills/playwright-cli.

**2.3 MED — .claude/skills symlinks: 9 missing** (incl. advertised /explain-defect and /ready-defects), **1 dangling** (markxmind).

**2.4 LOW — Dead lib modules:** lib/tryImportWiki.mjs (only its own test), lib/link-helpers.sh (zero refs). Everything else live.

**2.5 LOW/MED — knowledge/ archive convention real and coded** (articleCompiler.mjs:194 produces .md.archived-<date>; catalogBuilder filters correctly) **but undocumented in knowledge/ itself** — the git-status pattern is only inferable from strategy-knowledge's CHANGELOG + one SKILL.md line.

**2.6 LOW — Output convention compliant where checked; dual `output/` + `outputs/` roots both gitignored, gstack-era `outputs/` holds per-skill dirs.**

**2.7 MED — Telemetry instruction-wired only:** 26/33 SKILL.md files embed it; missing from agent-browser, eks-env, library-language-users, locale-test, ocu-sanity-test, qa-browser-test, strategy-test; no hook enforcement (settings.json has only a PostToolUse line-limit hook).

**3.1 HIGH — CLAUDE.md "Skill routing" table routes to 7 nonexistent gstack skills** (office-hours, investigate, document-release, retro, design-consultation, design-review, plan-eng-review) and routes "QA, test the site, find bugs" to the generic gstack `qa` rather than qa-browser-test — and declares routing a BLOCKING first action.

**3.2 MED — ~/.claude/skills/gstack.bak still registers as an invocable skill.**

**3.3 — Defect-skill family separation documented ✓ (README.md:272-283).**

**3.4 MED — Stale root HANDOFF.md (April 25, mid-Stage-5 of a finished run)** + the SOP says read HANDOFF.md first on "continue". TODOS.md accretes without freshness markers.

**Top-5 cold-model confusers:** routing table (3.1); dual fix-batch (2.2); agent-runtime split-brain (2.1); stale HANDOFF.md (3.4); README half-coverage + symlink gaps (1.1/2.3/2.6).
