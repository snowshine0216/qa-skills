---
name: customer-cohorts
disable-model-invocation: true
description: Import frozen customer histories and review separate quarter closure proxy projections.
version: 0.1.0
command: node skills/customer-cohorts/scripts/run.mjs
---

# Customer cohorts

Use explicitly supplied sanitized history and frozen mapping bundles through the shared evidence import boundary. Read [source contract](references/projection/source-contract.md) before importing, correcting, or judging a comparison.

1. Import the supplied `q4-workflow/v1` request with `import --input <request.json>`. Confirm verified save/readback or retain the pending export and typed failure.
2. Read `read --id <aggregate-id>` or `project --id <aggregate-id>`. Inspect source gaps, historical overlap, carryover, census and clocks. Pass `--q3-cutoff` and `--q4-cutoff` for explicit event cutoffs. `--revision` or `--cutoff` selects the stored evidence revision independently.
3. Review the exact result revision/digest with `review --input <review.json>`, or append a sourced correction with `correction --input <correction.json>`. Reread the pending revision after a correction; historical snapshots remain intact.
4. Judge the 10% observational threshold only when the comparison output establishes exact review, consistent source rules, complete populations/history, equal maturity and reviewed severity/product comparability. Retain withheld reasons and separate FC/customer gaps.

`--fixture-root <directory>` uses an injected temporary store. `--evidence-root <directory>` bounds retained evidence reads. Normal storage uses the shared primary-root resolver. `self-test` exercises a synthetic temporary store and establishes software behavior only.

Exit 0 means the requested operation completed; 1 means contract/conflict error, 2 missing dependency/input, 3 persistence/execution failure. Supplied snapshots support only contained facts. Actual Jira history acquisition, customer readiness/recovery and release authority require their separate evidence and authorization.
