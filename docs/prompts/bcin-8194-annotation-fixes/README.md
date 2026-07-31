# Session prompts — BCIN-8194 annotation fixes (what is left after Stage 6)

Ready-to-paste session briefs for the leftovers of
[`plans/2026-07-30-bcin-8194-annotation-fixes.md`](../../../plans/2026-07-30-bcin-8194-annotation-fixes.md).

**All six stages of that plan are implemented and merged.** Stage 6 is
[PR #544](https://github.com/xuyin_mstr/qa-skills/pull/544), merge commit `ebf43b2e`; Stage 5 is
[#537](https://github.com/xuyin_mstr/qa-skills/pull/537), Stage 4 is
[#530](https://github.com/xuyin_mstr/qa-skills/pull/530), Stage 3 is
[#523](https://github.com/xuyin_mstr/qa-skills/pull/523). **There is no Stage 7.** Everything below
is manual verification the plan classified as irreducibly human, plus one cost question.

Each file is **self-contained** — a single copy-paste is a complete brief. That duplication is
deliberate: these are copy-paste artifacts, not source.

## Files

| # | Task | File | Model | Cost |
|---|---|---|---|---|
| 1 | EYE checks 6.7 and 3.8 — the two that need no run | [`eye-checks.md`](eye-checks.md) | **Opus** | ~1h |
| 2 | **Fix the backtest look-ahead leak** — must land before the run | [`fix-backtest-leakage.md`](fix-backtest-leakage.md) | **Opus** design, Sonnet implementation | code change, no run |
| 3 | The e2e run, watched — phase-by-phase eyeball, checks 1.6 / 3.7 / 3.9, and a two-arm exhaustive-vs-legacy comparison | [`dashboard-eyeball.md`](dashboard-eyeball.md) | **Opus**, operator-driven | ~13h (two arms) + pauses. **Feature: BCIN-8194**, `--dry-run` |
| 4 | EYE check 5.6 — screen `sonnet` vs `opus` for the four drafting agents | [`model-tier-ab.md`](model-tier-ab.md) | **Opus**, supervised | ~3.5h, with a 10-min abort check first |

**Why the leak fix comes before the run.** The e2e run produces the artifact every later
calibration is scored against. BCIN-8194's tree contains two Defects created *after* its
implementation — `BCIN-9138` (2026-07-20) and `BCIN-9165` (2026-07-21) — and the 2026-07-28 run
already keys `PR-23950` and `PR-23969` to the first of them. Running again with the leak open bakes
post-release knowledge into the new baseline, and every backtest after it inherits the
contamination.

**Run them in that order.** Start with [`eye-checks.md`](eye-checks.md) — it needs no run, takes
about an hour, and closes the two checks that are blocking nothing else.

**There is exactly ONE end-to-end run left, and
[`dashboard-eyeball.md`](dashboard-eyeball.md) owns it.** Checks 1.6, 3.7 and 3.9 used to sit in
`eye-checks.md` as a separate Phase 2; they were folded in, because all three are answered *during*
the run rather than after it — 1.6 is judged at every phase rather than from one screenshot, 3.9
opens a `.patch` at the phase that first writes one, and 3.7's recall comparison is made at the
same phase-1 checkpoint that produces the change set. Keeping them apart would mean paying for the
run twice.

**The model A/B comes last, and the ordering is not arbitrary.** There is no point measuring which
model drafts a phase better until we can see what each phase actually consumed and produced. If
the eyeball turns up a declaration or rendering defect, the A/B would be scored on a page that
misreports its own arms.

## How the six remaining checks split

This is the sequencing that matters, and it is why the two files are separate:

| Check | What it asks | Needs a run? | Lives in |
|---|---|---|---|
| **6.7** | Is `halt_phase2_5_collapse.md` readable enough to settle the parity question without opening the spine? | No | `eye-checks.md` |
| **3.8** | Are the 21 traceability rows actually TRUE against live GitHub? (the operator's original P1.2 annotation) | No | `eye-checks.md` |
| **1.6** | Does the dashboard look right with real artifacts loaded? | Yes | `dashboard-eyeball.md` |
| **3.9** | Does a raw `.patch` render readably in the artifact viewer? | Yes — no run has emitted a patch yet | `dashboard-eyeball.md` |
| **3.7** | Recall re-run vs the golden change set | Yes — needs a phase-1 GitHub dispatch to compare against | `dashboard-eyeball.md` |
| **(new)** | Does every phase honestly show its inputs, raw prompt, artifacts and reasoning? | Yes — the same run | `dashboard-eyeball.md` |
| **5.6** | Is `opus` the right tier for the four drafting agents? | Yes, and its own three-arm design | `model-tier-ab.md` |

One run closes 1.6, 3.7, 3.9 and the eyeball together. 5.6 is a separate cost class and does not
belong in the same session.

## The seventh check, added after the fact

`dashboard-eyeball.md` is not from the original plan. It was added because the six stages fixed the
declaration machinery — Stage 1 split subagent outputs out of the inputs column, Stage 3 took
phase 1 from 4 declared outputs to 13, Stage 4 took `coverage_spine.json` from `touched_by: 1` to
9, Stage 5 gave every dispatch a name — **and nobody has yet watched all fourteen phases render.**
Every one of those numbers was measured by replaying a finished run through the current code, never
by a person opening the page while a run was in flight.

It asks four things of every phase, generalizing the operator's own framing (which used PR analysis
as the example): are the phase's INPUTS saved and shown, is the RAW PROMPT on disk and does it
open, are its declared ARTIFACTS saved and browsable, and does the page document HOW that evidence
was USED. The last is the one that is not mechanical, and it is why this is an operator eyeball
rather than an agent task — handoff Gotcha 6 records that screenshot capture returns blank frames
against this dashboard, which is exactly why Stage 1's own visual check was never performed.

It also carries the one check that goes beyond eyeballing: **retrieval quality**, at the two phases
that retrieve from the wiki corpus and have never been scored — phase 0 (`wiki_query_texts`,
`wiki_knowledge_matches[]` with per-slug score and matched terms) and phase 4.5
(`xf_feature_keyword_bag.json`, `reservoir_status`). Both record enough to judge whether the
articles retrieved are the ones a human would have picked. If they do not, that is the finding, and
the fix is to extend the retrieval tests to score relevance rather than assert the pipe is
connected. Phase 3 is gated on dispositioning exactly the slugs phase 0 returns, so a bad phase-0
retrieval sets phase 3's agenda.

## The finding that shaped `model-tier-ab.md`

The obvious cheap design — treat the completed 2026-07-28 run as the `opus` arm and only run
`sonnet` — **does not work.** That run's trace records for the four phases in question are
`(anonymous)` with `model: null`:

| Phase | Agent recorded | Model recorded |
|---|---|---|
| phase3 | `(anonymous)` | `null` |
| phase4a | `(anonymous)` | `null` |
| phase4b | `(anonymous)` | `null` |
| phase6 | `(anonymous)` | `null` |

`null` is the `inherited` case — unmeasurable by design, because letting an agent report its own
model would put a number on the dashboard that no file declares. We cannot know what produced those
drafts. This is exactly the gap Stage 5 closed, and it means the A/B needs fresh arms on both sides.

It also forces the second design point: **three arms, not two** (opus, opus-again, sonnet). These
agents are nondeterministic, so without an opus-vs-opus noise floor any measured difference is
unattributable. The prompt makes reporting that floor a condition of the verdict.

## What each input does, and what happens if you omit it

The run is started by `scripts/run.sh`, and most of what it needs is decided before it starts.
**The request itself is plain natural language** — the words you would say to a colleague, in a
file, passed as `--request-file`. Not a template, not key/value pairs, no flags inside it. The
orchestrator mines it on load for the seed Confluence URL, supporting issue keys and research
topics.

```
Generate a QA test plan for BCIN-8194 — allow creating snapshot subscriptions with the
option to enable or disable email notifications.

This is a parity port of the MicroStrategy Web History List subscription behaviour, and it
lands across five clients ... I care most about the cases where email is suppressed but the
subscription still has to deliver a snapshot.
```

| Input | How you supply it | If you DON'T supply it |
|---|---|---|
| **The request** | `--request-file <path>` | **Not an error, and that is the trap.** The run records that no prompt was captured and the dashboard says so rather than showing a blank — but nothing later can tell you what was actually asked for. **First capture wins**, so it cannot be added on a `--resume`. Always pass it. |
| **Design page** | `--confluence-url <url>`, or `--no-design` to declare there isn't one | **Phase 0 halts, exit 7** (`HALT_DESIGN_LINK_UNCONFIRMED`). Asked ONCE EVER and persisted to `references/design-map/<KEY>.json`. A plan built with no design doc silently loses every testable contract it would have cited, and its wiki retrieval degrades to the Jira key alone. `--no-design` is an operator decision no agent may make. |
| **Feature type** | `--feature-type "<decl>"` | **Phase 2.5 halts, exit 5** (`HALT_ROUTING_UNCONFIRMED`). There is no inference. Asked once and persisted to `references/parity-map/<KEY>.json`. Friendly forms are accepted: `"parity of <surface>"`, `enhancement`, `net-new`. |
| **Figma link** | `--figma-url <url>` | Two consequences, and the second is the one that bites. Phase 0.5 skips — logging `PHASE_0_5_SKIPPED: no --figma-url` and **recording no step at all**, so it renders as though it never ran. And `figma` never enters `requested_source_families` (`runtimeInputNormalization.mjs:60` adds it only when `seed_figma_url` is non-empty), so **phase 1 writes no figma artifact and an operator-supplied snapshot directory is never opened.** A local frames directory is not a substitute for the URL — the URL gates phase 0.5, the directory feeds phase 1. |
| **Figma frames** | an operator-captured directory the phase-1 figma agent reads | Phase 1's figma agent has to capture live through the preflight tiers instead. Supplying frames is the documented alternative — the 2026-07-28 run's `figma_metadata_BCIN-8194.md` records reading 12 operator-captured PNGs from disk and never opening a browser — but it works **in addition to** `--figma-url`, never instead of it. |
| **Collapse answers** | `--confirm-collapse <dim:class>=<accept\|reject>`, repeatable | **Phase 2.5 halts, exit 8** for each unconfirmed collapse, writing `halt_phase2_5_collapse.md`. A cross-surface claim always halts on first sight regardless of the resolver's stated confidence. Answers persist to `references/collapse-map/<KEY>.json` and are replayed forever — you are asked once per collapse. |
| **Exhaustive drafting** | `export FQPO_EXHAUSTIVE_DRAFT=1` | Legacy mode, and **phase 4c never runs.** The mode is stamped ONCE into `task.drafting_mode` at phase 3 and is sticky for the life of the run, so exporting it later has no effect — `run.sh` warns and forces legacy. |
| **XF audit** | on by default | Nothing to omit; `--no-xf-audit` opts OUT, which means no `xf_audit.json` and phase 5b's reconciliation skips with a log line. |
| **Notification** | `--dry-run` suppresses it | Phase 7 sends the Feishu notification for real. On a verification run, pass `--dry-run`. |
| **Evidence reuse** | `--reuse-evidence-from <run-id\|latest>` | Everything is fetched live, which is what you want for a verification run — reuse would measure the copier. Note reuse never covers GitHub, sibling-plan or wiki retrieval; those always re-run. |

**Ask-once gates are per feature, not per run.** BCIN-8194 has already answered its design-map and
parity-map questions (recorded 2026-07-28), so a fresh run of it will not halt at exit 7 or exit 5.
A NEW collapse proposal can still halt at exit 8.

## Before trusting any test result

Read the "Gotchas & landmines" section of
[`docs/handoffs/2026-07-30-bcin-8194-annotation-fixes.md`](../../handoffs/2026-07-30-bcin-8194-annotation-fixes.md).
**Gotcha 28** is the one that costs the most time: the full orchestrator suite reports ~30 phantom
timeout failures when other worktrees are running suites concurrently. Check
`ps aux | grep -c "[v]itest"` before believing a subprocess failure, and reproduce a `run.sh`
failure by hand rather than through vitest.

The scoped gate both prompts use runs in ~70s:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/spine/ skills/qa-plan-orchestrator/scripts/test/skillGovernance/ && npm run ratchet:qpo && npm run ratchet:trace
```

## Background notes

- [`backtest-defect-exclusion.md`](backtest-defect-exclusion.md) — the original feasibility survey
  for the leak fix, kept for its map of insertion points. **Two of its claims were wrong and are
  corrected at the top of the file**, both in the same direction: the leak is live and already in
  the golden fixture, and a `relation`-based filter is the wrong axis — BCIN-8194's two defects
  attach through the PARENT field, so they are `child` rows and `relation = linked_internal_defect`
  matches neither. The scheduled work is [`fix-backtest-leakage.md`](fix-backtest-leakage.md).

## Also loose, not yet prompted

`scripts/test/skillGovernance/forbidden-tokens.txt` bans `\bios\b` anywhere under
`scripts/lib/`, which forced `collapseProposals.mjs` to assemble that platform literal from string
parts even though the same word is the product's own canonical Surface-coordinate token in
`references/surface-coordinates.md` — a file the guard explicitly exempts. Same string, same regex,
guard not weakened (handoff Gotcha 25). Worth revisiting the token list on its own; it is not
bundled into either prompt above.
