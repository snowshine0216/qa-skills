# Golden backtest v2

This immutable campaign resets the measured QPO canary to one approved coordinate:

- case: `BCVE-6124`
- lane: `canonical`
- trials: `1`
- design evidence: `required`

The campaign intentionally has no committed input lock yet. Stage 2 must capture fresh canonical evidence, publish the portable corpus, verify it from a clean checkout, and issue `inputs.lock.json` plus its approval receipt before any measured trial starts.

Use the campaign-specific public commands:

```bash
npm run eval:plan-quality -- prepare --campaign golden-backtest-v2
npm run eval:plan-quality -- verify --campaign golden-backtest-v2 --inputs-only
```

Do not copy or reinterpret the v1 cutoff-clean/design-shadow approval receipts as v2 evidence.
