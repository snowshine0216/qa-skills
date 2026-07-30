# Plan: bound the `skills/`+`bin/` exec sites, then re-read the gate (prompt 2)

Closes prompt 2 of `docs/handoffs/2026-07-30-next-prompts.md`, **as re-scoped** by
`docs/handoffs/2026-07-30-unbounded-exec-bounds.md` — that handoff corrected prompt 2's
own premise, so the plan follows the correction, not the original text.

## Context (required)

Prompt 2 as written lists "39 inversions" outside the verify scope. Those numbers came
from assuming a 30000ms bound on children that declare none, so **the static gate cannot
see them at all today**: `lib/spawnBudget/spawnCost.mjs:43` returns `null` for a spawn
with no `timeout`, and `lib/spawnTimeoutBudget.mjs:59` names that `UNBOUNDED-SPAWN` — a
deliberate false negative, because inventing a bound would be a guess dressed as a finding.

So the prerequisite is bounding the sites. Measured on this tree just now:

- **247 unbounded exec-family sites in `.test.mjs` under `skills/`+`bin/`**, across 70
  files and 18 skills. (The handoff's "256" also counted ~38 sites in *production*
  `.mjs`; excluded — see Out of scope.)
- Child classes: **bash 108, node 97, git 21, chmod 13**, plus ~8 template-literal
  `execSync` one-offs.
- Concentration: `defects-analysis` 77, `fix-script-failure` 51,
  `qa-plan-orchestrator` 40, `bin/qa-skills.test.mjs` 22 = **190 of 247**.
- Shape is mostly benign — `skills/defects-analysis/scripts/test/phase1.test.mjs` runs
  1 bash + 1 chmod per test, not 17 in one body. Big per-test budgets will be the
  exception, not the rule.

Two facts already on the tree that this work must respect:

- `test-support/spawnBudgetExemptions.json`'s `_why` waives 9 `qa-plan-orchestrator`
  inversions **explicitly pending this prompt**, saying the honest fix needs a measured
  per-skill spawn count first. All 9 are inside this session's scope, so the ratchet
  should close on them.
- `skills/qa-plan-gap-miner/scripts/test/run.help.test.mjs:12,19` declares a 10000ms
  bound on `bash run.sh`, and the handoff characterises it as **3/3 in isolation,
  failing at 10006ms under load**. That is first-hand evidence that a bash child in this
  tree is not cheap, and it is the calibration anchor for the whole bash class.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Where the bound lives | One shared `test-support/childTimeouts.mjs`, imported by every bounded file | Restate the const per file, as the lib/+test-support pass did | Low now, high later — reversing means re-editing 70 files and 70 derivation comments |
| How the gate sees an imported bound | Gate stays PURE: caller reads the shared module and passes a resolved `{name: ms}` map into `budgetFindings(path, src, imports)`; gate resolves only names actually imported *from that module* in the file it is reading | Let the gate read the file itself | Low — signature is additive, third arg optional |
| Bound granularity | Per child CLASS (bash/node/git/chmod), with a named per-site override where measurement shows an outlier | Per-site bound everywhere | Medium — 247 per-site derivation comments is unmaintainable, but going the other way later is mechanical |
| A local shadow still wins | A file-local `const BASH_TIMEOUT_MS = …` overrides the imported value, matching JS scoping and the existing local-shadow rule at `spawnCost.mjs:105` | Imported always wins | Low |
| Scope this session | Top 4 areas (190 sites); remaining 57 across 14 small skills get a handoff with the derived bounds ready to apply | All 247 | None — the bounds are the durable artifact |
| Budget fixes | Raise the test/hook budget to `sum + SETUP_HEADROOM_MS`; **never lower a measured bound to make a budget fit** | Lower bounds | High to reverse — a lowered bound is a manufactured flake |

## Assumptions & open questions (required)

- **Assumed:** a `bash run.sh` child and a `node script.mjs` child are the same cost
  class in the limit (both bottom out in node startup), but they get separate measured
  numbers anyway so the assumption is testable rather than load-bearing.
- **Assumed:** `chmod` is git-class or cheaper. Measured, not assumed, before use.
- **Assumed:** the 9 exemptions become resolvable once qa-plan-orchestrator's sites carry
  bounds. If any survives as a genuine inversion, it stays exempt with an updated `_why`
  rather than being papered over.
- **Open, resolved by measurement not by me:** whether a skills-tree node child (a full
  CLI, not the bare `-e` startup that produced 30000) exceeds 30000 under 6x. If it does,
  the node bound goes UP and several budgets go up with it.

## Steps

### Phase A — teach the gate an imported numeric const (TDD, gate change)

1. `lib/tests/spawn-timeout-budget.unit.test.mjs` — fixtures FIRST: imported const
   resolves; imported const shadowed by a local declaration loses; a name imported from
   some *other* module is still `unresolved`; no-import file unchanged.
2. `lib/spawnBudget/values.mjs` — `importedConstants(ast, moduleSpecifier, provided)`,
   returning only names this file imports from that specifier.
3. `lib/spawnTimeoutBudget.mjs` — optional third arg threaded into `analysisContext`,
   merged UNDER local `numericConstants` so a local shadow wins.
4. Update the `KNOWN LIMITS` block: `IMPORTED-HELPER` stays, the imported-*const* half of
   it is now resolved and must stop being claimed as a limit.
5. `lib/tests/spawn-timeout-budget.test.mjs` — read the shared module at the I/O edge,
   pass the map in. Verify: gate still **0 findings in scope**, 9 exemptions unchanged.

### Phase B — measure (no source edits)

6. `test-support/childTimeouts.mjs` created with the *old* numbers as placeholders so
   Phase A can be verified before any measurement exists.
7. Rebuild the probe per the handoff recipe — instrument the CJS `child_process` export
   from a vitest setupFile, wrap `execFile`'s `util.promisify.custom` implementation
   itself, and capture stack frames at CALL time. Both traps are documented as having
   each cost a wrong measurement.
8. Three arms over the four in-scope suites: **idle, 3x, 6x** (5 background full suites
   + the instrumented target). 6x is the arm that matters — the node child looked
   *cheaper* than idle at 3x last time and blew out only at 6x.
9. Derive per class: bound ≈ 3x the 6x worst case, reported alongside idle max, 6x max,
   6x p99, sample count and amplification, so every number is defensible as a multiple
   of something. Revert the instrumentation.

### Phase C — apply the bounds (190 sites, 4 areas)

10. Per area, in descending count order: `defects-analysis` → `fix-script-failure` →
    `qa-plan-orchestrator` → `bin/qa-skills.test.mjs`. Import from
    `test-support/childTimeouts.mjs`; no bare numbers at call sites.
11. Re-read the gate after EACH area, not once at the end, so a newly-visible inversion
    is attributed to the area that caused it.

### Phase D — fix what the gate newly reports

12. Raise each inverted test/hook budget to `sum + SETUP_HEADROOM_MS`. Rename any const
    whose name now undercounts (last session's `ONE_SPAWN_HOOK_BUDGET_MS` →
    `SEVEN_CHILD_HOOK_BUDGET_MS` is the precedent).
13. Re-derive the 9 exemptions. Delete every entry that stops inverting — the gate fails
    on a stale exemption, so this is self-enforcing.

### Phase E — the named residue

14. `run.help.test.mjs`'s 10000ms bash bound → the measured bash class bound. The
    handoff calls it "the smallest instance of the 256-site problem".

## Verification (required)

Every claim below is a command whose output goes in the final message:

- `npx vitest run lib test-support` — gate + unit fixtures green
- `npx vitest run skills/defects-analysis` / `skills/fix-script-failure` /
  `skills/qa-plan-orchestrator` / `bin` — each area green after its own bounds land
- `npx vitest run skills/qa-browser-test lib test-support` — the standing verify scope,
  unchanged at 0 failures
- `npm run ratchet:qbt` — exit 0
- gate assertion itself: **0 unexempted findings repo-wide**, and 0 stale exemptions
- `npx vitest run skills/qa-plan-gap-miner` **with nothing else running** — the handoff
  warns this cluster reads 4 failures if run after bats, and 1 in isolation
- 6x load re-run of at least one newly-budgeted area, to prove the bound is a bound and
  not a new flake

## Out of scope (required)

- **Production `.mjs` exec sites** (~38, e.g. `skills/qa-summary/scripts/lib/publish-and-notification/phase5.mjs`,
  `skills/confluence/scripts/lib/confluence-client.mjs`). Adding a timeout to a real
  `jira`/`confluence`/`agent-browser` call changes product behaviour under a slow
  network; it needs its own decision, and the gate never reads those files.
- The 57 sites in the 14 small skills — handoff, with the derived bounds attached.
- Prompt 4 (contention at 6x), prompt 5 (`createStrategyTestRepoFixture`), prompt 6.
- `MAX_ATTEMPTS` and `maxWorkers` — prompt 4's levers, not this one's.
