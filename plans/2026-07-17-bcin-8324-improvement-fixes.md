# Plan: BCIN-8324 qa-browser-test improvement items 1–10

Source: `output/qa-browser-test/BCIN-8324/improvement_suggestions.md` (10 items).
Every claim below was re-verified against code and run artifacts before planning. **Four items do not survive
verification as written**, and two more have the right symptom but the wrong root cause. The plan implements what is
real and explicitly drops what is not.

## Context (required)

Verified findings, grouped by what they mean for the fix. Line numbers are real.

### Confirmed exactly as reported

- **Item 3 (usage estimator).** `usageEstimator.mjs:70` resolves a scenario prompt from
  `spawn_manifest_exec_${unitId}.json` — the serial-only path. Parallel is the default (`SKILL.md:195`, `:208`), which
  writes `spawn_manifest_exec_batch.json`. On disk: **zero** per-scenario exec manifests, so the lookup can never hit;
  all 67 executors degrade to `prompt_not_found`. The **object** branch (`:78-87`) already does it correctly via
  `listSpawnManifests()` + `findRequestByUnitId()`. `spawn_manifest_exec_batch.json` now holds **one** request
  (`scenario-69`) — scenarios 01–66's prompts are gone. `scenarios/<id>/attempts/<gen>/` already exists.
- **Item 4 (parseTestProgress).** `parseTestProgress.mjs:271` terminates a block only on the next scenario header or
  sid comment, so the last block runs to EOF. `flush()` (`:263-269`) is last-wins; `parseStatusLine` (`:54-58`) returns
  `'pending'` for anything unrecognized. Mechanically verified on the real 6,089-line `test_progress.md`:
  scenario-69's authored status is `⏭️ Skipped` (line 1236); **585** `**Status:**` lines follow (the doc's 518 was
  low); the last, line **6082**, is a glyph-less `**Status:** PASS`. Every entry in `STATUS_GLYPHS` (`:26-35`)
  requires an emoji, so `PASS` matches none → `'pending'` → dispatched. `## Manual Execution` at line 1247 is an
  unused natural terminator. The doc's own correction is right: only one `**Steps:**` follows 1235, so the
  `isReferenceOnly` shortcut never fires. Status loss alone causes the dispatch.
- **Item 6 (env contract).** `buildScenarioManifest` (`scenarioRunner.mjs:402-407`) sets exactly four keys —
  `QA_BROWSER_SCREENSHOT_DIR`, `QA_BROWSER_USAGE_PATH`, `QA_BROWSER_UNIT_ID`, `QA_BROWSER_PW_SESSION`. No credential,
  in any builder. The prompt nonetheless references it at `scenarioRunner.mjs:188` and `:215`, and
  `sessionBootstrap.mjs:65` emits `: "${QA_LIBRARY_DEFAULT_PASS:?...}"`. No preflight asserts prompt-referenced vars.

### Right symptom, wrong root cause — reframed

- **Item 1 (dispatch contract) — sharper than reported.** The false claim at `SKILL.md:400` is real and verbatim. But
  the doc says the rule is merely "blind to fixture-write dependencies." It is worse: **on v1 plans the gate is
  inert.** `runStage.mjs:1828` computes `(s.depends_on || []).every(...)`. `**Depends on:**` and `**Fixture:**` are
  **v2-only** section keys (`V2_SECTION_KEYS`, `parseTestProgress.mjs:99`); v1's `SECTION_KEYS` (`:37`) is
  `['Status','Uses','Steps','Expected','Notes']`. BCIN-8324's plan carries **no v2 marker** and **zero** `Depends on`
  / `Fixture` sections, so `depends_on` is always `undefined` → `[].every()` → **vacuously true**. Every v1 scenario
  is unconditionally eligible.
  **This kills the doc's preferred fix.** It proposes a write-set check because "the plan already carries
  `uses`/`Fixture`" — it does not. v1 `Uses` for scenarios 06–09 is `library.default + library.default`, an
  *environment slot*, not a fixture name. Nothing in a v1 plan names `RPT_MultiPanelLayout`. A write-set cannot be
  computed from v1 data at all.
- **Item 2 (lane double-booking) — partially wrong.** *Within* a batch, lanes are provably unique:
  `runStage.mjs:1932` clamps `effectiveLanes = Math.min(laneCount, selected.length)`, and `selected` is capped at
  `laneCount`, so `assignLanes` (`laneScheduler.mjs:8-14`) yields `(i % N)+1` over `i=0..N-1` → all distinct
  (pinned by `runStageExecutionParallel.test.mjs:138`). The real defect is **cross-resume**: no lane lease is
  persisted anywhere (`run.json` has no lane field; the `spawn` event records `subagent`/`unit_id`/`manifest_path`
  but **not** the lane), and an in-flight scenario stays `pending` (`runStage.mjs:1789`), so a resume re-selects it
  and `laneSessionNames` recomputes the **identical** `qa-<run>-w1..w5` strings. Two live executors, one session.
  Latent second path: `resolveWaveLaneSession` (`scenarioRunner.mjs:423-428`) deliberately shares one lane across a
  wave while still emitting concurrent requests — currently dead (`canaryWaves` never passed at `:1937`).
- **Item 9 (screenshots) — root cause inverted.** playwright-cli does **not** reject absolute paths. The gate
  (`playwright-core/lib/coreBundle.js:57521`) is a prefix test against `outputDir` and `options.cwd`; an absolute
  path *inside* either root passes, and `unitPromptBlocks.mjs:36-39` already tells executors to `cd
  "$QA_BROWSER_SCREENSHOT_DIR"`. The actual cause, from `scenario-24/result.json`: the allowed root was the
  **worktree** (`.claude/worktrees/<branch>/`) while `QA_BROWSER_SCREENSHOT_DIR` pointed into the **main repo's**
  `output/` tree — *"Running it from /Users/xuyin/Documents/Repository/qa-skills fails … Fix: cd to the worktree
  root."* Two different roots; the main repo is the worktree's parent, so the prefix test fails. **12** scenarios hit
  it. Also: `captureAdapter.mjs` is the wrong file (pure, zero I/O — the mover is `screenshotAuditor.mjs:60`), and
  **the strays do not exist**: `.qa-shots/`, `.shots/`, `shots21/` are absent from both repos and
  `git status --porcelain -uall` in the worktree is empty.

### Premise wrong — mostly drop

- **Item 5 (playbook promotion).** The mechanism exists **and already ran**: `bin/strategy-test-run sync-findings`
  (`lib/strategy-test/findingsSync.mjs`), wired at `findingsSyncRunner.mjs:12`. **64 of 232** findings carry
  `promoted_at` and are verbatim in the playbook. Both destinations exist (`report-editor.md` 124 lines,
  `report-authoring.md` 911 lines). The doc's "they live in run output rather than in the skill" is false for those 64.
  The **real** blocker is the promotion gate, and it is a genuine bug of exactly the BCIN-8337 shape — *a taught value
  that cannot succeed*: `findingPromotion.mjs:3` sets `DURABLE_TYPES = ['selector','quirk','workflow','url','api']`,
  while the executor prompt at `scenarioRunner.mjs:320` **teaches** `"type": "selector | workflow | api | trap"`. All
  **58 `trap` findings are silently discarded.** Separately, `gateDurable`'s `containsRunId` scan
  (`findingPromotion.mjs:26-34,44`) covers `evidence`, and **78 of 82** durable-typed rejects trip it only because
  evidence legitimately cites the fixture folder named `BCIN-8324`. Of the 152 targeting these two files: 51
  promoted, 47 blocked by type, 54 blocked by run-id. (The field is `type`, not `category`.)
  **Blocker:** this run is `status: "finalized"`; `findingsSync.mjs:18-22` hard-throws `RUN_ALREADY_FINALIZED`.
- **Item 8 (inventory).** Schema claim true: uniform 14-key shape, no `subtype`/`sourceType`, 188 Tutorial / 30 null.
  But the doc's "cheapest fix, no rescan needed" — derive project from `open_url` — **is not implementable**: only
  **2 of the 30** nulls have an `open_url`; the other **28** are `source:"created"` with `open_url: null`. Worse, one
  of those 2 (`subset report`) carries the *Tutorial* GUID, so `project:null` does not mean "foreign project." The
  `E8DCF814…` GUID belongs to **exactly one** row (`daniel sql`); `B7CA92F0…` covers 174. This is a single bad row,
  not a systemic split.
- **Item 10 (object cost).** **10(a) is already implemented**: `runStage.mjs:1377-1379` filters reused fixtures out of
  dispatch via `isPending`. They contributed **77 ms** total, zero tokens, empty screenshot dirs — they never occupied
  a lane; the `captured_keys` entries are audit backfill. **The headline number is corrupt**: 71% of
  `active_ms: 110042781` comes from 3 objects each credited 7.21h because `object_end` was backfilled to
  `2026-07-17T04:15:00Z` — **18.5 minutes after the run's own `ended_at`**. Real active ≈ **8.93h** vs wall 9.01h:
  object_creation ran **strictly serially**, and the apparent 3.39× parallelism is an artifact.
  The genuine finding survives: **9.01h wall, serial, for 22 objects (~24 min each)** vs 6h53m for 67 scenarios.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Item 1/7 remedy | **Per-lane users** (`USR_Author_w1..w5`) — *operator-approved* | Fixture-write-set batching | **High.** Write-set batching needs v2 plans; per-lane users need env provisioning. Picking wrong burns a release. |
| Item 1 contract text | Delete false claim; state the real (weak) guarantee | Fix the gate first, then document | Low — doc-only, reversible |
| Item 6 credential transport | **Add key to manifest `openclaw.env`** (in-memory) | Per-unit `.env.sh` on disk (doc's proposal) | **Rejected outright.** `.env.sh` writes a plaintext secret into the run dir, inverting `stripPasswords` (`envParser.mjs:422`) and the mktemp/trap design (`run.sh:306-317`) |
| Item 5 `trap` type | **Add `trap` to `DURABLE_TYPES`** — *operator-approved* | Remove `trap` from the taught enum | Medium — 58 findings promote or don't; wrong call pollutes or starves the playbook |
| Item 5 run-id gate | **Deferred** — keep scanning `evidence` | Stop scanning `evidence` | Medium — not selected; leaves 54 findings blocked and recurs every run (see open items) |
| Item 2 lease | Persist lane in `run.json` + a `dispatched` status | Lock file / advisory only | Medium — status enum change touches reconciler |
| Item 8 project | **Filter at `queryCore.mjs:44`** (pure filter) | Throw on mismatch upstream | Low, but a **throw is wrong**: `inventoryQuery.mjs:53-56` swallows all errors by design → silently `[]` |
| Item 3 prompt persistence | `attempts/<gen>/spawn_manifest.json` | Keep single batch manifest | Low — additive write |

## Assumptions & open questions (required)

**Resolved by operator, 2026-07-17:**

1. **Items 1 + 7 → per-lane users `USR_Author_w1..w5`** (Tier B1). Chosen because the contaminating state is
   **user-keyed**, not object-keyed (scenario-09: *"persists SERVER-SIDE PER USER"*; scenario-22 was contaminated by a
   sibling's **personal prompt answer** on shared `mstr1`, with no save involved). Write-set batching cannot fix item 7
   at any cost, and cannot be built on v1 plans regardless. v2 migration is **not** required for this remedy.
2. **Item 5 → add `trap` to `DURABLE_TYPES`** (A9). The evidence-scan change was **explicitly not selected** — see
   the open item below.
3. **Item 5 re-sync → gate fix applies to future runs only; hand-port the highest-value traps** from BCIN-8324 by
   hand. No `--force`/re-open path. BCIN-8324 stays `finalized`.
4. **Shipping → Tier A as one PR now**; Tier B and Tier C as separate follow-up PRs.

**Still open (deliberately not in Tier A):**

- **Item 5 run-id gate.** `gateDurable`'s `containsRunId` scan (`findingPromotion.mjs:26-34,44`) covers `evidence`,
  and **78 of 82** durable-typed rejects trip it *only* because evidence legitimately cites the fixture folder named
  `BCIN-8324`. Dropping `evidence` from the scan was offered and not chosen, so **A9 alone takes promotable from
  64/232 to ~111/232, not ~190**. The 54 run-id-blocked findings targeting `report-editor.md`/`report-authoring.md`
  stay blocked. Flagging rather than silently bundling it: this is a real gate defect that will recur on **every**
  future run whose evidence names its own fixture folder. Worth a decision later.

**Assumptions:**
- `MEMORY.md` account-lockout risk (~5 failed logins → disabled) makes item 6's login-attempt cap non-optional.
- Item 9's fix belongs in run/session setup, not the executor prompt; I assume changing playwright-cli's output root
  (`--output-dir` / `PLAYWRIGHT_MCP_OUTPUT_DIR`) is acceptable. **Needs a reproduction before coding** — the mismatch
  depends on where the orchestrator is launched from.

## Steps

### Tier A — confirmed, narrow, land first (one PR)

| # | Item | Files | Change | Verify |
|---|---|---|---|---|
| A1 | 3 | `usageEstimator.mjs:68-77` | Scenario branch reuses the object branch's `listSpawnManifests('spawn_manifest_exec')` + `findRequestByUnitId()` so `_batch` and `_<id>` both resolve | New test: batch manifest + unit id → prompt resolves; TDD red first |
| A2 | 3 | `usageEstimator.mjs` `degraded()` | Distinguish `not_applicable` (reused fixture) from `prompt_not_found` | Unit test on both paths |
| A3 | 4 | `parseTestProgress.mjs:271` (+ `:178` v2) | Terminate block on any `^#{2,3}\s` heading | Regression fixture: final scenario + appended log |
| A4 | 4 | `parseTestProgress.mjs:263-269` | Prefer **first** glyph-bearing Status over last-wins | Same fixture asserts `skipped` |
| A5 | 4 | `parseTestProgress.mjs:54-58` | Return `null` on unrecognized; caller rejects loudly | Test: `**Status:** PASS` no longer yields `pending` |
| A6 | 1 | `SKILL.md:400` | Delete the false claim. State the truth: lanes share server-side per-(object,user) state; v1 `depends_on` is always empty so the gate is inert | `grep -c "lanes share no mutable state" == 0` |
| A7 | 6 | `scenarioRunner.mjs:402-407` + object/standalone builders | Add the credential key to `openclaw.env` (in-memory only — **never** a file) | Assert manifest env contains the key; assert `run.json` still stores only `pass_env` |
| A8 | 6 | executor preflight | Assert every prompt-referenced env var is set; fail fast. Cap login attempts at 1–2 | Unit test on the assert |
| A9 | 5 | `findingPromotion.mjs:3` | Add `trap` to `DURABLE_TYPES`, reconciling it with the enum taught at `scenarioRunner.mjs:320` | Replay real 232 findings; assert `trap` promotable and total rises 64 → ~111 |

| A11 | 5 | `skills/strategy-test/domain-skills/library/report-editor.md`, `report-authoring.md` | **Hand-port** the highest-value traps from BCIN-8324 (two-click save `.mstrmojo-Button.okBtn`; invisible `.mstrmojo-ConfirmSave-Editor` + second-curtain backdrop; `offsetHeight` false-positive open-check; click-swallowing `Editor-curtain` / `DossierViewCurtain`; Save-As one-click asymmetry). Append as `## <statement>` blocks **before** the trailing `## Evidence` section — both files are a flat list of `## <trap>` blocks, with no topical hierarchy to slot into | `grep -c` each ported trap in its destination; no NUL bytes (`tr -cd '\000' \| wc -c` == 0) |

> **Not in Tier A:** dropping `evidence` from the run-id scan (`findingPromotion.mjs:26-34,44`) was offered and not
> selected. A9 therefore fixes the type gate only; the 54 run-id-blocked findings remain blocked.
>
> A11 is hand-porting because BCIN-8324 is `finalized` — `findingsSync.mjs:18-22` hard-throws `RUN_ALREADY_FINALIZED`,
> verified by execution. The gate fix (A9) benefits future runs only.

### Tier B — per-lane users + lane lease (second PR, operator-approved direction)

- **B1 (items 1+7):** per-lane users `USR_Author_w1..w5`; provision + map lane→user; executor asserts fixture baseline
  rather than assuming it. Re-test scenario-42 as multi-user before trusting its PASS.
- **B2 (item 2):** lane lease — persist `lane` on the scenario record, mark in-flight as `dispatched` so
  `isPendingOrError` (`runStage.mjs:1789`) can't re-select it; release on terminal status or `closeAndVerifyGone`.
  Add the missing **cross-resume** uniqueness test. Delete or wire the dead `resolveWaveLaneSession`.
- **B3 (item 3.2):** write each dispatch's manifest to `attempts/<gen>/spawn_manifest.json`.
- **B4 (item 2):** executor rule — ≥90s zero-command poll asserting `location.href` unchanged before claiming a lane;
  any unexplained navigation/foreign network entry must be contention-tested before being reported as a defect; a
  contended session is abandoned, never fought.
- **B5 (item 5):** commit-proof rule in `buildScenarioPrompt` (`scenarioRunner.mjs:240`, findings block `:312-332`):
  no persistence verdict without a confirmed save POST; an empty network log means "not saved", never "product failed
  to save". Generalize: *a UI-level success signal is not evidence of a committed effect.*

### Tier C — reduced to what's real (third PR)

- **C1 (item 8):** add `sourceType` to the scan; add a **project filter** at `queryCore.mjs:44` (a filter, not a
  throw); fix the single `daniel sql` row. **Drop** the open_url backfill (2/30 coverage).
- **C2 (item 9):** reproduce the root-mismatch first, then align playwright-cli's output root with the run dir.
  **Drop** the gitignore sweep — no strays exist.
- **C3 (item 10):** fix `sumActiveObjectMs` (`lib/cost-tracker/index.mjs:14-43`) to reject/flag backfills dated after
  `ended_at` instead of silently crediting or dropping them; then parallelize real object builds (serial 9.01h is the
  actual cost). **Drop** 10(a) — already implemented.

### Dropped entirely (with reason)

| Dropped | Why |
|---|---|
| Item 1's write-set batching | v1 plans carry no `Fixture`/`Depends on`; `Uses` is an env slot. Not computable |
| Item 6's per-unit `.env.sh` | Puts a plaintext secret on disk; inverts `stripPasswords` + mktemp/trap design |
| Item 8's open_url backfill | Only 2/30 nulls have a URL; 1 of the 2 contradicts the premise |
| Item 9's gitignore sweep | `.qa-shots/`, `.shots/`, `shots21/` do not exist; worktree status is clean |
| Item 10(a) short-circuit reused | Already implemented at `runStage.mjs:1378`; reused cost 77 ms total |
| Item 10's 30h34m framing | 71% is a timestamp artifact dated after the run ended |

## Verification (required)

Per CLAUDE.md: TDD — red first, then green. No step is "done" without executed output in the same turn.

```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

# Baseline (already captured green: 74 tests across the 3 target files)
npx vitest run skills/qa-browser-test/scripts/test/{parseTestProgress,usageEstimator,laneScheduler}.test.mjs

# A1/A2 — estimator resolves from a batch manifest
npx vitest run skills/qa-browser-test/scripts/test/usageEstimator.test.mjs

# A3-A5 — replay the REAL failing document; this is the proof, not a synthetic fixture
node -e '
  const {parseTestProgress} = await import("./skills/qa-browser-test/scripts/lib/parseTestProgress.mjs")
  const md = require("fs").readFileSync("/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8324/test_progress.md","utf8")
  const s = parseTestProgress(md).scenarios.find(x => x.id === "scenario-69")
  console.assert(s.status === "skipped", `EXPECTED skipped, GOT ${s.status}`)
  console.log("scenario-69 =>", s.status)
'   # must print "skipped" (today: "pending")

# A6 — the false claim is gone
grep -c "lanes share no mutable state" skills/qa-browser-test/SKILL.md   # must be 0

# A7 — credential in manifest env, still absent from disk state
npx vitest run skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs
grep -r "QA_LIBRARY_DEFAULT_PASS=" output/ | grep -v "pass_env"          # must be empty

# A9 — replay the real 232 findings through the real gate
node -e '
  const {evaluateFinding} = await import("./lib/strategy-test/findingPromotion.mjs")
  const rows = require("fs").readFileSync("/Users/xuyin/Documents/Repository/qa-skills/output/strategy-test/runs/BCIN-8324/findings.jsonl","utf8")
    .trim().split("\n").map(JSON.parse)
  const ok = rows.filter(r => evaluateFinding(r, "BCIN-8324").promotable).length
  console.log("promotable:", ok, "of", rows.length)   // today 64/232; target ~111 (type gate only)
'

# Full suite before PR
npm test
```

Tier B/C verification is deferred to their PRs; B1 additionally requires a **live re-test of scenario-42 as a
multi-user scenario** before its PASS is trusted.

## Out of scope (required)

- Re-running BCIN-8324 or re-promoting its findings (`RUN_ALREADY_FINALIZED`) — unless Q3 says otherwise.
- Migrating existing v1 plans to the v2 coverage contract.
- Retroactively recovering scenarios 01–66's prompts — the batch manifest was overwritten; they are gone.
- Re-litigating the 3 false product-defect reports the run already retracted.
- Any change to `commitLock`'s result-commit path beyond what B2 needs.
