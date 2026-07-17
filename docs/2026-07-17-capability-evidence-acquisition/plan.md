# Plan: Make capability-matrix evidence acquirable for any parity feature

Status: **approved** 2026-07-17 by operator. Open question 1 ("Something else") resolved as
emphasis — the four listed fetch-reach repairs are the whole of Step 3's scope.
Author: session 2026-07-17 (triggered by BCIN-8194)
Related: ADR 0025 (ask-once feature decisions), `docs/superpowers/plans/2026-07-16-parity-capability-gaps-remediation.md` (v5, merged)

## Context (required)

The rule "a feature whose `capability_applicability === 'required'` must have grounded
legacy capability evidence" is **already implemented and already blocking** — it is not
missing:

- `validateRequiredCapabilityConsumption` (`scripts/lib/spineCompletenessContract.mjs:22-33`)
  emits `CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED`.
- `runPhase2_5.mjs:177` throws on it — but only behind `if (freshAuthoring && ...)`.
- `SPINE_PARITY_EVIDENCE_MISSING` (`spineCompletenessContract.mjs:291-294`) is a **demoted
  diagnostic**, not the gate — `:279-294` records that keeping two gates would mean "two
  gates disagreeing". It fires on the same condition and is warning-only by design.
- "Consumed" is strict (ADR 0025 §3): a `capability:<slug>#<stanza-id>` token whose
  carrying dimension matches the stanza and whose values are a non-empty subset. Bare
  token presence is not enough (`spineCompletenessContract.mjs:145-174`).

The gate is therefore not broken. It is **unsatisfiable** — there is no in-band way for a
feature to acquire evidence. Four independent blockers, each verified this session:

| # | Blocker | Evidence |
|---|---|---|
| 1 | **No discovery.** `resolveCapabilityMatrixPaths` resolves a shard-supplied slug to `knowledge/domain/<slug>.md` or returns `[]`. No search of any kind. `deriveCapabilitySlug` is used only to *name new* articles, never to find existing ones. | `scripts/lib/spineResolverInputs.mjs:157-167`, `:143-152` |
| 2 | **Fetch lane inert by default.** `resolveCapabilityFetchExecFile` returns `undefined` unless `FQPO_ENABLE_CAPABILITY_FETCH=1`, so `runCapabilityFetch` throws before spawning anything. | `scripts/lib/ensureCapabilityEvidence.mjs:61-63`, `capabilityFetchRunner.mjs:251-253` |
| 3 | **Confluence reach is exact-title only.** `confluence find` is "Find a page by title"; `selectConfluencePageId` refuses to guess (0 ids → `empty`, >1 → `error`). A `legacy_reference` phrase will essentially never match a page title. | `capabilityFetchHelpers.mjs:27-32`, `capabilityFetchRunner.mjs:79,110` |
| 4 | **Tavily subprocess broken off-repo-root; allowlist too narrow.** The argv is a *relative* script path and **no `cwd` is set anywhere in the lane** → `MODULE_NOT_FOUND` → `urls: []`. `allowOrigins = ['strategy.com']` excludes `microstrategy.com`, where legacy MicroStrategy Web docs live. | `capabilityFetchRunner.mjs:140`, `:241`, `capabilityFetchHelpers.mjs:61-74` |

What already works and must **not** be rebuilt: the bounded fetch → hashed receipts →
zero-tool `qa-capability-draft-resolver` → once-only grounding validation →
no-overwrite publish to `knowledge/domain/<slug>.md` → **automatic, fail-closed
write-back** of `capability_matrix` + `capability_reference_hash` into the shard
(`capabilityDraftPersist.mjs:262-282` → `parityMapStore.mjs:173`). The write-back is not
manual; BCIN-8337's hand-authored slug merely predates it.

**Benchmark status (answers "is it hard-coded?"): partly, and the gap is real.**

| Suite | Result | How capability evidence is supplied |
|---|---|---|
| `phase2_5-integration` | 19/19 PASS | Fixtures **pre-place** shards, articles, fetch manifests + artifact bytes (`benchmarks/phase2_5-integration/lib/fixtures.mjs:96,208,273,284`). `fixtures.mjs:13-18` **never** sets `FQPO_ENABLE_CAPABILITY_FETCH` — "so runCapabilityFetch is never given a real execFile". |
| `capability-article` | **RED, exit 1** | 18 of 37 flagship values ungrounded. **Not in `npm test`** (`package.json:10`). **No baseline file** (unlike `qa-plan-v2/.fixture-baseline.json`) → silent degradation possible. RED is recorded in prose only (`benchmarks/capability-article/README.md:61-66`). |
| `feature-decision` | PASS, 37 cases | Decision routing only; no evidence consumption. |

The suites are **not** faking the gate — they run the real `runPhase2_5` and the real
validator, and `scenario08`/`scenario16`/`runPhase2_5.smoke.test.mjs:76-102` genuinely
assert the hard-fail. They pass because fixtures **hand them the evidence**. **No test or
benchmark anywhere exercises research → article.** That is the coverage hole.

Trigger: BCIN-8194 (`parity-port`, `legacy_reference: "MicroStrategy Web History List
subscription"`, `required`) resolved a spine with zero capability evidence. It is fresh
(`wasFinalized=false`), so on the next `--resume` it will hard-fail — correctly, and with
no in-band remedy available to it.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| **Discovery binding** | Deterministic search proposes; operator confirms once via a halt, then it persists to the shard forever (ask-once, mirroring the feature-decision gate) | Auto-bind a single high-confidence match | **Low.** The search is the same either way; auto-bind is swapping the halt for an `associateCapabilityArticle` call. Rejected for now because a fuzzy match auto-binding a real `capability_reference_hash` would let a keyword collision silently install the *wrong* legacy capability — the precise failure the hash exists to prevent (`featureTypeRouting.mjs:157-170`). |
| **Discovery scorer** | Reuse existing `tokenBagOverlap` over `knowledge/_catalog.json`, restricted to `tags` containing `capability-matrix` | New embedding/vector match | **Low.** Deterministic + offline, so eval gates stay network-free. Orchestrator already imports this (`featureKeywordBag.mjs:5`). |
| **Fetch default** | ON by default in `resolveCapabilityFetchExecFile`; tests/evals explicitly set `FQPO_ENABLE_CAPABILITY_FETCH=0` | Keep opt-in; `run.sh` exports it for operator runs | **Low-medium.** One function, plus an audit of every suite relying on the inert default. Inverting the default puts the burden on tests to opt *out* — which is where it belongs, but it means a missed fixture fires real network. |
| **Gate legs** | Block on **fresh + finalized re-entry + refine** (per operator decision) | Fresh-only (status quo, ADR 0025 §7) | **Medium.** Requires an ADR 0025 §7 amendment and touches `refine.mjs:482-485` + several tests that currently pin the skip. See "wedge" under Assumptions. |
| **Escape hatch** | The **existing** declaration channel: re-declare `capability_applicability=not-applicable` | A new `--allow-provisional-capability` flag | **Low.** Deliberately adds no new flag. Re-declaring is already the ADR-sanctioned way to "explicitly disprove the need for legacy research", so the halt always has an in-band remedy. |
| **Gate keying** | **Unchanged** — key on `capability_applicability`, never `feature_type` | Add a `feature_type === 'parity-port'` read | **n/a — deliberately not changing.** ADR 0025 §2 deleted every behavioral read of `feature_type`. Keying on applicability is *strictly broader*: it already covers parity-port (defaults to `required`) **and** `enhancement + required`. Adding a feature_type read would narrow the operator's stated rule. |
| **Confluence lookup** | CQL/siteSearch full-text (reuse the sibling-retrieval lane's approach) | Keep exact-title `find` | **Low.** Additive adapter change. |
| **HTTP allowlist** | Add `microstrategy.com` (`community.strategy.com` already passes as `*.strategy.com`) | Keep `strategy.com` only | **Low to revert, but security-relevant.** This widens an SSRF-guarded fetch surface; suffix-matching semantics (`capabilityFetchHelpers.mjs:61-74`) must be re-reviewed so `notmicrostrategy.com` cannot match. |
| **New exit code** | `6` for capability-evidence halt | Reuse generic exit 1 | **Low.** 0/1/2/3/4/5 are taken (2 = `REMEDIATION_REQUIRED`, `runPhase.mjs:1412`); 6 is the first free. `runPhase.mjs:347` already relays numeric codes, so no CLI change needed. |

## Assumptions & open questions (required)

**Open question — blocks Step 3 only:**
1. **The "Something else" selected in the fetch-reach question was not elaborated.** All four
   listed repairs are in scope. If there is a fifth repair intended, name it — otherwise I
   proceed with the four and treat "something else" as emphasis.

**Assumptions (stated, not verified):**
2. **Evidence for the legacy reference actually exists publicly.** The plan can make the
   lane *reach* KB / community.strategy.com / Confluence; it cannot guarantee those sources
   document "Web History List subscription" well enough to ground a matrix. If research
   comes back thin, the honest outcome is a halt + `not-applicable` re-declaration, **not**
   a fabricated article. I will not pad an article to make the gate green.
3. **Credentials exist in this environment**: `TAVILY_API_KEY` for discovery, and
   `confluence init` auth (`~/.confluence-cli/config.json`) for the Confluence adapter. The
   canary skips (exit 2) without the former.
4. **The wedge is dissolved, not ignored.** Blocking on refine is only safe because
   `scenario18_refine_draft_promotion_demotion.mjs:90-100` already asserts refine
   **re-enters the remote-fallback preparation lane** — it currently dies on
   `CAPABILITY_FETCH_FAILED` solely because live-fetch is off. With Step 4 done, refine can
   genuinely re-fetch, so the "re-run with --resume" remediation becomes reachable and the
   documented permanent wedge (`runPhase2_5.mjs:281-290`; precedent: 8 XF article remaps in
   v0.15.32.2) no longer applies. **If Step 4 slips, Step 6's refine leg must not ship.**
5. **`sources` in the shard is inert** — no production code reads or writes it (only
   `parityMapBcin8337.test.mjs:40-41` asserts it). Not used as a discovery input.
6. **`capabilityMatrixGuard.mjs` must be consulted** by any new automated path touching
   these articles — it exists because commit `d65b4497` fused the flagship article into
   three unrelated features and flipped it to `reviewed`.

## Steps

TDD throughout (repo mandate): failing test first, minimum code to green, refactor.
Steps 1-3 are independent and parallelizable; 5-6 depend on 4.

**Step 1 — Tavily `cwd` bug** (pure bug, no design question)
- Test: `scripts/test/capabilityFetchRunner.test.mjs` — assert the Tavily `execFile` call
  receives `cwd: <repoRoot>`; make it fail from a non-repo-root cwd today.
- Fix: pass `cwd` to the subprocess in `capabilityFetchRunner.mjs:140`.
- Verify: `npx vitest run scripts/test/capabilityFetchRunner.test.mjs`.

**Step 2 — Confluence full-text lookup**
- Test: adapter returns a page id for a phrase that is *not* an exact title; `>1` result
  still refuses to guess (preserve `capabilityFetchHelpers.mjs:27-32` semantics).
- Fix: swap exact-title `find` for CQL/siteSearch in `runConfluenceAdapter`; reuse the
  sibling-retrieval CQL approach rather than writing a new client.
- Verify: unit test + `npx vitest run scripts/test/`.

**Step 3 — Widen HTTP allowlist**
- Test: `microstrategy.com` + `www2.microstrategy.com` + `community.strategy.com` pass;
  `notmicrostrategy.com` and `evil-microstrategy.com.attacker.net` are **rejected**
  (suffix-match safety).
- Fix: extend `allowOrigins` in `capabilityFetchRunner.mjs:241`; re-review
  `capabilityFetchHelpers.mjs:61-74`.
- Verify: unit test.

**Step 4 — Fetch enabled by default; tests opt out**
- Test: `resolveCapabilityFetchExecFile({})` returns a function; `{FQPO_ENABLE_CAPABILITY_FETCH:'0'}`
  returns `undefined`.
- Fix: invert `ensureCapabilityEvidence.mjs:61-63`.
- **Audit** every suite/fixture that relies on the inert default and set `'0'` explicitly —
  starting with `benchmarks/phase2_5-integration/lib/fixtures.mjs:13-18` and all of
  `scripts/test/`.
- Verify: `npm test` fully green **and** `npm run eval:phase2_5-integration` still 19/19,
  with a network-off sanity check (no suite may make a live call).

**Step 5 — Discovery: propose + operator confirm**
- Test: given a catalog with `capability-matrix-advanced-sort` and a reference of
  "Report Editor sorting", the scorer proposes that slug above threshold; an unrelated
  reference proposes nothing; two near-ties propose neither (refuse to guess).
- Implement: new pure module (e.g. `scripts/lib/capabilityDiscovery.mjs`) using
  `tokenBagOverlap` over `knowledge/_catalog.json` filtered to `tags ∋ capability-matrix`.
  Pinned threshold, deterministic, offline.
- Wire: in `ensureCapabilityEvidence` before the fetch lane — a proposal **halts** naming
  the candidate; operator confirms via the declaration channel, which persists
  `capability_matrix` (+ hash) to the shard. No auto-bind.
- Verify: unit tests + a new `phase2_5-integration` scenario.

**Step 6 — Gate on every leg + exit code 6**
- Test: fresh / finalized-re-entry / refine each hard-fail with exit 6 when required
  evidence is unconsumed; each passes when it is consumed; `not-applicable` re-declaration
  clears the halt on every leg.
- Fix: drop the `freshAuthoring &&` guard at `runPhase2_5.mjs:177`; attach `error.code = 6`;
  update `refine.mjs:482-485`; decide whether `requiredConsumption` joins the never-degraded
  `hardErrors` bucket (`runPhase2_5.mjs:301-311`); retire **or** promote
  `SPINE_PARITY_EVIDENCE_MISSING` — not both (`spineCompletenessContract.mjs:286-288`).
- Update the tests that currently pin the skip: `runPhase2_5.test.mjs:438` ("(b) ... degrade,
  not wedge"), `scenario18`, `refine.spineResolve.test.mjs`.
- Verify: `npm test` + `npm run eval:phase2_5-integration`.

**Step 7 — Benchmark the acquisition path**
- New offline scenario: a **recorded-fixture `execFile`** replays canned Confluence/Tavily/HTTP
  responses so the full research → receipts → draft → validate → publish → shard-write-back
  lane runs deterministically with **no network**. This is the coverage that does not exist today.
- Pin `capability-article`'s RED with a baseline file (mirroring
  `qa-plan-v2/.fixture-baseline.json`) so the 18 ungrounded values cannot silently become 19.
- Decide (and record) whether `eval:capability-article` joins `npm test` — it cannot while RED.
- Verify: `npm run eval:phase2_5-integration`, `npm run eval:capability-article`.

**Step 8 — Docs**
- ADR 0025 amendment: §3 (blocking on all legs), §7 (fresh-vs-refine symmetry now that the
  wedge is dissolved), new exit code 6, discovery-proposal semantics.
- `SKILL.md`: document exit 6 alongside 3/4/5; document `FQPO_ENABLE_CAPABILITY_FETCH`'s new
  default and the discovery-confirm flow.

**Step 9 — Prove it end-to-end on BCIN-8194** (the operator's exit gate)
- Run Phase 2.5 for real with the lane live. Expect one of two **honest** outcomes:
  - **(a)** research grounds a `capability-matrix-...-<hash>` article for "MicroStrategy Web
    History List subscription", it publishes as `status: draft`, the shard gets its pointer,
    the spine is re-dispatched and **consumes** it via `capability:<slug>#<stanza-id>` tokens,
    and the gate goes green; or
  - **(b)** research genuinely finds nothing usable → halt exit 6 → report that to the
    operator for a `not-applicable` re-declaration.
- (a) is the goal. (b) is a legitimate result and will be reported as a failure to acquire,
  not disguised.

## Verification (required)

| Outcome | Exact check |
|---|---|
| No regressions | `npm test` (vitest + bash) — green |
| Phase 2.5 integration intact | `npm run eval:phase2_5-integration` → 19/19 + new scenarios |
| Feature decision intact | `npm run eval:feature-decision` → 4 gates pass |
| capability-article no worse | `npm run eval:capability-article` → matches pinned baseline (still RED at 18) |
| Fetch lane really works | `npm run canary:capability-fetch` → exit 0 (`CANARY_FULL` or `CANARY_PARTIAL`), ≥1 grounding-tool artifact hash-verified |
| Evals stay offline | Suites pass with network disabled |
| Gate blocks on every leg | New tests: fresh / finalized-re-entry / refine each exit 6 |
| **Operator exit gate** | For BCIN-8194: `knowledge/domain/capability-matrix-*history-list*.md` exists with grounded `## Evidence bindings`, `references/parity-map/BCIN-8194.json` carries `capability_matrix` + `capability_reference_hash`, and Phase 2.5 completes with `source_accounting.capability_matrix.outcome === 'used'` |

Every claim of "done" will show the executed command and its real output.

## Out of scope (required)

- **Fixing the 18 ungrounded values** in `capability-matrix-advanced-sort.md`. That is
  authorship debt on an existing article; this plan pins the RED so it cannot worsen.
- **A durable cross-feature evidence store.** ADR 0025 §4 deliberately rejects it
  ("Fetch receipts are run-local audit only"); not reopening that.
- **Changing the consumption token grammar** (`capability:<slug>#<stanza-id>`) or the
  zero-tool draft-resolver trust model (ADR 0025 §4's asymmetric-capability anchor).
- **Auto-promotion** of draft articles to `reviewed`. Operator promotion via
  `capability-draft-admin.mjs promote` stays the only path (ADR 0025 §5).
- **Re-keying the gate on `feature_type`** — see Decisions; this would narrow the rule.
- **Backfilling capability articles** for other existing shards (BCIN-8171 etc.).
- Any change to the BCIN-8194 QA plan content itself; that run resumes after this lands.
