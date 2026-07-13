# Item 005 — Acceptance re-run — OPERATIONAL RUNBOOK

Run: `parity-recall-fix` · Item 5 · Spec: `docs/2026-07-13-parity-recall-fix/items/005-spec.md`
**Executor: the autodev orchestrator itself** (it drives phases + spawns manifest agents natively;
subagents never spawn). Small Sonnet dispatches are fine for mechanical legs (jq extraction, doc edits).
This is a **proof** item, not a code change — the only code that may change is the narrow G6 recall lever
(criterion 10), and only if `combined < 0.70`.

**One-paragraph orientation.** Cut a fresh worktree, seed the 2026-07-12 evidence so inputs are byte-identical,
drive `run.sh BCIN-8337` end-to-end with `FQPO_EXHAUSTIVE_DRAFT=1` (exhaustive 4a → 4c compress), assert the run
actually took the exhaustive path (RD-2), score the phase-6 draft with the Item-004 deterministic-credit scorer +
a real `claude-opus-4-8` judge in manifest mode (`bundle_version: 2`, split recall), read the numbers against the
Q1 gates, apply the RD-1 G6 branch, then write the committable acceptance doc and update §6 + TODOS. NUL-guard,
commit by explicit path, **no push**.

**Invariant for every `run.sh` call.** Env vars and `--dry-run` / `--allow-provisional-ux` are **not** persisted in
`task.json` — `run.sh` re-parses them each call. Prefix **every** invocation with the full env block and repeat the
flags. The seed URLs (`--confluence-url` / `--figma-url`) are the exception: they persist into `task.json` after call 1
and are ignored thereafter, so pass them only on call 1.

```
ENV='FQPO_EXHAUSTIVE_DRAFT=1 STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false SPAWN_BRIDGE=orchestrator
     SUBAGENT_RUNTIME=claude FQPO_PHASE_MAX_ATTEMPTS=5'   # conceptual; expand inline on each call
```

Canonical constants used throughout:

| Name | Value |
|---|---|
| ISSUE_KEY | `BCIN-8337` |
| Worktree branch | `claude/parity-recall-fix-005` (from `autodev/parity-recall-fix-feature`) |
| Run dir (in worktree) | `<WT>/output/qa-plan-orchestrator/BCIN-8337` |
| READ-ONLY seed source | `<MAIN>/output/qa-plan-orchestrator/BCIN-8337` (the 2026-07-12 canonical run) |
| Confluence URL | `https://microstrategy.atlassian.net/wiki/spaces/~6102bba3ec92ab007082a489/pages/6441893983/Advanced+Sort+Editor+Column-Axis+Metric+Sort+Design` |
| Figma URL | `https://www.figma.com/design/6LPtH1nTu6VtmdencRGPLu/Report-Enhancements-2026-Q3?node-id=150-1553&t=YF5nKJMRHdacM77e-1` |
| Golden | `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.xmind` (96 leaves) |
| Q1 gates | `combined ≥ 0.70` · `duplicateRate < 0.05` · `size.bytes ≤ 60667` |

Let `<MAIN>` = `/Users/xuyin/Documents/Repository/qa-skills` (this checkout). `<WT>` = the worktree path created in Step 0.

---

## Step 0 — Worktree + env preconditions

0.1 **Create the worktree** (feature work never on the feature branch directly):

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
git worktree add -b claude/parity-recall-fix-005 \
  ../qa-skills-005 autodev/parity-recall-fix-feature
WT=$(cd ../qa-skills-005 && pwd)
```

0.2 **Copy gitignored infra the worktree checkout does NOT carry** (`.env`, `node_modules` are gitignored, so a fresh
worktree lacks them):

```bash
cp /Users/xuyin/Documents/Repository/qa-skills/.env "$WT/.env"        # Jira/Confluence/Feishu creds
```

0.3 **Node + installs.** `.nvmrc` pins Node 22 (minimum). Install at the **three** package roots the run + scorer use
(root, skill, benchmarks) — each has its own `package.json` and its own gitignored `node_modules`:

```bash
cd "$WT" && export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh" && nvm use 22
npm install --prefix "$WT"
npm install --prefix "$WT/skills/qa-plan-orchestrator"
npm install --prefix "$WT/skills/qa-plan-orchestrator/benchmarks/qa-plan-v2"
```

0.4 **Env facts to hold true** (assert, don't assume):
- `STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false` — the run must not mutate the reviewed wiki (the spurious
  BCIN-8337→BCIN-8729 fuse was declined on 2026-07-12; keep the guard). Passed inline per call.
- `FQPO_EXHAUSTIVE_DRAFT=1` — inverts phase 4 (RD-2 depends on this being set for the *whole* run).
- `SPAWN_BRIDGE=orchestrator`, `SUBAGENT_RUNTIME=claude` — the executor spawns via the Claude Code Agent tool.
- `FQPO_PHASE_MAX_ATTEMPTS=5` — per-phase attempts cap (default; set explicitly).
- **TAVILY is NOT needed** — auto-promote is off and XF audit reads the local `knowledge/` base; no web search leg runs.
  Do not block the run on a missing `TAVILY_API_KEY`.
- Confirm routing will resolve T1 (RD-5): `jq '.features["BCIN-8337"].feature_type' "$WT/skills/qa-plan-orchestrator/references/parity-map.json"` → `"parity-port"`. If this is absent, `HALT_ROUTING_UNCONFIRMED` (exit 5) will fire — see Contingencies.

---

## Step 1 — Input-equivalence seeding (READ-ONLY source → fresh run dir)

Goal: the regen consumes the **identical** Jira/Confluence/Figma evidence the 2026-07-12 run did, so any divergence in
the result is the measured signal, not input drift. Achieve this by pre-placing the 2026-07-12 evidence in the fresh
run dir so the phase-1 resume handshake finds it cached and skips re-fetch. **Never copy `task.json`** — RD-2 requires a
fresh run dir with no pre-existing `task.json` (a stale stamp silently downgrades the run to legacy and skips phase 4c).

```bash
SRC=/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8337   # READ-ONLY
DST="$WT/output/qa-plan-orchestrator/BCIN-8337"
mkdir -p "$DST/context"

# 1a. Phase-1 raw agent outputs (run-root) — these are the phase-1 manifest output_files;
#     their presence lets the executor skip the phase-1 dispatch on --resume.
cp "$SRC/phase1_jira_output.md"        "$DST/phase1_jira_output.md"
cp "$SRC/phase1_confluence_output.md"  "$DST/phase1_confluence_output.md"
cp "$SRC/phase1_figma_output.md"       "$DST/phase1_figma_output.md"

# 1b. Derived evidence in context/ (inputs to phases 2/2.5/3).
for f in jira_issue_BCIN-8337.md jira_related_issues_BCIN-8337.md \
         confluence_design_BCIN-8337.md confluence_raw_6441893983.md \
         design_contracts_BCIN-8337.md figma_metadata_BCIN-8337.md \
         wiki_knowledge_BCIN-8337.md; do
  cp "$SRC/context/$f" "$DST/context/$f"
done
```

1c. **Verify the seed and the RD-2 precondition:**

```bash
# checksums match the READ-ONLY source
( cd "$SRC" && shasum phase1_*_output.md context/{jira_issue,jira_related_issues,confluence_design,confluence_raw,design_contracts,figma_metadata,wiki_knowledge}_*.md ) > /tmp/seed.expected
( cd "$DST" && shasum phase1_*_output.md context/{jira_issue,jira_related_issues,confluence_design,confluence_raw,design_contracts,figma_metadata,wiki_knowledge}_*.md ) > /tmp/seed.actual
diff /tmp/seed.expected /tmp/seed.actual && echo "SEED OK"

# RD-2 guard — MUST print "no task.json (good)"
[ -f "$DST/task.json" ] && echo "ABORT: pre-existing task.json — RD-2 trap" || echo "no task.json (good)"
```

> Judgment call: seeding is the offline guarantee. If the executor instead lets phases 0–1 re-fetch live (creds are in
> `.env`), that is still input-equivalent — page 6441893983 and BCIN-8337 are unchanged since 2026-07-12. If re-fetch is
> chosen, skip 1a/1b, do not seed, and the phase-1 loop below dispatches the three source-family agents normally.

---

## Step 2 — Phase-by-phase drive loop

**Call 1 (fresh — expect the phase-0.5 halt):**

```bash
cd "$WT"
FQPO_EXHAUSTIVE_DRAFT=1 STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false SPAWN_BRIDGE=orchestrator \
SUBAGENT_RUNTIME=claude FQPO_PHASE_MAX_ATTEMPTS=5 \
  bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8337 --dry-run \
  --confluence-url '<Confluence URL>' --figma-url '<Figma URL>'
```

Expected: phase0 runs in-process (catalog reindex; **promotion skipped** because auto-promote is off), then
**`HALT_UX_PREFLIGHT` (exit 3)** at phase 0.5 — the Figma gate fires because `--figma-url` was supplied and the
headless CDP session is unreachable. This is the ONLY halt expected (RD-5).

**Call 2 (stand the gate down, then loop):**

```bash
FQPO_EXHAUSTIVE_DRAFT=1 STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false SPAWN_BRIDGE=orchestrator \
SUBAGENT_RUNTIME=claude FQPO_PHASE_MAX_ATTEMPTS=5 \
  bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8337 --resume --allow-provisional-ux --dry-run
```

This stamps the `figma-pending` marker into `task.json.provisional`, tells phase-1's figma agent evidence is pending,
and advances. From here, repeat the **drive cycle** for every `SPAWN_MANIFEST:` line:

> **Drive cycle.** (1) A `run.sh … --resume --allow-provisional-ux --dry-run` call prints `SPAWN_MANIFEST: <path>`.
> (2) Read `<path>`; for each `requests[]` entry spawn **one** Agent — `agentName` present ⇒ that agent type with
> `entry.openclaw.args.task` as the prompt; else a general-purpose Agent with the task text. (3) Write each subagent's
> response to the **exact** `entry.openclaw.args.output_file`. (4) Re-run the same `--resume` command. If the identical
> manifest re-appears, you did not write `output_file` — write it, resume again. Independent requests spawn in parallel.
> **Subagents never spawn agents.**

Per-phase expectations (each `--resume --allow-provisional-ux --dry-run`):

| Phase | Manifest / signal | Agent type(s) | Output file(s) written by the agent | Notes |
|---|---|---|---|---|
| 0 | in-process | — | `context/runtime_setup_*` | promotion skipped (auto-promote off) |
| 0.5 | `HALT_UX_PREFLIGHT` (exit 3) → cleared by `--allow-provisional-ux` | — | stamps `provisional:["figma-pending"]` | expected once |
| 1 | `SPAWN_MANIFEST` (3 req) | general-purpose ×3 | `phase1_jira_output.md`, `phase1_confluence_output.md`, `phase1_figma_output.md` | **skipped if seeded** (outputs already cached ⇒ resume straight through) |
| 2 | in-process | — | `context/artifact_lookup_*` | — |
| 2.5 | `SPAWN_MANIFEST` (1 req) | `qa-spine-resolver` | `coverage_spine.json` | routes T1 (parity-map) → no exit 5 |
| 3 | `SPAWN_MANIFEST` (1 req) | general-purpose | `phase3_output.md` → `context/coverage_ledger_*` | **`drafting_mode` is stamped at the phase3→4a boundary** |
| 4a | `SPAWN_MANIFEST` (N shards) | general-purpose ×N (drafting) | shard outputs → `drafts/qa_plan_phase4a_r1.md` | exhaustive: one candidate per spine value; stamps `drafting_mode="exhaustive"` |
| 4c | `SPAWN_MANIFEST` (**one req per multi-member group**) | `qa-compress` ×G | `compress_group_g<i>_r<n>.json` → applied to `drafts/qa_plan_phase4c_r<n>.md` | gated on the stamp; emits `PHASE_4C_COMPLETE`; writes `task.priority_budget_diagnostic` (§8.1) |
| 4b | `SPAWN_MANIFEST` (1 req) | general-purpose | `drafts/qa_plan_phase4b_r1.md` | canonical top-layer grouping |
| 4.5 | `SPAWN_MANIFEST` (1 req) | `qa-xf-auditor` | `drafts/qa_plan_phase4_5_r1.md` | default-on; local knowledge only |
| 5a | `SPAWN_MANIFEST` (1 req, `qa-reviewer`) | `qa-reviewer` then (on return) `qa-refactor` | review log = `output_file`; draft = `output_draft_path`; delta = `context/review_delta_BCIN-8337.md` | max 3 rounds; write log and draft to their OWN paths |
| 5b | `SPAWN_MANIFEST` (1 req, `qa-reviewer`) | `qa-reviewer` then `qa-refactor` | checkpoint delta = `context/checkpoint_delta_BCIN-8337.md` | max 3 rounds |
| 6 | `SPAWN_MANIFEST` (1 req) | general-purpose | `drafts/qa_plan_phase6_r<N>.md` | **this is what the scorer reads** (loadFinalDraft = highest phase6 draft) |
| 7 | `SPAWN_MANIFEST` (qa-dep-classifier, Form A) | `qa-dep-classifier` | `objects_to_create.json`; promotes `qa_plan_final.md` | `--dry-run` skips the Feishu/Teams notification |

Terminal signal: `=== QA Plan Orchestrator Complete: BCIN-8337 ===`. (The post-run cost/`suggest` steps may emit one more
`SPAWN_MANIFEST` for the improvement-suggester — dispatch a general-purpose agent to its `output_file` and resume once,
or ignore it; it does not affect the acceptance numbers.)

---

## Step 3 — Assert the exhaustive path actually ran (RD-2, criterion 1)

Do **not** infer exhaustive mode from the env var. Assert both facts:

```bash
DST="$WT/output/qa-plan-orchestrator/BCIN-8337"
jq -r '.drafting_mode' "$DST/task.json"                    # MUST be "exhaustive"
ls "$DST/drafts/"qa_plan_phase4c_r*.md                     # MUST list ≥1 phase-4c artifact
jq -r '.provisional' "$DST/task.json"                      # ["figma-pending"] (PROVISIONAL banner present)
grep -c -i 'PROVISIONAL' "$DST/qa_plan_final.md"           # ≥1 (banner baked in)
```

If `drafting_mode != "exhaustive"` or no `qa_plan_phase4c_r*.md` exists, the run silently downgraded to legacy
(RD-2 trap) — the plan is invalid for acceptance. Remediation: confirm no stale `task.json` was seeded, wipe
`"$DST"`, re-seed (Step 1), re-run from Call 1.

---

## Step 4 — Score the plan (deterministic pre-pass + real judge, manifest mode)

The scorer reads the **latest `drafts/qa_plan_phase6_r<N>.md`** (not `qa_plan_final.md` — content is identical, but the
entry point is `loadFinalDraft`). Run **from the worktree root** (`goldenOracle.mjs` resolves `goldens/` + rubric via
`import.meta.url`; the run.sh + node paths assume repo-root cwd).

**Pass 1 — emit the judge manifests + a PENDING bundle:**

```bash
cd "$WT"
GOLDEN_ORACLE_JUDGE_MODEL=claude-opus-4-8 \
  node skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs \
    --golden-oracle BCIN-8337 --run-dir "$WT/output/qa-plan-orchestrator/BCIN-8337"
```

(`LLM_GRADER_BRIDGE` **unset** ⇒ manifest mode. The judge results do not exist yet, so this writes the two manifests
and a PENDING `bundle_version: 2` bundle with the deterministic leg populated and the judge leg `null`, then exits 0.)

Manifests written under `<run-dir>/eval/`:
- `golden_oracle_recall_manifest.json` — **1** request → `output_file` `golden_oracle_recall_result.json`
  (residual golden leaves × current plan; also carries the dup-pair judging).
- `golden_oracle_calibration_replay_manifest.json` — **2** requests →
  `golden_oracle_calibration_replay_feature_result.json` and `golden_oracle_calibration_replay_rule3_result.json`
  (frozen plan-snapshots × their full labeled sets; this is the trust gate, independent of the current plan).

**Dispatch the judges (3 subagents total).** For each request in each manifest, spawn a **general-purpose Agent with
model opus (claude-opus-4-8)** — the `agentName` is `general-purpose` and the model must match the `judge_model_id` label.
Prompt = `requests[i].openclaw.args.task` (the fully-filled rubric). Write the JSON verdict to
`requests[i].openclaw.args.output_file`. The judge subagent **must not** spawn further agents (residual-only judging,
Item 004). Required result schema:

- recall result: `{ "per_leaf": [ { "leaf": "...", "verdict": "covered|missed", "evidence": "<verbatim plan quote — REQUIRED and non-empty when covered>" } ], "dup_pairs": [ { "a": "...", "b": "...", "verdict": "duplicate|distinct" } ], "rubric_version": "v3" }`. A `covered` verdict with empty `evidence` makes the scorer throw `GOLDEN_ORACLE_MISSING_EVIDENCE` — the judge must quote real plan text.
- each calibration replay result: `{ "per_leaf": [ { "leaf": "...", "verdict": "covered|missed", "evidence": "..." } ], "rubric_version": "v3" }` over that snapshot's labeled leaves.

**Pass 2 — assemble the full bundle** (re-run the identical Pass-1 command). Now the three result files exist, so
`scoreGoldenOracle` assembles `bundle_version: 2` with `recall.combined`, `duplicateRate`, `calibration`, `untrusted`,
and writes `<run-dir>/eval/golden_oracle_BCIN-8337.json`.

---

## Step 5 — Extract the numbers (jq) + §8.1 telemetry row

```bash
B="$WT/output/qa-plan-orchestrator/BCIN-8337/eval/golden_oracle_BCIN-8337.json"

jq '{
  bundle_version,
  size_bytes: .size.bytes, scenarioCount: .size.scenarioCount,
  total: .recall.total_golden_leaves,
  deterministic_covered: .recall.deterministic_covered,
  judge_covered: .recall.judge_covered,
  residual_count: .recall.residual_count,
  deterministic: .recall.deterministic,
  judge: .recall.judge,
  combined: .recall.combined,
  duplicateRate,
  calibration_agreement: .calibration.agreement,
  calibration_trusted: .calibration.trusted,
  untrusted
}' "$B"
```

- **Acceptance number = `.recall.combined`.** `.recall.deterministic` is trusted by construction (Item-004 pre-passes);
  `.recall.judge` carries the calibration `untrusted` flag — report the split and the trust state honestly.
- **Dup = `.duplicateRate`** (post-4c compress; baseline ~25%). **Size = `.size.bytes`** (baseline ceiling 60,667 B).

**§8.1 telemetry row (RD-6, criterion 5)** — the first real data point, written live by the phase-4c run:

```bash
jq '.priority_budget_diagnostic' "$WT/output/qa-plan-orchestrator/BCIN-8337/task.json"
# { candidate_count, compressed_count, band, budget, formula, computed_at }
jq '.priority_budget_diagnostic' "$WT/output/qa-plan-orchestrator/BCIN-8337/run.json"   # mirror
```

Both must be **non-null and populated from this run** (not the legacy canonical run, whose value is `null`).
`candidate_count` = exhaustive 4a scenario count, `compressed_count` = post-4c count, `band` = its budget band.
This row lives in the gitignored run tree; its **location** is what criterion-8/§8.1 record (see Step 8).

---

## Step 6 — Q1 gates + RD-1 G6 branch

Evaluate the three gates:

| Gate | Pass condition | Source |
|---|---|---|
| Recall | `.recall.combined ≥ 0.70` | bundle |
| Duplicates | `.duplicateRate < 0.05` | bundle |
| Size | `.size.bytes ≤ 60667` | bundle |

**RD-1 branch (the refined G6 gate — this is the crux):**

1. **Recall miss** (`combined < 0.70`, regardless of dup/size): run **exactly ONE** adjustment round, then **one**
   re-run of Steps 1–5. The round may touch **only** the three approved levers (criterion 10), each verified isolated
   from the calibration/trust gate:
   - **Naming alignment** — dimension-value spellings in `knowledge/domain/capability-matrix-advanced-sort.md` and the
     spine resolver so declared values normalize-match golden leaf values (knowledge, **never** the golden).
   - **Per-axis dimension ids** — the article `axes:` field / `-rows` `-columns` suffixes (G3), no `Iterates:` grammar change.
   - **Matcher normalization** — `normalize()` in `goldenOracle.mjs:74` (feeds only the deterministic-credit matcher;
     `judgeAgreement` at `:445` compares exact leaf strings, so a normalize edit **cannot** rebase the trust gate).
   **Never touch** the golden xmind, calibration JSONs, rubric prompt text (Rules 1/2/3), or the budget formula.
   After the single re-run: if still `< 0.70`, **ship the honest number + file the residual** — criterion 2 makes an
   honestly-recorded below-target `combined` (split shown, judge trust stated, residual filed) a **PASS**.

2. **Dup-only or size-only miss** (recall ≥ 0.70): **no in-scope lever moves dup or size** (dedup is phase-4c's job,
   size is the post-compress budget diagnostic — both explicit Non-goals to retune). The adjustment round would be
   vacuous — **skip it**, ship the honest number, file the residual. Do **not** spend the re-run.

3. **All three pass**: record the clean run and note Q4's "one clean acceptance run" precondition is **met**; file the
   default flag-flip as a **named follow-up item** (R5 — 005 does not flip the default).

Record the chosen branch as the "G6 disposition" in the acceptance doc.

---

## Step 7 — Refine-leg 0-new-dups re-check (conditional, criterion 7 / RD-3)

Run this leg **only if** an authenticated Figma capture is available at run time:

```bash
cp <authenticated-capture>.md "$WT/output/qa-plan-orchestrator/BCIN-8337/context/figma_capture_late_BCIN-8337.md"
cd "$WT"
FQPO_RUN_DIR="$WT/output/qa-plan-orchestrator/BCIN-8337" \
FQPO_EXHAUSTIVE_DRAFT=1 STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false SPAWN_BRIDGE=orchestrator SUBAGENT_RUNTIME=claude \
  bash skills/qa-plan-orchestrator/scripts/run.sh --refine BCIN-8337
```

Then assert: `REFINE_DUPLICATE_CANDIDATES` adds **zero novel pairs** and the `figma-pending` marker clears
(`task.json.provisional == []`, PROVISIONAL banner stripped). Per **RD-3**, the `;`-sanitize follow-up is **CLOSED**
(`sanitizeSpineValue` at `spineResolverInputs.mjs:28` + the resolver-agent sanitize contract shipped in Item 001), so
the spine re-resolve should now complete cleanly with **no** `REFINE_SPINE_STALE` — strictly better than 2026-07-12.

**If Figma is unreachable** (the expected autonomous outcome): record the leg **blocked-again**, carrying the
2026-07-12 **operator-authenticated PASS** (0 new dups, marker cleared, banner resolved) as the standing evidence.
Never fabricate the leg — blocked is a valid recorded outcome.

---

## Step 8 — Docs (write + update; committable vs gitignored)

8.1 **Working record + score bundle stay under the gitignored `output/` tree** (run artifacts, not committed):
- `output/qa-plan-orchestrator/BCIN-8337/eval/ACCEPTANCE-RUN-2026-07-13.md` (working narrative)
- `output/qa-plan-orchestrator/BCIN-8337/eval/golden_oracle_BCIN-8337.json` (bundle) + the three judge result files.

8.2 **Committable acceptance record** — `docs/2026-07-13-parity-recall-fix/ACCEPTANCE-RUN-2026-07-13.md` (git-of-record).
Must carry: the criteria table (recall/dup/size verdicts vs Q1 gates), the split-recall numbers transcribed from the
bundle (`total_golden_leaves / deterministic_covered / judge_covered / residual_count / deterministic / judge /
combined`), the judge trust state (`calibration.agreement`, `untrusted`), the **§8.1 telemetry row** (the six
`priority_budget_diagnostic` fields, with its location: `task.json.priority_budget_diagnostic` +
`run.json.priority_budget_diagnostic` mirror), the refine-leg status (run/blocked-again + the 2026-07-12 carried PASS),
the **`;`-sanitize follow-up recorded CLOSED** (RD-3 — do NOT re-file), and the **G6 disposition** (which RD-1 branch).
Do **not** overwrite the 2026-07-12 doc (it stays as prior history).

8.3 **Update the tracked numbers-of-record:**
- `docs/2026-07-11-qa-plan-structural-coverage/items/001-implementation-summary.md` **§6** — replace the recall bullet's
  "8/96 = 8.3% UNTRUSTED / methodology gap" text with this run's post-fix result: the trusted `combined`, the split
  (deterministic vs judge), and the judge trust framing. Leave the dup/size PASS bullets as-is unless this run changed them.
- `TODOS.md` — the two structural-coverage follow-ups (currently lines ~5–7): **"Recall methodology gap"** →
  resolved/updated to this run's outcome (this run structurally closes the methodology gap via exhaustive→compress);
  **"`--refine`-with-late-Figma → zero new duplicates"** → resolved (leg ran) or updated to blocked-again with the
  carried PASS. Mark the parent live-acceptance TODO `[x]` if all Q1 gates recorded honestly.

8.4 Copy `005-plan.md` (this file) is already tracked under `docs/2026-07-13-parity-recall-fix/items/`.

---

## Step 9 — Hygiene, commit, no push (criterion 11)

9.1 **NUL-guard every authored/edited doc BEFORE staging** (previous plans shipped NUL bytes twice):

```bash
for f in \
  "$WT/docs/2026-07-13-parity-recall-fix/ACCEPTANCE-RUN-2026-07-13.md" \
  "$WT/docs/2026-07-11-qa-plan-structural-coverage/items/001-implementation-summary.md" \
  "$WT/TODOS.md" \
  "$WT/docs/2026-07-13-parity-recall-fix/items/005-plan.md" ; do
  n=$(tr -cd '\000' < "$f" | wc -c | tr -d ' ')
  echo "$n  $f"; [ "$n" = "0" ] || echo "  !! NUL bytes present — scrub before commit: tr -d '\\000' < \"$f\" > \"$f.clean\" && mv \"$f.clean\" \"$f\""
done
```

9.2 **Commit by explicit path only** (this item's docs) — never `git add -A`, never stage the working-tree operator
edits to `drafts/inbox.md` or the workflow HTML:

```bash
cd "$WT"
git add docs/2026-07-13-parity-recall-fix/ACCEPTANCE-RUN-2026-07-13.md \
        docs/2026-07-13-parity-recall-fix/items/005-plan.md \
        docs/2026-07-11-qa-plan-structural-coverage/items/001-implementation-summary.md \
        TODOS.md
git status --short   # confirm ONLY those four paths are staged; drafts/inbox.md + *.html must NOT appear
git commit -m "docs(qa-plan-orchestrator): item 005 acceptance re-run — BCIN-8337 recall-fix proof"
```

9.3 **Do NOT push.** The autodev orchestrator / operator handles merge later. Leave the worktree in place for the
parent to inspect; clean up (`git worktree remove`) only after the parent merges.

---

## Contingencies (halt codes → remediation)

| Signal / exit | Meaning | Remediation |
|---|---|---|
| `HALT_UX_PREFLIGHT` (exit 3) at 0.5 | Figma CDP unreachable (**expected**) | re-run with `--resume --allow-provisional-ux --dry-run`; marker stamped, PROVISIONAL banner carried |
| `HALT_ROUTING_UNCONFIRMED` (exit 5) at 2.5 | parity-map missing/incomplete for BCIN-8337 (**not expected**, RD-5) | verify `references/parity-map.json` `features["BCIN-8337"]`; if truly needed, re-run with `--feature-type "parity of Advanced Sort" --resume`; the answer persists so it asks at most once |
| parse-lint halt (exit 4) | a draft is off the `<P#>`/`Applies to:`/`Iterates:` grid | validation-failed repair: read `context/validator_feedback_<phase>_BCIN-8337.md`; the rejected round is auto-archived to `.rejected-<ts>`, so `--resume` **re-spawns** with the round feedback injected — do not hand-edit |
| `HALT_REASON: validation-failed` (BLOCKED) | any phase post-validation failed | same repair protocol: read `context/<phase>_round_feedback.md` + `halt_<phase>.md`; `--resume` re-spawns (guardrail counts one attempt per genuine re-spawn) |
| `HALT_PHASE4A_SHARD_COLLISION` / `HALT_PHASE4C_SURVIVOR_NOT_FOUND` / `PHASE_4C_INVALID_DISPOSITION (<agentId>)` | a 4a shard or 4c compress-group agent produced colliding/invalid output | inspect the named `compress_group_g<i>_r<n>.json` / shard output; the offending agent's cache is archived; re-dispatch that group via `--resume` |
| `OrchestratorMaxAttemptsError` | a phase exceeded `FQPO_PHASE_MAX_ATTEMPTS=5` | surface the remaining `return phase5a`/`return phase5b` (or shard) findings to the parent and halt — do not raise the cap silently |
| Same `SPAWN_MANIFEST` re-appears on `--resume` | you did not write `entry.openclaw.args.output_file` (resume handshake) | write the subagent response to the **exact** `output_file` (5a/5b: log→`output_file`, draft→`output_draft_path`), then `--resume` |
| **Empty agent output** (agent wrote a 0-byte file) | the poll treats size 0 as "not written"; the manifest re-appears | re-dispatch the agent and write **non-empty** content; if it wrote non-empty but invalid, post-validation rejects it → the `.rejected-<ts>` archive lets `--resume` re-spawn (poison-cache repair) |
| Poison / stale cached output | a rejected round would otherwise be re-validated identically | already handled: run.sh archives the failed round's cached output to a `.rejected-<ts>` sibling so `--resume` re-spawns rather than re-validating — no manual deletion needed |
| `GOLDEN_ORACLE_MISSING_EVIDENCE` at scoring | a judge `covered` verdict had empty `evidence` | re-dispatch that judge with the instruction to quote verbatim plan text for every `covered` leaf; re-run scoring Pass 2 |
| Scorer run from a subdirectory fails to resolve `goldens/` | wrong cwd | run `run-eval.mjs` from the worktree root; paths resolve via `import.meta.url` but the harness assumes repo-root cwd |

---

## Decisions likely to change

- **Seeding vs live re-fetch.** Step 1 seeds the 2026-07-12 evidence for byte-identical, offline-reproducible inputs.
  If the executor prefers live re-fetch (creds present), skip Step 1 — still input-equivalent (stable sources). The
  seeded-phase1-output trick assumes the phase-1 manifest `output_file` names remain `phase1_{jira,confluence,figma}_output.md`;
  if a manifest names different paths, fall back to live re-fetch.
- **`--dry-run` on phase 7.** Chosen to skip the Feishu notification (a proof re-run should not post a card, and absent
  Feishu creds would fail the phase). It still promotes `qa_plan_final.md`; scoring reads the phase-6 draft regardless.
  Drop `--dry-run` only if a real notification is wanted.
- **Judge model label.** `GOLDEN_ORACLE_JUDGE_MODEL=claude-opus-4-8` only stamps the bundle label; the executor must
  actually spawn the judge subagents on opus for the label to be truthful.
- **G6 lever choice (if a recall miss).** Which of the three levers to pull is a judgment call at the point of the
  miss, informed by the per-leaf residual verdicts; only one round is permitted regardless.
```
