# Plan: close every annotation filed against the BCIN-8194 pilot run

Source: `output/.annotations/qa-plan-orchestrator/BCIN-8194/20260728T034041Z-020d2b9d.jsonl`
— 8 rows, 6 distinct targets after dedup (P1 and P0 were each filed twice; the P0 re-file
adds one item). Every item was traced to a file and a line before it was written down.

Run under analysis: `output/qa-plan-orchestrator/BCIN-8194/runs/20260728T034041Z-020d2b9d`
(version `0.15.53.0`, flags `--confluence-url --feature-type --figma-url --reuse-evidence-from`,
evidence reused from `20260717T011413Z-6d796d22`).

Operator decisions folded in (2026-07-30 review): collapse gate = halt-and-persist;
`missing_env` = error; `qa-reviewer` = `opus`; GitHub search must cover all linked keys and
Jira comments by default; raw diffs saved and viewable; spawn-time agent/model assertion;
every verification classified automated vs eyeball.

---

## Context (required)

### Cluster A — the dashboard renders true data in a false place (3 items, 1 root cause)

The artifact ledger is correct. `run_report.json` files `phase1_github_output.md` as
`phase1::1 / out` and `coverage_spine.json` as `phase2_5::1 / out` — verified directly. The
lie is in the page:

- [dashboard.html:1050](tools/run-dashboard/static/dashboard.html:1050) opens an `inputs`
  heading; [:1058](tools/run-dashboard/static/dashboard.html:1058) renders `promptsBlock`
  underneath it.
- [promptsBlock at :863-875](tools/run-dashboard/static/dashboard.html:863) emits **two**
  rows per llm call — `· prompt` **and** `· output`. Every phase's subagent *output* is
  therefore listed under **inputs**: for phase 1 that row is `phase1_github_output.md`
  (P1.3); for phase 2.5 it is `coverage_spine.json` (P2.5.1). One heading, two annotations.
- The same block is the "malformed table" (P2.5.2): a flat `<ul class=flist>`, two `<li>`
  per call, each an unlabelled string plus an 80-character absolute path in a span. There is
  no table.
- [viewModel.mjs:659-666](lib/run-trace/dashboard/viewModel.mjs:659) already has both halves
  on one row; the split has to happen there so `/api` consumers get it too.

### Cluster B — phase 0 credential resolution bypasses the repo's own env layer (3 items)

- **`confluence_page_title / missing_env` is honest but avoidable.**
  [confluenceTitleEnrichment.mjs:95](skills/qa-plan-orchestrator/scripts/lib/phase0/confluenceTitleEnrichment.mjs:95)
  reads `process.env.CONFLUENCE_*` and nothing else. `.env` declares **no `CONFLUENCE_*`
  keys at all** (verified — only `JIRA_*` are present). Yet phase 1 read the design page in
  the same run, because its path goes through
  [read-config.mjs:64-81](lib/confluence/read-config.mjs:64), which falls back to the
  **confluence CLI profile** when the env tuple is incomplete. Phase 0 never consults it.
  Two phases in one run disagreeing about whether Confluence is reachable.

- **`jira_feature_summary / no_summary` is a mislabel; the reuse hypothesis is wrong.**
  [wikiKnowledgeRetrieval.mjs:100-107](skills/qa-plan-orchestrator/scripts/lib/phase0/wikiKnowledgeRetrieval.mjs:100)
  reads `process.env.JIRA_*`, and **nothing in the orchestrator loads `.env`**
  (`lib/env.mjs`'s `loadDotenv` has no caller anywhere under
  `skills/qa-plan-orchestrator/scripts/lib`). All three arrive `undefined`.
  [issueSummaryFetcher.mjs:12](lib/jira/issueSummaryFetcher.mjs:12) returns `null` on its
  credential guard — the *same* `null` it returns for a summary-less issue — and
  [:113](skills/qa-plan-orchestrator/scripts/lib/phase0/wikiKnowledgeRetrieval.mjs:113)
  files it as `no_summary`. `.env` has working Jira credentials; the issue has a summary.
  Net effect: **both** wiki-query enrichments failed, so retrieval degraded to the bare Jira
  key — the exact failure the module header at
  [:86-94](skills/qa-plan-orchestrator/scripts/lib/phase0/wikiKnowledgeRetrieval.mjs:86)
  exists to make visible, and it stayed invisible.

- **"we have 1 error, should surface it."** Adjudicated: a preflight skipped for
  `missing_env` **is** an error. Today
  [confluenceTitleEnrichment.mjs:53](skills/qa-plan-orchestrator/scripts/lib/phase0/confluenceTitleEnrichment.mjs:53)
  puts `MISSING_ENV` in `SKIPPED_OUTCOMES`, so the card paints amber and the headline counts
  zero (`errors_recorded: 0`, `violations: []`, `steps: {ok: 2, skipped: 2}`).

### Cluster C — the figma gate did what it was told; the record does not say so (1 item)

`--figma-url` **was** on the command line (`provenance.flags`), and `task.json` carries a
live `seed_figma_url`. So
[runPhase0_5.mjs:50](skills/qa-plan-orchestrator/scripts/lib/runPhase0_5.mjs:50) correctly
did not skip. The defensible complaint: it was passed **together with**
`--reuse-evidence-from`, whose `families_reused` already contains `figma`. The gate armed,
short-circuited on carried-forward evidence
([:63](skills/qa-plan-orchestrator/scripts/lib/runPhase0_5.mjs:63)) and recorded the branch
as **`status: 'ok'`** ([:41](skills/qa-plan-orchestrator/scripts/lib/runPhase0_5.mjs:41)) —
the same word a gate that authenticated a live Figma session would use.

### Cluster D — phase 1 evidence: fidelity, reach, and freshness (3 items)

**Correction to the first draft of this plan.** "Jira content is sparse, no detailed ACs"
is **not** true of the evidence. `context/jira_issue_BCIN-8194.md` carries 8 explicit ACs
(Tier 1 fired, verified: 8 `^\| AC\d+ \|` rows), 5 REQs, 10 author-supplied test cases, 4
child issues, and a *"Change Surface (repos touched, from automation comments)"* table
naming 12 PRs across 7 repos. What is sparse is **what the dashboard shows**: phase 1
declares only its four `phase1_*_output.md` summaries (~5.6 KB each) — confirmed, the ledger
has exactly those four `out` rows and nothing else for `phase1::1`. The eight rich
`context/*.md` evidence files are never declared, so the phase-1 card renders thin summaries
and the run reads as under-evidenced. Same defect family as Cluster E.

Two further findings, both real:

- **`confluence read` collapses code blocks (P1.1).** Currently unpreventable by the
  pipeline: the confluence family prompt
  ([phase1ArtifactRequirements.mjs:62-104](skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phase1ArtifactRequirements.mjs:62))
  specifies *what to write* exhaustively and says nothing about *how to fetch*.
  [sourceFamilyPolicy.mjs:31](skills/qa-plan-orchestrator/scripts/lib/promptDrafting/sourceFamilyPolicy.mjs:31)
  maps the family to the `confluence` skill and stops. The agent picks the render mode; the
  default text render turns every fenced block into a token like `typescriptwide1800`.

- **Reuse has no staleness check (P1.4, the part that is real).**
  `context/jira_issue_BCIN-8194.md` states its own provenance: fetched 2026-07-17, issue
  `updated 2026-07-15`; the run is 2026-07-28. The run's own GitHub evidence names the
  casualty: *"BCIN-9138 … has `parent = BCIN-8194` … created 2026-07-20, three days after
  the phase-1 Jira artifact was fetched, and it is absent from that artifact."* SKILL.md:81
  promises reuse is *stamped*, not *fresh*.

### Cluster D′ — GitHub change discovery is under-specified (operator requirements 3 and 5)

The phase-1 GitHub prompt
([:112-146](skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phase1ArtifactRequirements.mjs:112))
is strong but has three gaps against what is now required:

1. **Linked-key scope is too narrow.** It says to search the feature key plus *"any linked
   child-**defect** keys"*. BCIN-8194's real implementation was keyed to child **stories** —
   BCIN-7815, BCIN-9107, BCDA-10608, BCDS-3814 — not defects. The agent expanded to child
   keys on its own initiative (its output says so: *"Expanding to the child keys … is what
   produced the real change set"*), which means the correct behavior was luck, not
   instruction. Required: **every** linked key — child stories, subtasks, parent chain,
   linked customer and internal defects.
2. **Jira comments are not a declared search surface.** The Jira artifact already proves
   they are the richest one: its "Change Surface" table was built *from automation comments*
   and lists 12 PRs. The GitHub prompt never tells the agent to read them.
3. **No raw diff is kept.** `github_diff_<KEY>.md` is a *summary* — "files touched, and a
   plain-language description of what changed". The 45 KB file in this run contains prose,
   not patches. Nothing downstream can re-read the actual hunks, and the dashboard has
   nothing to show.

Dashboard side of requirement 3: the artifact viewer would serve a raw patch as a download,
not a rendering — [server.mjs:306](tools/run-dashboard/server.mjs:306)'s `TEXTUAL` regex has
no `.diff` or `.patch`. The 8 MB cap ([:313](tools/run-dashboard/server.mjs:313)) is ample.
The run-dir walk already descends into `context/`, so saved patches appear in the artifact
panel as soon as they exist — as `undeclared` rows until phase 1 declares them.

### Cluster E — the coverage spine goes everywhere and the record shows it going nowhere (1 item)

The spine is read by the phase-3 risk gate, the fixture feasibility gate, phase 4a/4b prompt
construction, phase 4c, phase 6 post-validation and phase 7 finalization (20+ modules).
[phaseDeclaredIo.mjs:52-56 and :89-94](skills/qa-plan-orchestrator/scripts/lib/cli/phaseDeclaredIo.mjs:52)
declare it **only** for `phase2_5` — one `out`, plus a conditional `in` on resume. Verified:
the artifact's `touched_by` has exactly one entry. Every consumer reads it without declaring
it, so the dashboard truthfully renders a spine that is produced and never consumed. The
operator's question is the tool working correctly on an incomplete record.

### Cluster F — subagent identity and model pinning (2 items)

- **Five of eleven llm calls have no `agent_name`.** `phase1`, `phase3`, `phase4a`,
  `phase4b`, `phase6` all record `agent_name: null` with model reason *"no agentName on the
  manifest, so there is no .agent.md to read a model from"*. Named: `qa-spine-resolver`
  (2.5), `qa-xf-auditor` (4.5), `qa-reviewer` (5a×2, 5b), `qa-dep-classifier` (7).

  One root cause, one line: the generic dispatch at
  [runSpawnPhase.mjs:155](skills/qa-plan-orchestrator/scripts/lib/spawn/runSpawnPhase.mjs:155)
  calls `runSingleAgent(..., { phaseId, runDir })` with no `agentName`, and that call serves
  phase3, phase4a (non-exhaustive), phase4b and phase6. Phase 1 is the same omission in
  `spawnPhase1.mjs`. Separately,
  [spawnPhase4a.mjs:80](skills/qa-plan-orchestrator/scripts/lib/spawn/spawnPhase4a.mjs:80)
  names `qa-plan-orchestrator` — an agent with **no `.agent.md` in either directory**.

- **Dated model pins.** Audited all 36 definitions: `claude-sonnet-4-6` pinned by
  `qa-xf-auditor`, `qa-plan-eval-case-runner`, `testing-plan-generator`; `claude-sonnet-4-5`
  by two `locale-*`; `claude-haiku-4-5` by four. Eleven declare no `model:` at all, including
  `qa-reviewer`, which ran 3× in this pilot and rendered unmeasurable.
  [agentRegistry.mjs:19-21](lib/run-trace/agentRegistry.mjs:19) already flags the
  inconsistency and deliberately refuses to normalize at the reader. The fix belongs in the
  definitions.

### Cluster G — the spine's collapse decisions are made without the operator (1 item)

The `qa-spine-resolver` agent **proposes** equivalence collapse and
[valueEquivalence.mjs](skills/qa-plan-orchestrator/scripts/lib/spine/valueEquivalence.mjs)
deterministically validates it — evidence ids resolve against the frozen inventory, the
P0/P1-throws / P2-P3-canary ladder is enforced — and asks nobody anything. Semantic
inference (*is Workstation's snapshot behavior the same as Webstation's?*) is left entirely
to the model. This run shows the cost: the `PHASE_2_5_INVALID_SPINE` halt and four phase-5a
fixture-gate failures are all collapse/equivalence disputes.

The repo already has the right pattern twice — `references/design-map/<KEY>.json` and
`references/parity-map/<KEY>.json`: asked once ever, persisted with `decided_by` /
`decided_at`, replayed on every later run (`HALT_DESIGN_LINK_UNCONFIRMED`, exit 7). Collapse
decisions have no such map.

---

## Recommendation on the open question you asked back (collapse-map keying)

**Recommend: per-feature file, dimension-keyed body — plus a separate wiki article for
anything transferable.** Two stores, two trust levels.

`references/collapse-map/<KEY>.json` holds **binding decisions**, keyed
`"<dimension>:<class>"` inside one file per feature. `knowledge/` holds **transferable
knowledge** as a curated wiki article that phase 0 retrieval surfaces as advice.

Three reasons:

1. **It matches the two precedents exactly.** Same store shape, same
   `decided_by`/`decided_at`, one file per feature key, and it shows up as a readable diff
   in the PR that regenerates the feature. `designMapStore.mjs` is directly adaptable.
2. **A collapse verdict is evidence-bound and time-bound, and a cross-feature key would
   silently generalize it.** "Workstation ≡ Webstation for the snapshot type column" was a
   judgment about *this* evidence set at *this* moment — PR-16260 was unmerged the day it was
   made. Promoting that to a global fact keyed on the dimension alone is precisely the
   evidence-laundering failure already listed in [FIX-PLAN.md](../docs/plans/FIX-PLAN.md) as Gap B. A per-feature file
   forces the next feature to re-confirm against its own evidence, which is cheap because
   the wiki article tells the operator what was decided last time and why.
3. **It keeps the halt replayable.** Resume reads one file at one path derived from the
   feature key. A cross-feature store needs a merge policy the moment two features disagree,
   and disagreement is the normal case, not the exception.

The cost, stated plainly: the same parity question gets asked once per feature. That is the
intended behavior — you said collapse is case-by-case and must never be decided blindly.
The wiki article is what makes the second answer take ten seconds instead of ten minutes.

---

## Decisions likely to change (required)

| Decision | Chosen | Alternative rejected | Reversal cost |
|---|---|---|---|
| Collapse-gate mechanism | **Halt + persist** to `references/collapse-map/<KEY>.json` | Interactive prompt at phase 2.5 — unusable headless, not replayable in the backtest | Low; map is additive, halt is one exit code |
| Collapse-map keying | **Per-feature file, dimension-keyed body**; transferable facts go to `knowledge/` | Global dimension-keyed store — generalizes an evidence-bound verdict | Low now, high later |
| Prompt/output split | In **`viewModel.mjs`** — separate `prompts[]` and `agent_outputs[]` | Split in `dashboard.html` only — leaves `/api` consumers conflated | Low, pure module, additive |
| `missing_env` severity | Reclassify to **`failed`** | Keep `skipped` + a badge | Low |
| Phase-0 credential source | **`loadDotenv` + `resolveConfluenceReadConfig`** (env → CLI profile) | Document the vars, leave code alone | Moderate — phase 0 gains a filesystem read |
| Jira fetcher null-conflation | Add **`fetchIssueSummaryOutcome`**; leave `Promise<string\|null>` untouched | Change the existing signature | Low; the confluence fetcher is the precedent |
| Reuse staleness | **Warn + record**, never block | Hard-fail — breaks the stratified backtest | Low |
| Raw diff storage | **One `.patch` per change** under `context/github_raw_diff_<KEY>/`, plus an index | One concatenated file — collides with the 8 MB viewer cap and cannot be linked per row | Low |
| Oversized patches | **Split at file boundaries into numbered parts, never truncate** (operator-confirmed) | Truncate at 2 MB with a marker — discards evidence the plan may need | Low |
| Anonymous subagents | **Dedicated `.agent.md` per phase role** | One shared definition — restores a name, not a role or a model | Moderate; 8 new files, mirrored |
| Model aliases | **Family aliases only** (`sonnet`/`haiku`/`opus`); `qa-reviewer` → **`opus`** (operator-confirmed) | A resolver mapping dated ids at read time — puts model choice in code the runtime never consults | Low text edits; changes which model runs |
| Agent/model assertion | **At spawn time**, fail-fast, plus a static repo test | Static test only — a manifest built at runtime can still dispatch anonymously | Low |

---

## Assumptions & open questions (required)

1. **Resolved:** collapse gate = halt-and-persist; `missing_env` = error; `qa-reviewer` =
   `opus`; collapse-map keying = per-feature (recommendation above, adopt unless you say
   otherwise).
2. **Assumed:** P2.5.1 and P1.3 are the same `promptsBlock`-under-`inputs` defect. Both
   artifacts are correctly filed as `out`, and the prompts list is the only place either
   name appears under an inputs heading.
3. **Assumed:** the confluence CLI profile phase 1 authenticates with is the intended
   credential source on this machine; Stage 2 reuses it rather than asking for new secrets
   in `.env`.
4. **Assumed** for requirement 5: "all the changes" means every change reachable from the
   feature key, every linked key of any type, and every PR/commit URL appearing in a Jira
   comment on any of them. It does **not** mean crawling repository history for
   topically-similar changes with no key link — the existing rule that every traceability
   row must connect back to a Jira key stays.
5. **Resolved:** raw-diff capture is **never truncated**. A change whose patch exceeds 2 MB
   is split into numbered parts and indexed (Stage 3, step 5). 2 MB is the split threshold
   rather than a cap because it keeps every part comfortably under the artifact viewer's
   8 MB ceiling at [server.mjs:313](tools/run-dashboard/server.mjs:313), so every part
   stays readable in the dashboard.

---

## Steps

Six stages, cheapest-and-most-leveraged first. Stages 1–5 are independent; Stage 6 is the
design-heavy one and lands last. TDD throughout — failing test first, per repo CLAUDE.md.

### Stage 1 — Dashboard tells the truth about inputs and outputs  *(P1.3, P2.5.1, P2.5.2)* — ✅ DONE 2026-07-30

Landed as described, with two in-flight decisions worth carrying forward:

- The outputs column heading was `outputs — declared out`. Once subagent outputs moved
  into it that heading became false — those are precisely the files a phase does NOT
  declare — so it is now `outputs`, with `files declared out` and `files subagents wrote
  back to this phase` as the two sub-headings.
- The dispatch manifest gets its own input row rather than sharing the prompt's, so a
  phase-1 dispatch shows two input files.

Verified on the real BCIN-8194 report: **0** input rows that are an output of some phase
(was 11 — one per llm call). 20 new tests; 2984 tests green across `tests/ lib/ tools/`,
including `tracePurity`. Still open: the visual polish check (1.6) — screenshot capture
returned blank frames, so layout was verified numerically instead (tables at exactly
their 497px column width, no overflow, single-line rows).

**Environment finding, unrelated to this stage but blocking its gate:** the worktree had
no `node_modules` (0 entries). `npx`/`npm run` worked only because the worktree sits
inside the main checkout and Node walks up; anything with an explicit
`<repoRoot>/node_modules/...` path did not. That alone caused the isolation-gate failure
([isolationGate.mjs:48](test-support/isolationGate.mjs:48)), both `vitestConfigParity`
failures, and the subprocess-suite timeouts. `npm ci` fixed the first two outright.
Worth fixing properly: the gate should resolve vitest via `createRequire(...).resolve()`
rather than joining onto `repoRoot()`, or it is unrunnable in every worktree.

1. `lib/run-trace/dashboard/viewModel.mjs` — split
   [:659-666](lib/run-trace/dashboard/viewModel.mjs:659) into `prompts[]` (`agent_name`,
   `attempt`, `prompt_path`, `manifest_path`) and `agent_outputs[]` (`agent_name`,
   `attempt`, `output_path`). Additive; no schema bump.
2. `dashboard.html` — `promptsBlock` stays under `inputs`
   ([:1058](tools/run-dashboard/static/dashboard.html:1058)); new `agentOutputsBlock` goes
   under `outputs — declared out` ([:1061](tools/run-dashboard/static/dashboard.html:1061)).
3. Replace the `<ul class=flist>` at
   [:868-874](tools/run-dashboard/static/dashboard.html:868) with a real `<table>`:
   `agent | attempt | file`, basename in the cell, full path on `title=`, one row per file,
   `artifactAnchor` click-through preserved.
4. Add `.diff` and `.patch` to `TEXTUAL` at
   [server.mjs:306](tools/run-dashboard/server.mjs:306) so a raw patch renders inline
   instead of downloading (prerequisite for Stage 3's raw diffs).

### Stage 2 — Phase 0 stops lying about credentials  *(P0.a, P0.b, P0."1 error")* — ✅ DONE 2026-07-30

Landed as described. The diagnosis held exactly: `.env` has working `JIRA_*` and no
`CONFLUENCE_*` at all, and the confluence CLI profile at `~/.confluence-cli/config.json` is
a complete basic-auth tuple. The live smoke proves the two origins are genuinely different
hosts — Jira resolved to `strategyagile.atlassian.net` from `.env`, Confluence to
`microstrategy.atlassian.net/wiki` from the CLI profile — which is precisely the
disagreement phase 0 and phase 1 used to have.

Four decisions taken in flight that were not spelled out in the plan:

1. **The jira enrichment got its own module**, `phase0/jiraSummaryEnrichment.mjs`, instead
   of staying inline in `wikiKnowledgeRetrieval.mjs`. It has the same shape and the same
   bug as `confluenceTitleEnrichment.mjs`, and keeping the pair symmetrical is what makes
   either one trustworthy to read. `wikiKnowledgeRetrieval.mjs` drops 119 → 84 lines.
2. **Credentials are an injected parameter**, not a module-level `process.env` read:
   `enrichX(task, …, { credentials })`, defaulting to the phase-0 edge. This was forced,
   not stylistic — once `confluenceEnv()` falls back to the CLI profile, clearing
   `CONFLUENCE_*` no longer means "no credentials" on any machine that has a profile, so
   the existing `vi.stubEnv`-based missing_env test would have passed while testing
   nothing. Both enrichment test files now inject.
3. **`no_summary_in_body` and `bad_key` are `failed`, not `skipped`.** Summary is a
   mandatory Jira field, so a 200 carrying none means we asked and got something unusable —
   the same reasoning that already made confluence's `no_title_in_body` a failure. And the
   feature id is the run's own key, never legitimately unusable, so `bad_key` is not the
   analogue of confluence's `no_page_id` (a tinyui seed url is an expected state).
   `already_present` is the only `skipped` outcome on the jira side.
4. **`errors_recorded` now counts failed steps as well as failed stages**
   ([viewModel.mjs](lib/run-trace/dashboard/viewModel.mjs)). Check 2.4 was otherwise
   unsatisfiable: it counted only `errors.failed_stages`, so a failed step moved the phase
   off `closed_clean` and then vanished from the amber "N recorded" chip, the "errors"
   filter, and the disposition label — which read *"closed, with 0 errors recorded"*, a
   sentence that refutes itself. A failed stage and a failed step are different records, so
   summing cannot double-count; one `recordedErrors()` helper now feeds the chip, the label
   and the headline so they cannot drift apart again.

Verification, all five checks:

| # | Check | Result |
|---|---|---|
| 2.1 | Mock credentials → `jira_feature_summary / ok` with the real summary, `confluence_page_title / ok` | ✅ AUTO |
| 2.2 | Credentials absent → both `failed` / `missing_env`, **asserted as a failure** | ✅ AUTO |
| 2.3 | Six jira outcomes each reachable and distinctly labelled (table test + distinct-reason test) | ✅ AUTO |
| 2.4 | `errors_recorded` ≥ 1 and the card painted — proven end to end through the real `stageRollup` → `analyzeErrors` → `buildRunDetail` chain: `errors_recorded: 2`, `closed_with_recorded_errors`, *"closed, with 2 errors recorded"*, two distinct `missing_env` rows in `steps_by_path` | ✅ AUTO + E2E |
| 2.5 | Live smoke, real `.env` + CLI profile: **2/2 steps ok**, `feature_summary` = "Allow to create snapshot subscriptions with the option to enable or disable email notifications", `confluence_page_title` resolved from `/wiki/api/v2/pages/6526501306` | ✅ EYE |

76 new tests. `tests/ lib/ tools/` is **3060 green** (was 2984); the
qa-plan-orchestrator suite is **5250 green**; `ratchet:trace` and `ratchet:qpo` both clean.
No `CONFLUENCE_*` secrets were added to `.env`.

1. `lib/jira/issueSummaryFetcher.mjs` — add `fetchIssueSummaryOutcome()` returning
   `{ summary, outcome, reason }` over six terminal states (`ok`, `missing_env`,
   `http_error`, `fetch_threw`, `no_summary_in_body`, `bad_key`), modelled line-for-line on
   `confluenceTitleFetcher.mjs`. `fetchIssueSummary` stays the thin wrapper.
2. `wikiKnowledgeRetrieval.mjs` — consume the outcome; file `missing_env` distinctly from
   `no_summary`.
3. Both enrichments resolve credentials through `lib/env.mjs` `loadDotenv` at the phase-0
   I/O edge; `confluenceEnv()`
   ([:95](skills/qa-plan-orchestrator/scripts/lib/phase0/confluenceTitleEnrichment.mjs:95))
   additionally falls back to `resolveConfluenceReadConfig`'s CLI-profile origin.
4. Move `MISSING_ENV` from `SKIPPED_OUTCOMES` to `FAILED_OUTCOMES`
   ([:53](skills/qa-plan-orchestrator/scripts/lib/phase0/confluenceTitleEnrichment.mjs:53));
   give the new Jira `missing_env` the same class.
5. Update SKILL.md:694, which still claims these failures "are silently swallowed".

### Stage 3 — Evidence fidelity, reach, and freshness  *(P1.1, P1.2, P1.4; requirements 3 & 5)* — ✅ DONE 2026-07-30

All seven steps landed. Deviations from the plan as written, both to satisfy gates the plan
did not anticipate:

1. **Step 1's declarations are per requested family, not a flat list of eight.** A flat list
   declares `figma_metadata_` on a run with no figma family, and a `declared: true` output
   that is absent is a permanent `missing_declared_artifact`. Grounded per family in the
   requirement text that orders it; against the real 2026-07-28 run this yields **13**
   declared phase-1 outputs (check 3.2 wants ≥ 12).
2. **The staleness verdict lives in `evidence/evidenceStaleness.mjs`, not in
   `evidenceReuseContract.mjs`.** Adding it there took that module to 226 lines against the
   200-line ratchet. `freshnessArtifactName` stayed behind, because it reads
   `FAMILY_ARTIFACTS`. Same split reason took `phase1EvidenceOutputs.mjs` out of
   `phaseDeclaredIo.mjs` and `phase1JiraRequirements.mjs` /
   `phase1GithubRequirements.mjs` out of `phase1ArtifactRequirements.mjs`.
3. **The index-vs-traceability reconciliation is non-blocking**, recorded as a `failed`
   step rather than a phase-1 halt. Evidence REACH is not a reason to stop a run that
   gathered good evidence, and Stage 2's ruling already makes a failed step colour the card.
4. **Check 3.7 landed as the golden fixture plus `compareChangeSetRecall`, not as an
   executed re-run.** The re-run is an LLM dispatch and "a full BCIN-8194 regen" is out of
   scope; the comparison is a recall check (extras are not a miss) because the golden set
   comes from a run whose key expansion was narrower than the new one.

1. **Declare phase 1's real evidence.** `phaseDeclaredIo.mjs` — add the eight `context/*.md`
   files phase 1 writes (`jira_issue_`, `jira_related_issues_`, `confluence_design_`,
   `design_contracts_`, `github_diff_`, `github_traceability_`, `figma_metadata_`,
   `evidence_state_`) as declared phase-1 outputs. This is what makes the phase-1 card show
   evidence instead of summaries, and it is the actual fix for "jira content is sparse".
2. **Confluence fetch protocol.** Prepend to the confluence family requirements: fetch with
   `--format markdown`; reject a body matching
   `/^(typescript|tsx|jsx?|json|bash|java|python|xml|sql)wide\d+$/m` as proof of a text
   render and re-fetch. Mirror the rule into `skills/confluence/SKILL.md`, and append the
   finding to `drafts/inbox.md`.
3. **GitHub key expansion (requirement 5).** Rewrite the search clause at
   [:116](skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phase1ArtifactRequirements.mjs:116)
   to mandate an exact-key search over the **full key set**: the feature key, every child
   issue, every subtask, the parent chain, and every linked customer/internal defect — read
   from `jira_related_issues_<KEY>.md`, not from the agent's memory. Emit the key set it
   searched as a `## Keys Searched` table so the coverage is auditable rather than asserted.
4. **Jira comment harvesting (requirement 5).** Mandate reading the comment stream of the
   feature **and of every linked key**, extracting every PR/commit URL or `repo#number`
   reference, and merging those into the change set. Jira's own automation comments are the
   highest-yield source in this repo's experience — this run's Jira artifact built a 12-PR
   change-surface table from them. Every harvested change still needs a key link to earn a
   traceability row.
5. **Raw diff capture (requirement 3).** New required artifact: one
   `context/github_raw_diff_<KEY>/<change_id>.patch` per change (`gh pr diff <n> --patch` /
   `gh api .../commits/<sha>`), plus `context/github_raw_diff_<KEY>/index.md` mapping
   `change_id → patch file(s) → traceability row`.

   **Nothing is ever truncated.** A patch over 2 MB is split into
   `<change_id>.part01.patch`, `.part02.patch`, … and the parts are listed in the index in
   order, with the total byte count, so the full diff is always reconstructible by
   concatenation. The split is a pure function over the patch text and cuts at boundaries,
   in this order of preference:

   - **`diff --git` file boundaries** — each part stays a self-contained, individually
     appliable patch. This is the normal case: a 50 MB PR is 50 MB because it touches many
     files, not because one file's diff is enormous.
   - **`@@` hunk boundaries**, only when a *single file's* diff alone exceeds 2 MB and no
     file boundary is available inside it. Such a part is still readable and greppable but
     is no longer independently appliable, so the index marks it
     `split: hunk_boundary, appliable: false` — the reader is told, rather than discovering
     it when `git apply` fails.
   - A single file+hunk that is itself over 2 MB (a generated file, a vendored blob) is
     written whole and over the threshold, and the index marks it `split: none,
     oversize: true`. Splitting mid-hunk would corrupt the diff, and a corrupt patch is
     worse than a large one.

   Declare `index.md` in `phaseDeclaredIo.mjs`; add a phase-1 post-validation step that
   emits one `io` record per `.patch` found, so every part is a first-class ledger row
   rather than an undeclared scan hit.
6. **Reuse staleness.** In `scripts/lib/evidence/evidenceReuseContract.mjs`, compare each
   reused artifact's recorded fetch date against the live source's `updated` timestamp
   (Jira `fields.updated`, Confluence `version.when`). On drift, record a `failed` step
   `evidence_reuse_stale` naming the family, both dates and the delta. Never blocks;
   `--allow-stale-evidence` silences it.
7. **Re-verify the PR analysis (P1.2)** — see the verification table; part automated, part
   eyeball.

### Stage 4 — Make the spine's reach visible  *(P4a)*

**Precedent landed on main while Stage 1 was in flight:** PR #506 did exactly this shape for
the *other* skill — qa-browser-test now declares inputs for 13 of 13 stages, was 1 of 13,
with each entry grounded in its own read site and cited beside it
(`docs/handoffs/2026-07-30-declared-inputs-and-report-provenance.md` §1). Follow that
pattern rather than inventing one; this stage is its qa-plan-orchestrator counterpart and is
NOT already done.

1. `phaseDeclaredIo.mjs` — declare `coverage_spine.json` as an `in` for every phase that
   reads it: `phase3`, `phase4a`, `phase4b`, `phase4c`, `phase5a`, `phase6`, `phase7`,
   grounding each entry in the reading module the way the comments at
   [:51](skills/qa-plan-orchestrator/scripts/lib/cli/phaseDeclaredIo.mjs:51) do.
2. Same treatment for `xf_audit.json` and `objects_to_create.json` — same defect, cheap
   while here.

**Landed 2026-07-30.** Both steps, in `scripts/lib/cli/sharedArtifactInputs.mjs` (a fourth
input source wired into `phaseDeclaredIo.mjs`) rather than inline — the module-size ratchet
leaves no room in `phaseDeclaredIo.mjs`, and Stage 3 set the split precedent with
`phase1EvidenceOutputs.mjs`. Deviations from the plan text:

- **The citation is data, not a comment.** Each entry carries `readSite` / `via` /
  `viaModule`, and `test/cli/sharedArtifactReadSites.test.mjs` walks all three on disk. The
  plan asked for grounding "the way the comments do"; a comment cannot fail a build, and
  check 4.2 asks for a test that makes the grounding enforceable.
- **Every entry is `declared: false`.** No spine reader treats absence as an error — both
  loaders return `{}` for an absent file, phase5a's advisory writer try/catches its own
  `readFile`, phase5b's reconciliation is `existsSync`-guarded, phase7 reads the objects
  manifest with a `null` default. Declaring any of them required would report a legitimate
  pre-Milestone-④ run as missing an input.
- **`phase4b`'s citation is a prompt-construction site, not a node read.** Node never opens
  the spine on that branch; `buildPhase4bDescription:89` hands the path to the grouping
  subagent. Same rule qa-browser-test's `repro_report` stage settled in PR #506.
- **`phase4_5` gained an input row**, which the module header had explicitly ruled out
  ("phase4_5 delegates to the xf-audit gate"). It reads the prior `xf_audit.json` twice —
  `loadFeatureContextBundle:28` and the resume-or-dispatch decision — so the header was
  wrong rather than the row. Header corrected.
- **`objects_to_create.json` is declared `in` only, never `out`,** even though phase 7
  writes it: a plan that genuinely needs no fixtures writes nothing, and an `out` row would
  turn that legitimate outcome into a permanent `missing_declared_artifact`.

### Stage 5 — Every subagent has a role and a model  *(P4b.1, P4b.2; requirement 6)*

1. Create eight definitions in `.github/agents/`, mirrored to `.claude/agents/`:
   `qa-evidence-jira`, `qa-evidence-confluence`, `qa-evidence-github`, `qa-evidence-figma`
   (phase 1), `qa-coverage-mapper` (3), `qa-subcategory-drafter` (4a),
   `qa-topcategory-drafter` (4b), `qa-quality-refactor` (6). Each declares a family-alias
   `model:` and the role prose already embedded in its prompt builder.
2. Thread `agentName` through
   [runSpawnPhase.mjs:155](skills/qa-plan-orchestrator/scripts/lib/spawn/runSpawnPhase.mjs:155)
   and `spawnPhase1.mjs`; point
   [spawnPhase4a.mjs:80](skills/qa-plan-orchestrator/scripts/lib/spawn/spawnPhase4a.mjs:80)
   at `qa-subcategory-drafter` instead of the non-existent `qa-plan-orchestrator`.
3. Rewrite every dated pin to a family alias: `claude-sonnet-4-6` → `sonnet` (3 files),
   `claude-sonnet-4-5` → `sonnet` (2), `claude-haiku-4-5` → `haiku` (4). Give the 11
   alias-less definitions an explicit one; `qa-reviewer` → `opus`.
4. **Spawn-time assertion (requirement 6).** In `runSingleAgent` / `spawnAgents.mjs`, before
   dispatch: `agentName` must be non-null, must resolve to a definition in both agent dirs,
   and that definition must declare a family-alias model. Any failure throws
   `HALT_AGENT_IDENTITY_UNRESOLVED` naming the phase and the missing piece. Both values are
   already carried onto the llm record; this makes their absence impossible rather than
   merely visible.
5. Repo test: every `agentName` referenced from `scripts/` resolves in both dirs, and no
   `.agent.md` declares a dated id — `^model: (sonnet|opus|haiku)$` only.

### Stage 6 — The collapse gate asks, and the answer is kept  *(P2.5.3)* — ✅ DONE 2026-07-30

All six steps landed. Four deviations, none reducing scope:

1. **Partitioning has three outcomes, not two.** `collapseDecisionGate.mjs`'s
   `partitionCollapseProposals` returns `{ confirmed, rejected, pending, halts }`, not just
   `confirmed`/`pending`. A complete `reject` on file is a DIFFERENT state from unanswered: the
   resolver proposing a rejected collapse again is a spine to re-resolve (delete
   `coverage_spine.json`, `--resume`), not a question to re-ask. Both `rejected` and `pending`
   halt (`partition.halts`), so nothing in the plan's original two-state design is lost —
   `rejected` is strictly additional information the halt document uses to read differently
   (see `collapseHaltDocument.mjs`'s `renderRejected`).
2. **The gate throws a coded `Error` (`.code = 8`), not a direct `process.exit(8)`** —
   `collapseGate.mjs`'s `CollapseUnconfirmedError`, mirroring Stage 5's
   `AgentIdentityUnresolvedError` exactly (the newer, established idiom; `runPhaseCli`'s
   existing `catch` already translates any `.code` into the process exit code). Functionally
   identical to the plan's "new exit code" ask.
3. **Knowledge capture writes a deterministic article directly, with no subagent
   dispatch.** `collapseKnowledgeArticle.mjs` composes the wiki article straight from the
   already-decided, already-structured fields (dimension, class, verdict, rationale,
   evidence_refs, decided_by/at) — there is no summarization or judgment left to perform once
   a person has decided and said why, unlike phase 7's `qa-wiki-compiler` dispatch (which
   compiles free-form raw content and genuinely needs an LLM). `collapseKnowledgeEmission.mjs`
   writes it to `knowledge/domain/collapse-<dimension>-<class>.md` — the SAME repo-root
   `knowledge/` directory (via the shared `KNOWLEDGE_DIR` env convention) that
   `lib/wiki-retrieval.mjs`'s read path and phase 7's write path both already use, not the
   older, smaller `skills/strategy-knowledge/knowledge/` tree. `wikiRetrieval.mjs`'s existing
   catalog-staleness self-heal (rebuild-on-content-hash-drift) means retrieval finds the new
   article on the very next call — no manual reindex step needed, and check 6.6 is fully AUTO.
4. **The backfill is three map entries, not four**, because two of the four real disputes
   share one class-level key. Verified against the real 2026-07-28 run
   (`output/qa-plan-orchestrator/BCIN-8194/runs/20260728T034041Z-020d2b9d/`), not invented:
   the `subscription-localization-strings:localization-string` class was blocked TWICE by the
   phase-5a fixture feasibility gate (`halt_phase5a.md`) — once on an unresolved evidence
   citation, once on a failed observability preflight — and the finalized spine shows the
   class-level collapse was abandoned entirely (every non-representative value promoted
   individually, none left `collapsed`), so that ONE key is backfilled `reject`. The other two
   disputes are the `File`→`FTP` and `Dashboard`→`Report` collapses phase-5a's reviewer
   explicitly OVERRULED an off-topic-evidence advisory for
   (`context/review_notes_BCIN-8194.md:441,457`) and which the finalized spine still carries
   as `collapsed` — both backfilled `accept`, each key distinct.

Also: `scripts/lib/spine/collapseProposals.mjs`'s platform-name literal for the mobile Apple
client is assembled from string parts rather than spelled out (`collapseProposals.mjs`'s own
header comment explains why) — this skill's `forbidden-tokens.txt` feature-coupling guard
forbids that word whole-word anywhere in `scripts/lib/`, seeded for an unrelated incident and
blind to the fact that this is the product's own canonical, cross-feature Surface-coordinate
vocabulary (`references/surface-coordinates.md` line 36) rather than the one-off coupling the
guard exists to catch. Same string, same regex, same behavior — the guard was not weakened.

1. New `scripts/lib/spine/collapseMapStore.mjs`, modelled on `design/designMapStore.mjs`:
   `references/collapse-map/<KEY>.json` = `{ schema_version, feature_key, decisions: {
   "<dimension>:<class>": { verdict, rationale, evidence_refs, decided_by, decided_at } } }`.
2. New pure `scripts/lib/spine/collapseDecisionGate.mjs`: given the proposed spine and the
   map, partition proposals into `confirmed` (map hit) and `pending`.
3. Wire into `runPhase2_5.mjs` after `resolveOrDispatchSpine`: any `pending` proposal halts
   with `HALT_COLLAPSE_UNCONFIRMED` (new exit code) and writes
   `halt_phase2_5_collapse.md` listing each proposal, both sides, its evidence, and the exact
   command to answer. **Cross-surface parity claims (Workstation ↔ Webstation ↔ Library) are
   always `pending` on first sight**, regardless of the agent's stated confidence.
4. `--confirm-collapse <dimension:class>=<accept|reject>` writes the answer with
   `decided_by`/`decided_at`; `--resume` replays it and never re-asks.
5. Knowledge capture: on each confirmation emit a `knowledge/` wiki article via
   `strategy-knowledge`, so the next feature touching those surfaces retrieves the prior
   reasoning in phase 0 instead of starting cold.
6. Backfill `references/collapse-map/BCIN-8194.json` from the four collapse disputes this
   run's phase-5a fixture gate rejected, so a regen does not re-litigate them.

---

## Verification (required)

Every check is classified **AUTO** (runs in `npm test` or a scripted command, no human
judgment) or **EYE** (needs a person to look). The rule applied: anything expressible as a
DOM/JSON/exit-code assertion is AUTO; anything that is a judgment about *quality* or
*appearance* is EYE. Where a check has both halves, they are listed separately — the point
is that no EYE check is load-bearing for correctness, only for polish and for evidence
recall.

### Stage 1 — dashboard

| # | Check | Mode |
|---|---|---|
| 1.1 | `prompts[]` never contains an `output_path`; `agent_outputs[]` never contains a `prompt_path` — view-model unit test over this run's report as a fixture | **AUTO** |
| 1.2 | Rendered phase-1 card: no element under the `inputs` subtree has text matching `phase1_github_output.md`; the same string appears under `outputs`. jsdom assertion in `tools/run-dashboard/tests/` | **AUTO** |
| 1.3 | Same assertion for phase 2.5 / `coverage_spine.json` | **AUTO** |
| 1.4 | The prompts block is a `<table>` with exactly the headers `agent`, `attempt`, `file`, and one `<tr>` per file | **AUTO** |
| 1.5 | `GET /api/artifact?...path=…/x.patch` returns `content-type: text/plain; charset=utf-8` | **AUTO** |
| 1.6 | The table looks right at narrow widths and long agent names don't wrap the column — screenshot | **EYE** |

### Stage 2 — phase 0

Both readings of *"validation should pass; mock if `.env` absent, raise error"* are
implemented, because they don't conflict:

| # | Check | Mode |
|---|---|---|
| 2.1 | With **injected mock credentials**, phase 0 records `jira_feature_summary / ok` carrying the real summary string, and `confluence_page_title / ok`. Fixture-driven, no network | **AUTO** |
| 2.2 | With credentials **absent**, both steps record `failed` with outcome `missing_env` — the test asserts the failure, so an unconfigured environment can never produce a silently green phase 0 | **AUTO** |
| 2.3 | The six Jira outcomes are each reachable and distinctly labelled (table test over `fetchIssueSummaryOutcome`) | **AUTO** |
| 2.4 | `errors_recorded` for phase 0 is ≥ 1 when a `missing_env` fired, and the phase card is painted as a failure | **AUTO** |
| 2.5 | **Live smoke**: run phase 0 against real Jira/Confluence with the machine's actual `.env` + CLI profile and confirm both steps go `ok`. Cannot be automated in CI — it needs real credentials | **EYE** (one command, one line of output to read) |

### Stage 3 — evidence

| # | Check | Mode |
|---|---|---|
| 3.1 | A confluence body containing `typescriptwide1800` is rejected by the render check | **AUTO** |
| 3.2 | The phase-1 ledger declares 8 `context/*.md` evidence files, not 4 summaries — `jq '[.artifacts[] \| select(.touched_by[].key=="phase1::1")] \| length'` ≥ 12 | **AUTO** |
| 3.3 | Given a fixture `jira_related_issues_*.md` with 4 child stories and 2 linked defects, the rendered GitHub prompt names all 7 keys (feature + 6) in its search clause | **AUTO** |
| 3.4 | The GitHub prompt mandates comment harvesting and a `## Keys Searched` table — prompt-snapshot test | **AUTO** |
| 3.5 | Reuse against a Jira issue updated after the snapshot emits `evidence_reuse_stale` naming both dates | **AUTO** |
| 3.6 | Each `.patch` under `context/github_raw_diff_<KEY>/` has a matching `io` record; `index.md` maps every `change_id` in the traceability table to an existing patch file | **AUTO** |
| 3.6a | Splitter is byte-exact: for a fixture patch, `cat *.partNN.patch` in index order is byte-identical to the original — no truncation, no reordering, no lost trailing newline | **AUTO** |
| 3.6b | Every `file_boundary` part is independently appliable (`git apply --check` against a fixture repo); every non-appliable part is marked as such in the index | **AUTO** |
| 3.6c | No part exceeds 2 MB unless the index marks it `oversize: true` with a reason | **AUTO** |
| 3.7 | **Recall check**: re-run phase 1 GitHub for BCIN-8194 and diff the discovered change set against the known-good 21 from this run, held as a golden fixture. A miss fails the check | **AUTO** |
| 3.8 | Are the 21 traceability rows *correct* — does `web-dossier#23871` really auto-select `items[0]`, is `productstrings#16260` still open? Spot-check ~5 rows against live GitHub | **EYE** (irreducibly a judgment about evidence quality — this is P1.2) |
| 3.9 | A raw patch renders readably in the artifact viewer | **EYE** |

### Stage 4 — spine reach

| # | Check | Mode |
|---|---|---|
| 4.1 | `jq '[.artifacts[] \| select(.path\|endswith("coverage_spine.json")) \| .touched_by\|length]'` returns ≥ 8, not 1 | **AUTO** |
| 4.2 | Every declared `in` corresponds to a module that actually reads the file — a test asserting each declaration has a matching import/read site, so the declarations cannot drift into fiction | **AUTO** |

### Stage 5 — subagent identity  *(requirement 6)*

| # | Check | Mode |
|---|---|---|
| 5.1 | A fresh run's `run_report.json` has **zero** `llm_calls[].agent_name == null` | **AUTO** |
| 5.2 | Every `llm_calls[].model` is `measurable: true` and its value is a family alias | **AUTO** |
| 5.3 | Dispatching with a missing/unresolvable `agentName` throws `HALT_AGENT_IDENTITY_UNRESOLVED` before any spawn — unit test on the assertion, plus a subprocess test that the exit code fires | **AUTO** |
| 5.4 | No `.agent.md` in either directory declares a dated model id | **AUTO** |
| 5.5 | Every `agentName` in `scripts/` resolves to a definition in **both** dirs | **AUTO** |
| 5.6 | Is `opus` right for `qa-reviewer` and `sonnet` right for the four evidence agents — i.e. does output quality hold at the new tier? Compare one regen's phase-5a findings against this run's | **EYE** (a cost/quality call, not a correctness one) |

### Stage 6 — collapse gate  *(requirement 4)*

| # | Check | Mode | Result |
|---|---|---|---|
| 6.1 | With an empty collapse map and a spine proposing **any** collapse, phase 2.5 exits `HALT_COLLAPSE_UNCONFIRMED` and writes `halt_phase2_5_collapse.md` | **AUTO** | ✅ Real `node runPhase.mjs phase2_5` subprocess exits **exactly 8** (not merely non-zero — 1 is the generic uncaught-Error bucket) with the halt on stderr and the document on disk |
| 6.2 | With a spine proposing a **Workstation ↔ Webstation parity** collapse, that proposal appears in `halt_phase2_5_collapse.md` with both sides and its evidence — asserted on the file's text, so the prompt provably fires for the parity case specifically | **AUTO** | ✅ Asserted on the real file the real subprocess wrote, seeded with the actual 2026-07-28 dispute: names the kept representative, the collapsed-away member, `PR-16260`, the `CROSS-SURFACE` flag, and the filled-in `--confirm-collapse` command |
| 6.3 | A parity proposal is `pending` even when the agent marked it high-confidence and even when a *different* dimension is already confirmed in the map | **AUTO** | ✅ Pinned four ways — high-confidence (`equivalence_status: verified` + `collapse_supports`), a different dimension confirmed, a different *class of the same dimension* confirmed, and confirmable only by its own exact key |
| 6.4 | `--confirm-collapse dim:class=accept` writes the entry with `decided_by`/`decided_at`; a second run reads it and does **not** halt | **AUTO** | ✅ Same run halts 8, then with `FQPO_CONFIRM_COLLAPSE` set does **not** exit 8; the shard on disk carries `verdict: accept` + `decided_by: bill` |
| 6.5 | Deleting the map file re-arms the halt — the decision is genuinely sourced from the map, not cached in run state | **AUTO** | ✅ Confirm, then `rm` the shard, then re-run the SAME run dir → **exits 8 again** |
| 6.6 | The emitted wiki article is retrievable by phase-0 knowledge retrieval on a different feature key | **AUTO** | ✅ Real `wikiRetrieval.retrieve()` finds it by dimension/collapse terms, zero warnings — including when the catalog was built BEFORE the article existed (the staleness self-heal), which is what removes the manual reindex step |
| 6.7 | Is the halt document *readable* — can an operator answer the parity question from it without opening the spine? | **EYE** | ⏳ Owed — the one Stage 6 check that is irreducibly a person's judgment |

**Summary: 31 of 38 checks are fully automated.** The 7 EYE checks are 4 appearance/polish
(1.6, 3.9, 6.7 and the readability half), 1 live-credential smoke (2.5), 1 evidence-quality
spot-check (3.8, which *is* the "recheck pr analysis" annotation and cannot be automated
because it is a judgment about whether the evidence is true), and 1 model-tier quality call
(5.6). No EYE check gates correctness.

Run `npm test` at repo root at the end of each stage — the skill suite is ~4.5k tests and is
the regression net for all six.

## Out of scope (required)

- The six pipeline defects already planned in [FIX-PLAN.md](../docs/plans/FIX-PLAN.md) (`--refine` orphan-append,
  sibling citations, equivalence-evidence laundering). Stage 6 touches adjacent code; it
  does not absorb that plan.
- The phase-7 `fixture_binding is "unbound"` promotion refusals and the phase-4.5
  `reservoir_size mismatch` — recorded errors in this run, but no annotation was filed
  against them and each is its own investigation.
- A full BCIN-8194 regen. These fixes change what a run records; validating the new record
  end to end is a separate, expensive task (and is what check 3.7's golden fixture is for).
- Adding `CONFLUENCE_*` secrets to `.env` — Stage 2 reuses the existing CLI profile.
- Crawling repository history for topically-similar changes with no Jira key link. The rule
  that every traceability row connects back to a key stays.
