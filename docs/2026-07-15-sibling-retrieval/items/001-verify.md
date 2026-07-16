# Verify — behavioral end-to-end (non-web)

Verdict: PASS

Entry points driven and observed (real command output, not asserted from tests alone):

## 1. Offline evaluation gate — `npm run eval:sibling-retrieval`
Exit 0. All 9 shipping gates PASS with real numbers:

```
gate                         status  value   threshold  unit
current_key_exclusion        PASS  0.0000  0          cases
recall_at_5                  PASS  1.0000  1          ratio
ndcg_at_5                    PASS  1.0000  0.85       ratio
precision_at_5               PASS  0.9500  0.6        ratio
generic_sweep                PASS  0.0000  0          cases
no_result_filled             PASS  0.0000  0          cases
xmind_discovery_conversion   PASS  0.0000  0          cases
stale_cache                  PASS  0.0000  0          cases   ← now genuinely measured (real force-refresh cycle)
provenance_invalid_credited  PASS  0.0000  0          cases   ← now genuinely measured (real provenance chain)
legacy-vs-new: recall@5 0.80→1.00 · precision@5 0.35→0.95
```

Confirms: Recall@5 = 100%, NDCG@5 = 1.0 ≥ 0.85, Precision@5 = 0.95 ≥ 0.60, current-key exclusion 100%, no-result cases empty, XMind discovery+conversion 100%, stale-cache 0, provenance-invalid 0, and the legacy `includes(anyTerm)` baseline reported for comparison — every user-listed goal met.

## 2. Live Confluence smoke test (credentials present via `~/.confluence-cli/config.json`)
Drove the REAL `lib/confluence/read-client.mjs` + `scripts/lib/sibling/xmindConvert.mjs` against production Confluence:
- resolved read config (origin=cli-profile, token redacted in output)
- searched the real `0_Feature` index (4895441192) for "BCIN-7289" → found page `6063915396` "BCIN-7289 Replace Library Report Editor in Workstation"
- listed 1 attachment: `BCIN-7289-Embedding-Report-Editor-In-Workstation.xmind`, **534,290 bytes** (≈522 KB)
- downloaded (sha256 recorded) + converted via the real archive-safety + worker path → **45,694-character XMindMark**

This is an **exact match** to spec §1's own live-verification numbers (522 KB, 45,694 chars), proving acceptance criterion 5 (the live-shape 522 KB XMind download-endpoint + parser path) end-to-end, not just via fixtures. Throwaway smoke script removed after the run (not shipped). Offline benchmark remains deterministic + network-independent.

## 3. Full test suites
- `npm run test:vitest` (repo root): **716/716 files, 7051/7051 tests pass.** Exit code 1 is a `[vitest-worker]: Timeout calling "onTaskUpdate"` RPC-infra timeout under CPU saturation — present on the base branch too, no actual test failure.
- `npm run test:bash`: exit 0, all bats assertions pass.
- `npx vitest run lib/confluence/tests/`: 47/47. Sibling + touched Phase-2.5 integration: 243/243.

## 4. Behavioral spot-checks (from the measured gates + integration tests)
- BCIN-8171-shaped run backfills summary+labels before retrieval (no `filter:[]`) — `runPhase.siblingRetrieval.test.mjs`.
- BCIN-8337-shaped generic profile does NOT fill 5 generic pages (legacy recall/precision 0 vs new 1/1) — integration test.
- Force refresh mints a new generation and exposes no stale artifact — `staleCacheGate` measured live.
- `source_accounting.sibling_plans = used` impossible without a valid surviving token — `provenanceGate` measured live + `provenance.test.mjs`.

Observed behavior matches the spec's intended behavior on every driven flow. PASS.
