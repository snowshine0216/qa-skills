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
| S9 — read-only dashboard (minimal) | [`s9-minimal-dashboard.md`](s9-minimal-dashboard.md) | **Opus** |
| Leftovers after S9 — gate false positive, bare SyntaxError, backtest | [`leftovers-after-s9.md`](leftovers-after-s9.md) | **Opus** for §1, Sonnet for §2–§3 |
| Leftovers after dashboard-enhancements — qa-browser-test's inputs, report provenance, annotation reach | [`leftovers-after-dashboard-enhancements.md`](leftovers-after-dashboard-enhancements.md) | **Opus** for §1–§2, Sonnet for §3–§4 |
| Leftovers after gate-blindness — the durable-record read, two raw parses, a schema-version rule | [`leftovers-after-gate-blindness.md`](leftovers-after-gate-blindness.md) | **Opus** for §1, Sonnet for §2–§3 |
| S11 + BACKTEST — where tests run, the trace ratchet, one eval case, the stratified 5 | [`s11-and-backtest.md`](s11-and-backtest.md) | **Opus** for S11 §1, Sonnet for §2–§3; BACKTEST supervised |
| After S11 §1 — the trigger that cannot fire, the ratchet, the eval case, the backtest | [`after-s11-part1.md`](after-s11-part1.md) | **Opus** for §1, Sonnet for §3–§4; BACKTEST supervised |
| After the gate-blindness leftovers — router + four findings (CI-scope cost, two test-repair lessons) | [`after-gate-blindness-leftovers.md`](after-gate-blindness-leftovers.md) | router; routes to **Opus** work |
| BACKTEST — the stratified 5, the parent plan's last open item | [`backtest-stratified-5.md`](backtest-stratified-5.md) | **Opus**, supervised |

**Start from [`backtest-stratified-5.md`](backtest-stratified-5.md). It is the only open item of the
parent plan.** `after-s11-part1.md`'s §1–§4 are ALL DONE, merged as
[#504](https://github.com/xuyin_mstr/qa-skills/pull/504) at VERSION `0.15.73.0` — read that file now
only for its landmine list, which is still accurate. What landed:

- **§1's answer changed.** The enterprise admin was asked to enable Actions and **declined**, so
  `tests.yml` stays dormant and `.githooks/pre-push` is what runs the tests. Same four directories,
  byte-compared against the workflow so the two lists cannot drift. Install it once per machine:
  `npm run hooks:install`. Proven both ways — a planted one-line regression got a real `git push`
  refused with 17 tests red; reverted, the same push passed 1644 and went through.
- **§2, the trace ratchet, is built and green** (`npm run ratchet:trace`), gated inside
  `test-support/tests/` so the hook runs it. The measured trace debt was **zero**, so it locks a
  clean tree rather than recording debt. Deleting one `appendTrace` call or dropping one `runDir`
  turns it red naming the file and line — demonstrated, not described.
- **§3 gave `lib/eval-harness` its first consumer.** `npm run eval:self-citation` scores S10 finding
  #8 at 0.75 on a committed fixture. Blind spot 8's *"no consumer exists"* note is retired.
- **The dashboard** gained a consolidated annotation panel, annotated-run tags, and newest-first
  ordering — which is what you will be reading during the backtest.

The historical note, kept because it is still the reason the CI job exists and does not run: S11 §1
merged as [#496](https://github.com/xuyin_mstr/qa-skills/pull/496) and found GitHub Actions disabled
by enterprise policy on this EMU account. `after-s11-part1.md` carries that finding and corrects two
claims in `s11-and-backtest.md`'s §1 table.

Order matters: **S10 must land before the pilot**, or our own change invalidates the baseline.

**S7 and S9 are now scoped; S8 is not.** Decision 11 staged S7/S8/S9 behind the pilot, and the pilot
is complete — `output/qa-plan-orchestrator/BCIN-8194/runs/20260728T034041Z-020d2b9d/run_report.json`
is the real report the gate asked for. S7 (cross-run index + eligibility floor) shipped in
[PR #464](https://github.com/xuyin_mstr/qa-skills/pull/464). S9 has a prompt above and is scoped
**read-only**, deliberately smaller than the parent plan's S9.

**S8 (annotations) had no prompt on purpose, and was built anyway on explicit instruction** — see the
S8 paragraph below. Blind spot 8 was its own gate: annotations are only worth building if something
consumes them, and no `lib/eval-harness` consumer existed. That gate was answered with two other
consumers rather than waived.

**S9-minimal shipped** in [PR #486](https://github.com/xuyin_mstr/qa-skills/pull/486) (VERSION
`0.15.67.0`), read-only as scoped. Building it surfaced a false positive in the completeness gate that
makes the pilot's own verdict wrong — `leftovers-after-s9.md` carries that plus the deferred
stratified-5 backtest, with root causes located rather than described. **Do its §1 before the
backtest**, or the zero-point cohort is established against a gate that is known to over-report.

**`leftovers-after-s9.md` §1 and §2 are now done** ([PR #489](https://github.com/xuyin_mstr/qa-skills/pull/489),
VERSION `0.15.68.0`), so the backtest's blocker is gone. Its §4 and S11 remain open; they are listed
in `leftovers-after-dashboard-enhancements.md` §5 and **scoped** in `s11-and-backtest.md`, which is
the last item of the parent plan to get a prompt.

**The four items that pass recorded but did not fix are now done too**
([PR #491](https://github.com/xuyin_mstr/qa-skills/pull/491), VERSION `0.15.70.0`). The headline was
the mirror image of the gate bug #489 fixed: a truncated `run.json` resolved to `in_progress`, the one
status that suppresses **every** violation type, so a run whose trace writer died and whose state file
was then corrupted reduced to a report byte-identical to a run that never started. It is now
`run.status: unknown` — a fourth, deliberately gate-EVALUABLE status — carrying a
`run_state_unreadable` violation. What that pass in turn recorded and did not fix is
`leftovers-after-gate-blindness.md`.

**S8 is built, and the gate it was held behind was answered rather than waived.**
[PR #493](https://github.com/xuyin_mstr/qa-skills/pull/493) (VERSION `0.15.69.0`) added operator
annotations on explicit instruction, reversing `plans/2026-07-29-s9-minimal-dashboard.md` decision 2.
The reversal ships two consumers in the same change — the page renders annotations inline and
`runTrace.mjs annotations` reads them from the CLI — so the store is not write-only. That is **not**
the `lib/eval-harness` consumer blind spot 8 had in mind, which still does not exist; if it is ever
built, the annotation log with its closed `note | error | blocker` vocabulary is the labelled data it
wants. The write surface is bounded rather than open: one route, one constant, every other mutating
method still 405, and a source grep in the test suite so a second route fails the build.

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
