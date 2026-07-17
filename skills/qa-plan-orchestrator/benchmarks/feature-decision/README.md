# feature-decision offline benchmark

Frozen, deterministic evaluation corpus + gate for the two-field ask-once
decision model (plan `docs/superpowers/plans/2026-07-16-parity-capability-gaps-remediation.md`,
Item 6.1; [ADR 0025](../../../../docs/adr/0025-ask-once-feature-decisions-and-capability-applicability.md)
§1, §2, §6). This suite replaces v1's tier-oriented `benchmarks/qa-plan-v2`
routing cases — ADR 0014's reliability tiers are gone; there is no inference
of any kind. A decision comes only from the operator declaration channel
(`FQPO_FEATURE_TYPE`) or the persisted parity-map shard.

---

## Quick start — rerun it yourself

**Prerequisites:** Node 22+ (this repo uses nvm; `nvm use` picks up
`.nvmrc`). No network, no credentials, no live agents — the whole benchmark
is offline and self-contained.

From the **repo root**:

```bash
npm run eval:feature-decision
```

(equivalently: `node skills/qa-plan-orchestrator/benchmarks/feature-decision/run-eval.mjs`)

You'll see a gate table, a committed-shard-dir byte-identity check, and a
final line:

```
ALL GATES PASSED
```

- **Exit code 0** → every gate passed and the committed parity-map shard dir
  was untouched.
- **Exit code 1** → at least one gate failed, or case validation itself
  failed (`BENCHMARK INVALID`) — the printed table/errors name which;
  `reports/report.json` has the per-case detail.

It finishes in under a second. Run it as often as you like — the only
side effect is rewriting its own `reports/` files (gitignored).

### What the gates mean

| gate | passes when | why it matters |
| --- | --- | --- |
| `exact_decision_match` | 100% of cases — `decided`/`feature_type`/`capability_applicability`/`source` (and `legacy_reference` where labeled) all match the case's `expected` exactly | the decision model is right, not just "usually right" |
| `silent_misdecision_rate` | 0 cases | **the safety gate.** No case may yield `decided:true` with any wrong field, or `decided:true` at all when it was labeled `halt`/`throws`. A wrong-but-decided answer is the exact Gap-1 failure shape ("a decided-tier false positive bypasses the G4 halt entirely") this whole plan exists to close. |
| `halt_when_undecided` | 100% of the cases labeled `{halt:true}` actually resolve to `decided:false` | the ask-once gate must genuinely halt on every undecided/corrupt/ambiguous input, never quietly guess |
| `store_roundtrip_fidelity` | 0 failed checks | not one of the plan's three named hard gates, but this suite is chartered to test **both** `featureTypeRouting.mjs` and `parityMapStore.mjs` (the task's own file list) — see "The extra gate" below |

`case_validation` is a zeroth gate: if `cases.json` itself is malformed
(missing fields, wrong shapes, a required regression case silently dropped,
too few cases), the runner reports it and **exits before scoring anything** —
mirroring `benchmarks/sibling-retrieval`'s "a malformed case file must fail
loudly rather than score vacuously."

### The committed shard-dir byte-identity check

Printed as its own section (not folded into the gate table, since it isn't a
scoring gate — it's the "Shared runner invariant" plan Item 6 requires of
**every** suite under `benchmarks/`): a digest (every shard's filename +
sha256, sorted) of `skills/qa-plan-orchestrator/references/parity-map/` is
captured **before** the run and compared **after**, in a `try/finally` so a
crash mid-run still gets checked. If anything changed, the check FAILs and
the process exits non-zero — this suite is not allowed to read or write that
directory, ever. It never has (verified while building this suite: a stray
file dropped into the committed dir by hand before a run and removed after
confirms `run-eval.mjs` genuinely didn't touch it — see
[`lib/digest.mjs`](lib/digest.mjs) / [`lib/storeRoundTripGate.mjs`](lib/storeRoundTripGate.mjs)).

---

## What this is (corpus structure)

- **`cases.json`** — 37 human-reviewed labeled tuples:
  `{id, family, declaration, mapEntryFixture, expected, note?}`, where
  `expected` is exactly one of `{throws:true[,errorPattern]}` |
  `{halt:true}` | `{decided:true, feature_type, capability_applicability,
  source, legacy_reference}`. This is test data — reviewed like any other
  fixture, never inferred from `featureTypeRouting.mjs` itself. It includes,
  **verbatim**, the seven operator-verified false-positive declaration
  strings from Gap 1 / the plan (`lib/caseValidation.mjs`'s
  `REQUIRED_THROWS_DECLARATIONS` pins their presence — a later edit that
  drops one of them fails `case_validation` immediately, not silently).
- **`lib/caseValidation.mjs`** — validates `cases.json`'s own shape before
  any scoring: unique ids, a string `declaration`, a null-or-object
  `mapEntryFixture`, exactly one `expected` flavor with valid enum values, a
  minimum of 30 cases, and the seven required verbatim regression cases.
- **`lib/evaluate.mjs`** — the pure scorer. Feeds each case's
  `{declaration, mapEntryFixture}` straight into the REAL
  `resolveFeatureDecision` (imported by `run-eval.mjs` from
  `scripts/lib/featureTypeRouting.mjs`, injected here so this module stays
  pure/no-fs), scores `exact_decision_match` / `silent_misdecision_rate` /
  `halt_when_undecided` per-case, and rolls them up into the gate table.
- **`lib/storeRoundTripGate.mjs`** — the extra gate (see below): real I/O
  against a throwaway `mkdtempSync` temp dir, exercising
  `updateParityShard`/`readParityShard` from `scripts/lib/parityMapStore.mjs`.
- **`lib/digest.mjs`** — the shard-dir digest/diff helpers behind the
  byte-identity check.
- **`lib/reportFormat.mjs`** — pure Markdown report renderer for
  `reports/report.md`.
- **`run-eval.mjs`** — the CLI entry point (`npm run eval:feature-decision`
  from the repo root). Wires the digest invariant, the case matrix, and the
  store round-trip gate together; writes `reports/report.json` +
  `reports/report.md`; prints the gate table; exits non-zero on any failure.

## The extra gate — why `parityMapStore.mjs` gets its own check

The task this suite was built against names **two** production files:
`featureTypeRouting.mjs` (the pure decision model — what `cases.json` scores
directly) and `parityMapStore.mjs` (the sharded, fail-closed persistence
boundary — ADR 0025 §6). `cases.json`'s `mapEntryFixture` values are plain
in-memory objects handed straight to `resolveFeatureDecision`, matching the
plan's own case shape (`{declaration, mapEntryFixture, expected}`) and its
own unit tests (`scripts/test/featureTypeRouting.test.mjs`) — but that alone
never touches `parityMapStore.mjs`.

`store_roundtrip_fidelity` closes that gap with real I/O against a temp
shard dir (never the committed one):

1. Representative shard entries (shaped like the two real committed shards —
   `capability_matrix` + `capability_reference_hash` bound, unbound,
   `enhancement`, `net-new` — never read from the committed files
   themselves) are written via `updateParityShard`, read back via
   `readParityShard`, and the read-back entry is fed into
   `resolveFeatureDecision` — the result must be byte-identical to feeding
   the same entry in directly. This proves the two modules compose the way
   `runPhase2_5.mjs` actually wires them (`readParityShard` then
   `resolveFeatureDecision`), not just that each works in isolation.
2. A shard with an invalid `feature_type` enum is written **directly** to
   disk (bypassing `updateParityShard`'s own validation, the way a
   hand-edited or externally corrupted file would arrive) and
   `readParityShard` is asserted to throw `PARITY_MAP_INVALID_FEATURE_TYPE`.

### A nuance worth flagging (not a bug — a two-layer defense)

Check 2 surfaces something the plan text doesn't spell out explicitly:
**a corrupt enum behaves differently depending on which layer sees it.**

- Handed **directly** to `resolveFeatureDecision` as an in-memory object
  (`cases.json`'s `FD-32`..`FD-35`), a corrupt `feature_type` or
  `capability_applicability` value resolves to `decided:false` — a clean,
  gracefully-halting "ask once" outcome (`process.exit(5)` in
  `runPhase2_5.mjs`).
- Read from **persisted bytes on disk** through `parityMapStore.mjs`'s
  `readParityShard`, the same corrupt value instead **throws**
  (`PARITY_MAP_INVALID_FEATURE_TYPE` / `PARITY_MAP_INVALID_APPLICABILITY`) —
  a hard crash, not a friendly halt message.

In production (`runPhase2_5.mjs` Item 1.8), `readParityShard` always runs
*before* `resolveFeatureDecision`, so a genuinely corrupt on-disk shard never
reaches the graceful halt path at all — it crashes the process instead. Both
are legitimate "never silently adopt a corrupt answer" behaviors (Global
Constraints: "Malformed JSON, invalid shard shape, and invalid existing
entries fail closed"), and a process crash is, informally, also a halt. But
it is a *different* halt shape (stack trace vs. a rendered halt message +
clean `exit(5)`) than what Item 6.1's case family text ("corrupt type
enums... → halt") reads as on its own. This suite tests **both** layers
explicitly (`cases.json` for the decision-model layer, check 2 above for the
store layer) so this distinction stays visible instead of getting flattened
into one "halt" bucket.

## Determinism

Nothing in `run-eval.mjs` or its `lib/` modules touches the network. Every
case is a committed fixture. The only filesystem writes are: this suite's
own `reports/` files (gitignored), and `store_roundtrip_fidelity`'s
`mkdtempSync` temp dir (created and `rmSync`'d within the same gate
measurement, never the committed `references/parity-map/`).

## When a gate fails

1. Read the failing gate's printed value, then open `reports/report.json`.
   Its `perCase[]` entries carry, per case: `expected`, `actual` (the real
   `resolveFeatureDecision` output, or `{threw:true, message}`),
   `exactMatch`, and `silentMisdecision`.
2. For `exact_decision_match` / `halt_when_undecided` failures: compare
   `actual` against `expected` for the failing case id(s) — this is almost
   always either (a) `featureTypeRouting.mjs` genuinely changed behavior
   (stop and report it — do not "fix" the production module to make this
   suite pass; it is DONE/MERGED per the parent task), or (b) the case's
   `expected` was mistyped when authored.
3. For `silent_misdecision_rate` failures: treat this as a P0. It means a
   case that should have thrown or halted instead produced a confidently
   wrong decided answer — the exact shape of Gap 1. Do not relax this gate;
   fix the root cause.
4. For `store_roundtrip_fidelity` failures: read the `detail` array in the
   gate row (each entry names which of the two checks — round-trip fidelity
   or corrupt-shard-fails-closed — and which fixture failed).

## Never rewrite human judgments from a script

`cases.json`'s `expected` values (and the seven required verbatim
declaration strings) are reviewed test data. No script in this directory may
write to `cases.json`.
