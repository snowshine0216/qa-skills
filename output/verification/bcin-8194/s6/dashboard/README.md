# Stage 6 synthetic dashboard proof

These screenshots were captured through the integrated dashboard implementation. The Stage 3
fixture supplies failure and run-level diagnostics; the Stage 6 fixture adds a complete Phase 4.5
agent lifecycle. Both are synthetic verification evidence. No live run was changed.

## D/P/O/R evidence

| Check | Screenshot proof |
|---|---|
| Declared I/O | `phase4_5-dpor.png` shows the coverage ledger declared in and `xf_audit.json` declared out, with 0 missing artifacts. |
| Prompt recovery | `phase4_5-dpor.png` shows the exact invocation parameters plus the `qa-xf-auditor` prompt and manifest for attempt 1. |
| Output visibility | `phase4_5-dpor.png` attributes `xf_audit.json` to the named agent and shows its completed lifecycle. |
| Reasoning reconstruction | `phase4_5-dpor.png` shows the skipped `reservoir_disposition` reason; `xf-audit-reasoning.png` shows the material `ALREADY_COVERED` verdict and CT39 rationale. |

## Complementary dashboard proof

- `expanded-phase-ledger.png`: integrated phase ledger rendering.
- `phase4c-dpor.png`: Phase 4c declared-output and attempt rendering from the Stage 3 fixture.
- `phase0-failure-reasoning.png`: exact failed-step outcome and missing-capture explanation.
- `run-record-diagnostics.png`: terminal phase truth, redacted flags, provisional state, priority-budget diagnostic, and advisories.

The Stage 6 fixture was served with:

```bash
node tools/run-dashboard/server.mjs \
  --root output/verification/bcin-8194/s6/fixture-root \
  --port 4339
```

The page loaded 14 phases, 1 completed LLM call, and 8 artifacts with a passing completeness gate.
The only browser-console error was the dashboard's unrelated missing favicon (HTTP 404).

## Automated verification

- Stage 1 scoped suite: 14 files / 237 tests passed.
- Stage 2 scoped suite: 52 files / 619 tests passed.
- Stage 3 scoped suite: 53 files / 1,140 tests passed.
- Stage 4 scoped suite: 50 files / 537 tests passed.
- Stage 5 scoped suite: 33 files / 240 tests passed.
- Stage 6 A1: 49 files / 565 tests passed.
- Stage 6 A2: 53 files / 1,140 tests passed.
- QPO and trace ratchets: clean.
- Full `npm test`: 1,354 Vitest files passed / 1 skipped; 16,540 tests passed / 12 skipped; 12 isolation suites, 133 Bats tests, and 13 cleanup checks passed.
