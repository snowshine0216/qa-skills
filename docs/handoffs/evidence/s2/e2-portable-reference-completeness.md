# Stage 2 E2 — committed reference completeness

Reviewed source:
`skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/references/README.md`.

- Portable corpus: 1,104 tracked files.
- Trial manifests: exactly 9 (three per unified case package).
- Corpus tree digest:
  `f7b80a4a18affd9a629e6748521563e5dc2a78b2785c59111bac4833eea0ddaf`.
- `verify-frozen-corpus.mjs`: `FROZEN_CORPUS_VALID`.
- Public input-only verifier: `INPUTS_VALID`.
- Clean-checkout result: `CLEAN_CHECKOUT_INPUTS_VALID`.
- Clean-checkout live calls: `0`.
- Mutable output present in verification checkout: `false`.
- Request projections: 3, each revalidated to its authorized canonical digest.
- Authorization receipt projections: 3, each covers the ordered 11-family
  unified capture chain.
- Redaction report: `references/redaction-report.json`, status `clean`.
- Inline credential-pair scan: no plaintext pair remains; projection and
  portable-writer regression tests pass.

The clean-checkout receipt is stored outside the tracked corpus at
`/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/verification/unified-clean-checkout-stage-pr-head.receipt.json`.
Every supported input coordinate itself resolves to committed repository bytes;
the receipt does not make mutable output a runtime dependency.
