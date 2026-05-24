Verdict: PASS-WITH-NITS

Source: /ship steps 8+9 (autodev orchestrator-driven dispatch — pre-landing parallel + adversarial)
Subagents: pr-review-toolkit:code-reviewer, pr-review-toolkit:silent-failure-hunter, general-purpose (adversarial)
Findings: 10 total — 1 blocker (fixed inline), 4 latent/nit, 3 spec-intentional, 2 out-of-scope

## Blocker (fixed inline before ship)

- `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs:53` — `new URL(import.meta.url).pathname` preserves percent-encoding (`%20` for spaces), breaking `spawnSync` of `cmd-reindex.mjs` on any user path containing spaces or unicode. Other orchestrator files use `fileURLToPath(import.meta.url)`. **Fix:** swap to `fileURLToPath` (commit follows this verdict). Tests still green.

## Latent / nit (noted, not blocking)

- `xfCatalogPreflight.mjs:18` — declared `async` but body uses `spawnSync`. Real deadlock risk requires (a) child output >64KB before flush, or (b) timeout firing. `cmd-reindex` emits one line (~50 chars). Risk is low for this one-shot CLI use case; safe to defer to a follow-up that converts to `child_process.spawn` + promise wrapper.
- `xfCatalogPreflight.mjs:28-30` — on `spawnSync` timeout, `r.signal === 'SIGTERM'` and `r.status === null`. Returned object drops `signal`; failure message reads "exit null" with no timeout indicator. **Follow-up:** add `signal: r.signal ?? null` to `ok:false` return + include in `runPhase4_5.mjs:57` message template.
- `featureKeywordBag.mjs` final-cap truncation at 400 is per-spec design (§ Feature Keyword Bag Enrichment — "intentionally mechanical"); reviewer asked for `total_token_count_before_final_cap` so operators can see truncation occurred. **Follow-up enhancement.**
- `runPhase4_5.mjs:64` (preflight-fail branch) calls `resolvePreviousDraftPath` then `readFile`; if Phase 4b draft missing, throws ENOENT before reaching `emitEmptyReservoir`. Pre-existing pattern (happy path at line ~75 has the same precondition). **Pre-existing concern, out of scope.**

## Spec-intentional behavior (reviewers correctly identified — by design per spec)

- "Single malformed XF article fails entire reservoir, even with FQPO_XF_RESERVOIR_OPTIONAL=1" → spec § Reservoir Projection + red tests #13/#19 explicitly require fail-visible-and-not-downgradable. Corpus health test (T5) catches this for checked-in articles.
- `buildFeatureKeywordBag` returns sorted (not insertion-ordered) tokens — back-compat is preserved (still `Set<string>`); no in-repo caller depends on insertion order (verified — `buildXfAuditorInputs` uses the report variant; `safeReservoirRetrieve` wraps in `new Set(...)` for lookup).
- Atomic write of `xf_feature_keyword_bag.json` before `safeReservoirRetrieve` (adversarial Vector 5) — uses repo-standard `writeJsonAtomic` (no partial-file corruption); disk-full leaves phase re-runnable. Pre-existing pattern.

## Out of scope

- Prompt injection via committed XF article body (adversarial Vector 2) — XF corpus is source-controlled by trusted contributors; treating it as untrusted input is a different trust-model fix, not covered by this spec.

## Test plan

- [x] 12 focused vitest files, 124 tests PASS post-fix
- [x] Drift PASS (commit 658c96e9)
- [x] `runtimeEnv.xf.test.mjs` flipped to default-on contract (commit 5ae79c8c — caught by `npm test`, was missed by focused list)
- [x] `runPhase4_5.mjs` URL.pathname → fileURLToPath fix verified (4 files / 6 tests still PASS)
- 6 pre-existing failures in `skills/fix-script-failure/...` are untouched by this branch (verified via `git diff --stat` — zero files in `skills/fix-script-failure/`)
