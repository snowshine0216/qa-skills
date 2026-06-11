# 002 — C1 invariant oracle (two-stage content-key)  (design §6.7 / build-step 5)

**Source:** design §6.7 + §4 principle 11 + §6.6 (defect schema) + §11 (5982-push/5983/5981/5985
targets) + §10 (false-invariant mitigation). Pre-authored from reviewed R4 design.

## Goal

Give the qa-browser-test executor a **vetted invariant oracle** so it **falsifies the feature** instead
of confirming the script. QPO emits APPLIED-only `invariants.json`; the executor binds invariants to
scenarios by **operation_class** and gates each assertion on a **runtime-observed predicate** so it
fires on real defects (5982-push, 5983, …) but NOT on documented-correct behavior (the lone-selector
"born un-targeted" case) — the T2 "0 false defects on controls" bar.

## Two-stage content-key binding (the core idea — design §6.7, principle 11)

1. **Bind by `operation_class`** at bind time (robust to the planner's id-renumbering; the R2 `[XF-id]`
   join key was non-injective). `operation_class` is **authorable** on the XF article (from
   `applies_when`) and **derived on the qa-browser-test side from the matrix `operation`**.
2. **Gate the assertion on a runtime-observed predicate** the executor computes (e.g. `co_copied`,
   `group_vs_lone` — `relocation.md:18-39` shows this is only knowable after the op runs). This avoids
   false-firing the association-parity invariant on the lone-selector control.

`inv_id = hash(pattern_id + invariant_index)` over the **article** frontmatter (stable), NOT the
auditor's per-run filled text — else the defect fingerprint drifts. Gate on post-planner binding
success; **unbound → intent-only, reported** (not a hard FAIL). A **violated** invariant forces FAIL +
a product-defect candidate.

## Acceptance criteria

### A. QPO side — emit APPLIED-only `invariants.json` with minted inv_id
1. **`operation_class` on the XF article schema** — add an authorable `operation_class` frontmatter
   field (array of operation slugs, e.g. `[copy, move, duplicate]`), parsed by
   `strategy-knowledge/.../xfReservoirProjection.mjs` (alongside the existing `acceptance_invariants`
   coercion) and surfaced in the reservoir projection entry. Absent → empty/`null` (back-compat).
2. **Auditor prompt + output** — `buildXfAuditorPrompt.mjs` includes `operation_class` in the reservoir
   block and the per-verdict output schema; `xfAuditTransformer.validateAuditShape` tolerates/validates
   it on APPLIED verdicts (does not break existing fixtures).
3. **`invariants.json` emission** — a pure builder takes the reconciled `xf_audit.json` (post-Phase-5b)
   + the reservoir, **filters to APPLIED-only** (ALREADY_COVERED / SKIPPED / OVERRIDDEN_BY_REVIEW
   excluded), mints `inv_id = sha1(pattern_id + ':' + invariant_index)` per `acceptance_invariant`, and
   emits records `{inv_id, pattern_id, invariant_index, invariant_text, operation_class, priority_hint,
   source_article}`. Wired into the Phase-4.5/5b orchestrator to write `<runDir>/invariants.json`.
   No `invariants.json` / empty APPLIED set → emit an empty file + report (degradation explicit).

### B. qa-browser-test side — bind + runtime-gate + verify
4. **Operation-class derivation from the matrix** — a pure function maps a scenario's matrix
   `operation` (e.g. `"Copy To"`, `"Duplicate"`, `"Move"`) to an `operation_class` slug, so scenarios
   and article invariants join on the same key.
5. **Invariant binder** — a pure function loads `invariants.json`, filters by the scenario's
   `operation_class`, and attaches the matched invariants to the scenario. Unbound invariants are
   carried as **intent-only** (reported, never asserted).
6. **Runtime predicates** — a pure evaluator computes the gate predicate from executor-observed runtime
   facts (e.g. `{co_copied, group_vs_lone}`); the assertion is **enabled only when the predicate
   holds**. The lone-selector "born un-targeted" case (`relocation.md`) must evaluate to "do not assert"
   (→ no false defect).
7. **Executor assertion block** — a pure renderer injects the bound invariants + their runtime gates
   into the executor prompt (after the C2 probes), instructing: compute the runtime predicate → if it
   holds, verify the invariant → on violation, capture a product-defect candidate carrying `inv_id`.
8. **`product_defect` schema extension** — add optional `inv_id`, `lane`, `generation`, `confidence`,
   `intermittent`, `redaction_applied` (design §6.6). `defectFingerprint.computeFingerprint` already
   accepts `invId` (slot exists) — populate it for C1 defects so the fingerprint includes the minted id.
9. **`relocation.md` reframe** — update `skills/strategy-test/domain-skills/library/selector-catalog/
   relocation.md` so the lone-selector "born un-targeted on New Page/Chapter/Panel" rule is explicitly
   framed as the **runtime exception the C1 gate must not flag** (documents *why* `co_copied=false &&
   lone` is intended, not a defect). Documentation change; cite the invariant + predicate.

### C. Tests (strict TDD)
10. Unit tests with **real values** (no mocks for pure logic): `operation_class` projection parsing;
    inv_id minting determinism + stability across re-runs (hash over frontmatter, not filled text);
    APPLIED-only filtering (ALREADY_COVERED/SKIPPED excluded); matrix→operation_class derivation; binder
    join by operation_class; runtime-predicate gate truth table **including the lone-selector control →
    no assertion**; product_defect schema accepts the new optional fields + fingerprint includes inv_id;
    assertion-block renderer keyword assertions. Subprocess smoke for any new CLI entry. Full vitest
    suite stays green.

## Constraints

- **APPLIED-only + two-stage** is the false-positive firewall (design §10): the lone-selector control
  must NOT flag. A test must assert this directly.
- **inv_id stability**: hash over the **article** frontmatter (`pattern_id` + `invariant_index`), never
  per-run filled text — the defect fingerprint must be reproducible across runs.
- **Unbound ≠ FAIL**: an invariant that doesn't bind (no operation_class match post-planner) degrades
  to intent-only + report; only a *bound + runtime-gated + violated* invariant FAILs.
- Cross-skill blast radius is real (QPO + strategy-knowledge + qa-browser-test + strategy-test doc +
  the XF article). Keep each change additive + back-compatible; existing QPO fixtures must not break.
- Pure logic vs effect separation; v20-safe APIs.

## Out of scope (this item)

- Live execution / actual recall measurement (Plan D + live env).
- Persistence probe (001) and issue-filing (003) — though 003 consumes this item's `product_defect`
  schema additions, so this item lands first.
