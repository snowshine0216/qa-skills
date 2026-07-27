# Session prompts — run-trace observability (S5, S6, S10, PILOT)

Ready-to-paste session briefs for the remaining steps of
[`plans/2026-07-26-run-trace-observability.md`](../../../plans/2026-07-26-run-trace-observability.md)
(revision 3).

S0–S3 are merged at `0ac47290`. S4 is commit `1649b3aa` on `claude/run-trace-s4`
([PR #424](https://github.com/xuyin_mstr/qa-skills/pull/424)), which also carries
`docs/handoffs/2026-07-27-run-trace-s4.md` — **that path resolves once #424 lands**; until then read
it on the branch. The prompts below assume S4's `scripts/lib/trace/stepTrace.mjs` exists, so cut
each session's branch from `origin/main` after #424 merges, or from `claude/run-trace-s4` before.

Each file is **self-contained** — the shared preamble is repeated inside every one, so a single
copy-paste is a complete brief. That duplication is deliberate: these are copy-paste artifacts, not
source.

## Files

| Step | File | Model |
|---|---|---|
| S5 — LLM call records | [`s5-llm-call-records.md`](s5-llm-call-records.md) | **Opus** |
| S6 — reducer, metrics, completeness gate | [`s6-reducer-and-gate.md`](s6-reducer-and-gate.md) | **Opus** |
| S10 — close the workbook findings | [`s10-workbook-findings.md`](s10-workbook-findings.md) | **Opus** |
| PILOT — instrumented BCIN-8194 re-run | [`pilot-bcin-8194.md`](pilot-bcin-8194.md) | **Opus**, supervised |

Order matters: **S10 must land before the pilot**, or our own change invalidates the baseline.
S7/S8/S9 are staged behind the pilot by decision 11 and have no prompt here on purpose — they are
scoped after reading a real `run_report.json`.

## Why Opus for all four

CLAUDE.md's operating contract puts Sonnet-class models on well-specified implementation and
Opus-class on specs, plans and reviews. None of these four is well-specified implementation:

- **S5** is a judgment call about what is derivable versus structurally `unmeasurable`. Decision 7
  forbids the easy path (subagent receipts), so the work is largely *resisting* it correctly.
- **S6** is the highest-stakes step in the plan. A circular gate poisons every later reading, and
  "same input → byte-identical output" is a design property, not a test you bolt on.
- **S10** looks mechanical and is not: `#3` (`--refine` → phase7 hooks) is a second finalization
  path, and `#9` needs a generator. Findings `#2/#4/#6/#7` *are* well-specified and could be peeled
  off into a separate Sonnet session if you want to parallelise.
- **PILOT** is ~1.6 h and supervised — the pipeline halts at every `SPAWN_MANIFEST` waiting for a
  dispatch. It is a session you sit with, not a job you queue.

## Verified before writing (2026-07-27)

Every "what I verified for you" block in these prompts was checked against the tree at `0ac47290`
plus `1649b3aa` (S4), not copied from the plan. Three of the plan's claims had drifted:

1. **S10 `#7`** is at `skills/qa-plan-orchestrator/SKILL.md:687`, not `:686`.
2. **S10 `#9`** is not the "16 stages vs 14" error the plan describes — that is about the dashboard
   *mockup*. The real `qa-plan-orchestrator-workflow.html` carries only 12 distinct phase tokens and
   no stage-count string at all. It is missing phases, not miscounting them.
3. **S5's three registry claims are correct** — `qa-spine-resolver → sonnet`,
   `qa-xf-auditor → claude-sonnet-4-6`, `qa-reviewer → (no model field) → inherited`, confirmed by
   reading the `.agent.md` files.

## One decision to make before S5

`.claude/agents/` and `.github/agents/` are mirrored, currently agree, and nothing enforces that.
S5's registry has to pick one as authoritative and say which.
