# Review — whole-branch (inline, pre-ship)

Verdict: PASS-WITH-NITS

Source: independent adversarial whole-branch code review (fresh Sonnet reviewer over the full 25-commit diff `daac6b22..5d8a6add`), followed by a fix loop. Full report: scratchpad `final-review.md`; fixes: scratchpad `fix-report.md`.

## Findings and dispositions

| # | Severity | Finding | Disposition |
|---|----------|---------|-------------|
| C1 | Critical | XMind conversion worker had no memory `resourceLimits` → a declared-small/actually-huge `.xmind` could OOM the process before the 15s deadline | **Fixed** (commit 0b5941ed): `resourceLimits: { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 64 }` — OOM now contained to the worker as a catchable error |
| I1 | Important | `stale_cache` + `provenance_invalid_credited` eval gates were hardcoded `ok:true` stubs — not measured; the user explicitly requires them to pass as real gates | **Fixed** (62bf6984): new `benchmarks/sibling-retrieval/{staleCacheGate,provenanceGate}.mjs` exercise the real force-refresh + provenance chain; gates default to FAIL if unmeasured; now `unit:cases`, genuinely computed |
| I2 | Important | Redirect-cap error embedded raw `Location` (possible transient token) → persisted to `_fetch.json` | **Fixed** (9dc72c7e): `redactLocation` strips query before interpolation |
| I3 | Important | Sibling-provenance errors could degrade to warnings on a `wasFinalized && rerunRequested` refine re-entry — spec §8 says they must always fail | **Fixed** (e6fa346a): `hardErrors` bucket never degraded regardless of `degradeV2` |
| I4 | Important(lower) | `exportPageMarkdown` captured CLI `stderr` verbatim into persisted failures | **Fixed** (bb28f74f): `scrubStderr` strips URL-shaped text |
| M1 | Minor | Current-key exclusion was case-sensitive | **Fixed** (449507e9): `isSameKey` compares upper-cased |

## Areas the reviewer probed and found clean (no defect)
Secret handling (auth header built per-request, never logged), SSRF/redirect auth-dropping (cross-origin `Authorization` stripped, real redirect cap), zip-slip/path-traversal, download size enforcement (Content-Length AND streaming), the criterion-9 core invariant (`used` unreachable without a valid surviving token — traced exhaustively), spine preservation on failure (this PR *removed* a pre-validation spine write — a hardening), manifest digest determinism, the other 7 eval gates, and full determinism (no unseeded `Date.now()`/`Math.random()` in ranker/evaluator/digest paths).

## Spec §12 acceptance criteria: 10/10 met
All ten acceptance criteria confirmed met post-fix (criterion 10's "9 gates" gap closed by I1).

Zero blocker/latent bugs remain. PASS-WITH-NITS (the nits were fixed, not deferred).
