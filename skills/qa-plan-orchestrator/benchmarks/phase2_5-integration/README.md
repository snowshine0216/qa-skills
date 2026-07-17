# phase2_5-integration offline benchmark

Frozen, deterministic, twenty-one-scenario integration suite for the phase 2.5
decision -> capability-evidence -> spine -> `source_accounting` pipeline (plan
`docs/superpowers/plans/2026-07-16-parity-capability-gaps-remediation.md`,
Item 6.3; [ADR 0025](../../../../docs/adr/0025-ask-once-feature-decisions-and-capability-applicability.md)
in full — this suite is the integration proof of everything it decided). It
is the capstone suite: `feature-decision` (Item 6.1) and `capability-article`
(Item 6.2) each test one production module in isolation; this suite drives
the REAL production entry points end-to-end — `runPhase2_5` (fresh) and
`runRefine` (refine) — exactly as the CLI would, minus the live agent.

---

## Quick start — rerun it yourself

**Prerequisites:** Node 22+ (`nvm use`). No network, no credentials, no live
agents — fully offline and self-contained.

From the **repo root**:

```bash
npm run eval:phase2_5-integration
```

(equivalently: `node skills/qa-plan-orchestrator/benchmarks/phase2_5-integration/run-eval.mjs`)

You'll see a committed-shard-dir byte-identity check, a per-scenario
PASS/FAIL table (with inline failure detail for anything red), and a final
line:

```
ALL GATES PASSED
```

- **Exit code 0** → all 21 scenarios passed and the committed parity-map
  shard dir was untouched.
- **Exit code 1** → at least one scenario failed, or the committed-dir
  invariant was violated. `reports/report.json` has full per-scenario detail
  (each scenario's `failures[]` array, when non-empty, names exactly what
  didn't match).

It finishes in a few seconds. The only filesystem writes outside this
suite's own `reports/` (gitignored) are `mkdtempSync` temp directories,
created and left for the OS to reap — never the committed
`references/parity-map/` or the real `knowledge/` tree.

---

## How each scenario is built (the harness pattern)

Every scenario clones the SAME direct-call, pre-seeded-file technique
`skills/qa-plan-orchestrator/scripts/test/runPhase2_5.test.mjs` and
`scripts/test/ensureCapabilityEvidence.test.mjs` already use: write
`task.json`/`run.json`/`coverage_spine.json`/`context/*` directly to a
`mkdtempSync` run dir — simulating "the resolver/draft-agent already ran and
wrote its output" — then call `runPhase2_5(featureId, runDir, env)` or
`runRefine(featureId, runDir)` directly. `runSingleAgent` checks for an
existing output file FIRST and returns immediately without ever reaching
dispatch, so **no live agent runs, ever** — not even under a default bridge.

Two things every scenario gets from `lib/fixtures.mjs`, never opts out of:

1. **`FQPO_PARITY_MAP_DIR` is always injected**, pointed at a fresh
   `mkdtempSync` shard dir (`freshMapDir()` / `buildEnv()`), never the
   default. `assertNotCommittedMapDir` throws if it ever resolves to the
   committed dir — a hard safety check, not a convention.
2. **`FQPO_ENABLE_CAPABILITY_FETCH` is ALWAYS set to `'0'`** by `buildEnv()`,
   and that `'0'` is **load-bearing — do not remove it.**

   As of Task 4 (`docs/2026-07-17-capability-evidence-acquisition/plan.md`) the
   capability-fetch lane is **ON by default**: an *unset*
   `FQPO_ENABLE_CAPABILITY_FETCH` now makes `resolveCapabilityFetchExecFile`
   (`ensureCapabilityEvidence.mjs`) return a **real `spawnSync`**, and makes
   `resolveCapabilityFetchConfluenceConfig` read the developer's **real
   `~/.confluence-cli/config.json`**. Both fire at the `runPhase2_5`/`runRefine`
   entry point for *any* `capability_applicability: 'required'` decision —
   before the fetch stage is even reached, so a scenario that only resolves a
   *local* article is still affected. This inverts what this README said before
   Task 4; if you have that older mental model, discard it.

   **Why the explicit `'0'` here and not the vitest setup file:** evals run under
   plain `node` (`npm run eval:phase2_5-integration` → `run-eval.mjs`), **not**
   under vitest, so `test-setup/capability-fetch-isolation.mjs` — which defaults
   the flag off for every vitest worker — **never reaches this suite.**
   `buildEnv()`'s `'0'` is this eval's *only* protection against live network
   calls and real credential reads. `buildEnv` asserts it (a hard throw, like
   `assertNotCommittedMapDir` above), so a scenario cannot override it.

   Scenarios that need a "fetch already happened" state (2, 8, 13, 14, 19)
   pre-seed `context/capability_fetch_manifest_<KEY>.json` +
   `context/capability_matrix_draft_<KEY>.md` directly — never trigger a
   fetch. Scenario 20 needs neither: its whole point is that a matching
   catalog entry HALTS discovery before the fetch lane is even reached, in
   both its propose and confirm halves.

   **Scenario 21 is the one deliberate exception** (Task 7,
   `docs/2026-07-17-capability-evidence-acquisition/plan.md`) — it is the
   coverage the paragraph above exists to explain the ABSENCE of everywhere
   else. It calls `ensureCapabilityEvidence` **directly**, never
   `runPhase2_5`/`runRefine`, because those two entry points resolve their
   `execFile`/`confluenceConfig` via `resolveCapabilityFetchExecFile` /
   `resolveCapabilityFetchConfluenceConfig` — both hard-wired to either "off"
   or a REAL `spawnSync` / a REAL `~/.confluence-cli/config.json` read, with no
   seam for a scripted fake. `ensureCapabilityEvidence` is the one function in
   this lane that accepts `execFile`/`fetchImpl`/`lookup`/`confluenceConfig` as
   injected data (precedent: scenario 18 already calls it directly too), so it
   is the only way to drive the REAL `runCapabilityFetch` —
   Confluence search via `fetchImpl`, Tavily via `execFile`, HTTP hydration via
   `fetchImpl` + `lookup` — deterministically offline. It still routes its
   `env` through `buildEnv()` for the same defense-in-depth reason every other
   scenario does, even though its own direct execFile/fetchImpl/lookup
   injection never touches `resolveCapabilityFetchExecFile` at all.

A third, less obvious safety net: `resolveBridge()` (`lib/spawn-bridge.mjs`)
reads `process.env.SPAWN_BRIDGE` **directly**, never the `env` object a
caller passes to `runPhase2_5`/`runRefine`. Left unset, it auto-detects and
would shell out to a real `claude` CLI if a dispatch were ever (erroneously)
reached despite the pre-seeding above. `lib/fixtures.mjs`'s `runCaptured` —
the wrapper every scenario **except scenario 21** routes its production call
through — forces `process.env.SPAWN_BRIDGE = 'orchestrator'` for the call's
duration regardless. Orchestrator-bridge dispatch only writes a manifest file
and throws `OrchestratorSpawnSignal` as control flow; it never shells out. If
a scenario's pre-seeding ever has a bug and dispatch is genuinely reached,
this turns it into a loud, caught `ok:false` failure here instead of a live
call. (Scenario 21 correctly bypasses `runCaptured`: it calls
`ensureCapabilityEvidence` directly, which neither spawns an agent — nothing
in that lane calls `runSingleAgent` — nor calls `process.exit`, so there is
nothing here for `runCaptured` to guard.)

`runRefine` additionally reads `process.env` directly for its own decision
declaration (`FQPO_FEATURE_TYPE`) and map dir — `lib/fixtures.mjs`'s
`withProcessEnv(patch, fn)` patches `process.env` for exactly the call's
duration and restores it (including deleting keys that were absent before)
in a `finally`, regardless of success/failure.

`lib/fixtures.mjs` also carries the shared spine/article/draft/refine
fixture builders every scenario composes from — `baseSpineConsuming`,
`baseSpineNotApplicable`, `baseSpineInvalidToken`, `buildLocalArticleText`,
`buildDraftText` (+ `okExportAttempt`/`tavilyAttempt` receipt fixtures,
reused verbatim from `ensureCapabilityEvidence.test.mjs`'s own proven
fixture shape), and `seedRefineRunDir` (`qa_plan_final.md` +
`context/jira_issue_*.md` + `task.json`/`run.json`, mirroring
`refine.spineResolve.test.mjs`'s `seedRunDir`).

---

## The twenty-one scenarios

Numbered exactly per the plan (Item 6.3) — do not renumber, reorder, or drop
any of the original nineteen. Scenario 20 (Task 5,
`docs/2026-07-17-capability-evidence-acquisition/plan.md`) is appended after
them, and scenario 21 (Task 7, same plan) after that; the same rule now
applies to both. Each asserts the **full chain**
decision -> article -> spine ->
`source_accounting`, and the committed shard-dir byte-identity invariant
(enforced once, suite-wide, by `run-eval.mjs`'s `withDigestInvariant`
try/finally — see below).

| # | file | what it proves |
| --- | --- | --- |
| 1 | `scenario01_mapped_parity_port.mjs` | mapped parity-port -> article injected, consumed pairs validated, `used` |
| 2 | `scenario02_unmapped_draft_adoption.mjs` | unmapped parity-port + recorded draft + fetch manifest -> draft persisted to the temp knowledge dir, temp map upserted, `used`, pending-review stamped (task + spine + accounting `evidence_status`) |
| 3 | `scenario03_enhancement_mapped_required.mjs` | enhancement with a mapped legacy capability -> applicability `required` (the enhancement default), lane runs, `used` |
| 4 | `scenario04_enhancement_not_applicable.mjs` | enhancement with stored `capability_applicability: not-applicable` (explicit disproof) -> lane gated off even with a valid mapped article sitting on the shard |
| 5 | `scenario05_net_new_not_applicable.mjs` | net-new -> `not-applicable` (the net-new default) |
| 6 | `scenario06_correction_stale_map_gap2.mjs` | **the Gap 2 regression pin** — correction against a stale map (parity-port+slug -> net-new) leaves no capability path anywhere in the resolver prompt or spine |
| 7 | `scenario07_malformed_required_article.mjs` | malformed required article (no machine block) -> fresh hard failure; refine retains the prior spine with a typed `REFINE_SPINE_CONTEXT_FAILED` diagnostic |
| 8 | `scenario08_draft_manifest_validation_fail.mjs` | draft present but its only citable source is Tavily (discovery-only, never groundable) -> nothing persisted, `unreachable` with validation-error reasons, required fresh finalization fails |
| 9 | `scenario09_refine_no_complete_decision.mjs` | finalized refine with no complete decision -> no dispatch, prior spine byte-identical, exit 5 |
| 10 | `scenario10_refine_mapped_required.mjs` | mapped required refine -> projection + citation-token contract injected into the prompt, contextual pairs credited |
| 11 | `scenario11_refine_not_applicable.mjs` | not-applicable refine -> no capability input line in the prompt, no accounting use |
| 12 | `scenario12_invalid_token_fresh_and_refine.mjs` | invalid capability token (fresh: dimension id-mismatch) / operator-added platform provenance (refine: unknown-stanza) -> fresh hard-fails, refine retains the prior (good) spine |
| 13 | `scenario13_persisted_draft_same_run.mjs` | a decided-but-unassociated map entry adopts a draft AND consumes it within one `runPhase2_5` call — never a stale pre-write `mapEntry` snapshot |
| 14 | `scenario14_refine_reference_correction_a_to_b.mjs` | required parity reference A->B correction with retained slug/hash(A) -> old article absent from prompt/accounting, mismatch notice emitted, new research associates slug/hash(B) |
| 15 | `scenario15_required_correction_null_reference_halt.mjs` | `required` correction retaining slug/hash(A) but a null new reference -> completeness halt BEFORE any shard mutation or fetch attempt |
| 16 | `scenario16_enhancement_no_valid_token_fresh.mjs` | required enhancement + mapped article + a resolver output citing nothing -> `CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED`, no fresh spine persisted |
| 17 | `scenario17_refine_unchanged_undecided_exit5.mjs` | an evidence manifest built to exactly match current context (a would-be no-op) + an undecided legacy plan -> exit 5, never `REFINE_NOOP` (revision 25's ordering) |
| 18 | `scenario18_refine_draft_promotion_demotion.mjs` | two rounds each: promoting a draft (status flip on disk) forces a non-no-op round and clears the pending-review marker; demoting (`removeCapabilityAssociationIfUnreferenced`) forces a non-no-op round and re-enters (degraded, never-live) fallback preparation |
| 19 | `scenario19_historical_draft_article.mjs` | **the one-lifecycle pin (delta 3)** — the REAL committed `capability-matrix-advanced-sort.md` (read-only fixture, copied into a temp knowledge dir, hash-verified untouched at the end) renders a pending-review notice **byte-identical modulo slug/feature id** to a freshly remote-built draft's notice |
| 20 | `scenario20_capability_discovery_propose_confirm.mjs` | **Task 5, capability discovery** — a matching entry in a synthetic knowledge catalog PROPOSES a candidate and HALTS (throws `HALT_CAPABILITY_DISCOVERY_PROPOSED`, never an exit code, never binds anything). Three halves: **ACCEPT** (`capability_matrix=<slug>`) associates it through the SAME writer the remote-research lane uses and resolves the article LOCALLY next run; **REJECT** (`capability_matrix_rejected=<slug>`) persists the declined candidate to the shard — binding nothing, fabricating no hash, keeping `required` + the correct `legacy_reference` — reaches the research lane, and survives `--resume` without re-proposing (the round-2 livelock pin) |
| 21 | `scenario21_capability_acquisition_path.mjs` | **Task 7, the acquisition path** — the ONE scenario that drives the REAL `runCapabilityFetch` adapters (never pre-seeds a manifest): confluence-search returns AMBIGUOUS (25 candidate page ids, no export attempted), Tavily discovers two URLs, one is SSRF-rejected (`CAPABILITY_FETCH_PRIVATE_ADDRESS` via an injected `lookup` resolving it to `10.13.65.105`, the live-canary-observed address) and the other fetches cleanly and grounds the published article. Calls `ensureCapabilityEvidence` directly three times (fetch, resume-no-refetch, adopt-after-simulated-draft), proving manifest reuse, then validates + publishes + associates the shard through the REAL production chain |

Deliberately absent (per the plan — do not add): signature/bundle tamper
scenarios (no crypto layer, ADR 0025 §4 delta 2), durable cross-feature
bundle reuse (evidence is ephemeral, same delta), and the concurrent
correction-vs-association race (single-writer-per-shard, delta 6).

---

## The committed shard-dir byte-identity invariant

`run-eval.mjs` digests the COMMITTED `references/parity-map/` shard dir
(every shard's filename + sha256, sorted — `lib/digest.mjs`, the same
pattern as the sibling suites) **before** running any scenario and compares
it **after**, inside a `try/finally` so a crash mid-suite still gets
checked. A hard hardcoded-path sanity assertion (`assertRunnerSafeToStart`)
also refuses to start if the resolved committed dir doesn't look like the
real committed path — on top of every individual scenario's own
`assertNotCommittedMapDir` guard on its own `mkdtempSync` map dir. Three
independent layers, because this is the one property this entire suite
exists to never violate.

---

## What this is (file structure)

- **`run-eval.mjs`** — CLI entry point (`npm run eval:phase2_5-integration`
  from the repo root). Wires the digest invariant + safety checks around the
  scenario loop, prints the table, writes `reports/report.json` +
  `reports/report.md`, exits non-zero on any failure.
- **`scenarios/`** — one file per scenario (`scenario01_*.mjs` ...
  `scenario21_*.mjs`), each exporting `{ id, number, description, run() }`
  where `run()` returns `{ id, number, description, pass, failures[] }`.
  `scenarios/index.mjs` is the ordered list `run-eval.mjs` iterates —
  asserted to be exactly 21 entries before scoring anything.
- **`lib/fixtures.mjs`** — every shared harness/fixture helper (see above).
- **`lib/digest.mjs`** — the shard-dir digest/diff helpers (mirrors
  `benchmarks/feature-decision/lib/digest.mjs` /
  `benchmarks/capability-article/lib/digest.mjs`).
- **`lib/reportFormat.mjs`** — pure Markdown report renderer.

## Determinism

Nothing in `run-eval.mjs` or `lib/` touches the network or spawns a live
agent (see "How each scenario is built" above for the three independent
guarantees). The only I/O beyond `mkdtempSync` temp trees is: this suite's
own `reports/` (gitignored), and scenario 19's read (never write) of the
real `knowledge/domain/capability-matrix-advanced-sort.md`, hash-verified
unchanged before this suite exits.

## Split from the live canary

Scenarios 1-20 prove draft *pickup* (validation + persistence + association
given a manifest/draft that already exist on disk) — they never exercise the
fetch adapters. Scenario 21 (Task 7) closes that gap WITHOUT touching the
network: it drives the REAL Confluence/Tavily/HTTP adapter code paths through
injected `execFile`/`fetchImpl`/`lookup` fixtures replaying canned responses,
so `runCapabilityFetch` genuinely runs, deterministically, offline. What
scenario 21 still does NOT do is touch a real socket or a real DNS resolver —
that live leg stays exclusively Item 5.6's `npm run canary:capability-fetch`,
explicitly env-gated (`TAVILY_API_KEY` + opt-in) and never part of `npm test`
or this offline gate.

## When a scenario fails

1. Read the scenario's `failures[]` array in the printed table (inline) or
   `reports/report.json` (full detail, always present).
2. Each failure message names what was expected vs. what happened — most
   scenarios call the real production function twice (once for an
   independent "chain-proof" check like `resolveDecisionContext` /
   `buildSpineResolverPrompt`, once for the full `runPhase2_5`/`runRefine`
   call), so a failure message tells you which layer diverged.
3. If a failure looks like a genuine production regression rather than a
   fixture-construction mistake in this suite, **stop and report it** —
   `parityMapStore.mjs`, `featureTypeRouting.mjs`, `capabilityArticle.mjs`,
   `capabilityProvenance.mjs`, `finalizeSpineContract.mjs`,
   `decisionContext.mjs`, `ensureCapabilityEvidence.mjs`,
   `spineResolverInputs.mjs`, `refine.mjs`, and `runPhase2_5.mjs` are DONE
   and independently verified elsewhere; this suite is not the place to
   silently work around a real regression in any of them.

## Never rewrite scenario expectations from a script

Every scenario's assertions were verified against the real production
functions while this suite was built (not hand-typed against the plan
prose alone). No script in this directory may loosen an assertion to make a
red scenario green — if a scenario is red, either the fixture is wrong
(fix the fixture) or production drifted (report it).
