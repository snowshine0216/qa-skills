# BCIN-8337 recall residual — acceptance run 2026-07-15

**Verdict: recall residual remains OPEN.** Neither certification gate is met — deterministic
recall is 0.021 (gate ≥0.70) and the judge lane is **untrusted** (calibration replay agreement
0.75 < 0.90), so the trusted-combined gate cannot be evaluated. This is design branch outcome #3
(honest residual), recorded per plan Task 11.

- **Feature:** BCIN-8337 — Advanced Sort Editor, Column-Axis Metric Sort
- **Date:** 2026-07-15
- **Branch:** `fix/bcin8337-capmatrix-regression-acceptance`
- **Run dir:** `output/qa-plan-orchestrator/BCIN-8337-acceptance-20260715/`
- **Bundle version:** 3 · **Rubric version:** v3
- **Requested judge model:** `claude-opus-4-8`
- **Prerequisite:** article regression repaired first (PR #336) — phase 2.5 for BCIN-8337 hard-crashed
  until the machine-liftable `## Capability matrix` block was restored.

## 1. Raw recall over 96 golden leaves

| Leg | Value | Gate | Met? |
|-----|-------|------|------|
| Deterministic | **2 / 96 = 0.021** | ≥ 0.70 | ❌ |
| Judge (residual) | not computed | — | — |
| Combined | not computed (judge untrusted) | ≥ 0.70 (trusted) | ❌ |

- **Denominator is always 96.** Deterministic credit came entirely from two header-evidence links
  (`header-ux-evidence` → Figma design frame; `header-design-doc-evidence` → the Advanced Sort design
  doc). Zero credit from declaration (`Iterates:`) lines — the scored plan carries **no `Iterates:`
  declarations** (`iterates_lines_seen: 0`); it predates the structural-coverage/exhaustive-draft
  pipeline (authored 2026-07-12).
- The judge recall leg was deliberately **not dispatched**: the calibration gate (below) already
  proved the judge lane untrusted, so a residual judge grade over the 94 residual leaves would carry
  no certification weight and — scored against this old-format plan — no diagnostic weight either.

## 2. Trusted-recall decision path

1. Deterministic recall 0.021 < 0.70 → deterministic gate fails.
2. Judge trust required for the combined gate. Calibration replay agreement = **0.75** (minimum of
   three trials) < 0.90 → **judge lane untrusted** (`replay_trusted: false`).
3. Combined gate therefore cannot pass. → **residual OPEN.**

## 3. Three-trial calibration (Task 8)

Six real judge requests dispatched (3 trials × {feature, rule3}) via the Claude Code Agent tool
(`general-purpose`, opus), each grading a **frozen** plan snapshot against the pinned labels —
article-independent.

| Trial | Agreement |
|-------|-----------|
| 1 | 0.7917 |
| 2 | 0.7500 |
| 3 | 0.8333 |
| **Aggregate (min)** | **0.75** |

- `replay_trusted: false` (threshold 0.90) · `policy_version: three-trial-all-pass-v1`
- `contract_valid: true`, `contract_errors: []` — all six requests share one canonical execution
  identity and the dispatch receipt validates against the exact manifest bytes.
- `recall_execution_matches: null` — the main recall was not dispatched, so combined-identity binding
  is undetermined (moot: the replay is already untrusted).

### Diagnostic (24 labeled leaves)

| Classification | Count |
|----------------|-------|
| agreement | 18 |
| model_variance (judge unstable across identical-prompt trials) | 3 |
| stable_semantic_disagreement (judge consistently disagrees with the label) | 3 |
| omitted_verdict | 0 |
| malformed_verdict | 0 |
| missing_covered_evidence | 0 |

The judge marked 5 / 6 / 4 covered on the 19-leaf feature set across the three identical-prompt
trials — the source of the `model_variance`. The three `stable_semantic_disagreement` leaves are
degenerate-axis "disabled, no available selection" states the labels credit (from the snapshot's
empty-context / crash-guard scenarios) but the judge consistently scored `missed`.

### Calibration branch taken

**Non-mechanical (model/semantic) calibration failure** — plan Task 8, branch 3. The harness is
clean (`contract_valid: true`; zero omitted/malformed/missing-evidence). This is **not** a mechanical
harness defect, so **no policy or fixture change was made**; judge certification is recorded as
**blocked**, and the deterministic path continues unchanged. Any judge-trust remediation requires a
new approved design/ADR (rubric or judge-model work), not an in-cycle fix.

## 4. Contract identity

- `contract_sha256`: `14d6fd5d46c3c3bec876336bd7851d7cd5d50427057b1fe62fd95013c1fe2b88`
- provider_route: `anthropic/claude-code-agent`
- resolved_model_id: `claude-opus-4-8`
- inference_settings: `{ "temperature": 0 }` — attestation caveat: temperature 0 was **prompt-
  instructed**; the Claude Code Agent tool does not expose API-level temperature control, so the
  attested value is best-effort, not API-enforced. The observed cross-trial `model_variance` is
  consistent with non-zero effective sampling.

## 5. Diagnostic scalars

- Duplicate rate: not computed (judge recall not dispatched); calibration `dup_pairs` empty.
- Scenario count: 58 · Bytes: 49,866 (diagnostic only — size never justifies coverage removal).
- Provisional / Figma state: Figma frame capture unavailable (no Chrome remote-debug port) — known
  gap carried from the plan; the design-frame gesture remains unverified.

## 6. Coverage rounds

**No ledger-tracked coverage round was opened.** The mechanical object-type per-axis fix
(`metric-data-type` → `-rows`/`-columns`, `axes: rows|columns`) landed as part of the article
regression repair (PR #336), outside the round-ledger mechanism. The systematic source-expansion
audit (plan Task 9 "systematic round-1 audit" — Sort Rows/Columns, hierarchical/subtotal, Xfunc,
i18n, Library/BI-Web modern grid, iOS, Workstation) was **not** run. Both coverage slots remain
unconsumed.

## 7. Open residual — paths to close

The residual is OPEN and is **not** reported as complete. Two independent paths could close it; both
are follow-up work, not part of this run:

1. **Deterministic path (viable without the judge).** Regenerate a fresh BCIN-8337 plan through the
   exhaustive-draft pipeline (`FQPO_EXHAUSTIVE_DRAFT=1`) so it emits `Iterates:` declarations over the
   golden's 36 repeated-branch dimension groups, then re-score. Deterministic ≥ 0.70 certifies
   regardless of judge trust. This is a full multi-phase orchestrator run.
2. **Trusted-combined path (blocked).** Recalibrate the judge (rubric sharpening and/or a different
   judge model/settings) so all three trials reach ≥ 0.90 on the frozen sets, under a new approved
   design/ADR. Only then does the combined gate become available.

## 8. Artifact digests (SHA-256)

| Artifact | SHA-256 |
|----------|---------|
| golden `BCIN-8337.xmind` | `25868a310de653e430063f347682e38e9b0ffe665c17a2b631ecba6d6124da6a` |
| plan snapshot `BCIN-8337.plan-snapshot.md` | `f8aadcced09a7edc3fbb08758bfaa84712906a754d63883d539c32eb88132e55` |
| calibration set `BCIN-8337.calibration.json` | `29beb4b3781f087fba6c647b76b0cf956e924627ab360578c60b6a68a22b86d1` |
| calibration replay manifest | `ff3483ce8cb449ae7681803bb867f9c0f79618f00e5004232dc16a07258b6356` |
| recall manifest | `e49af79befa5ef2f66ee5d1efd4b682f9493bbebeb6b4ea092d2d9478ea2da4f` |
| dispatch receipt | `a042cb06dffad3e60fa3df925c8ef2067d75b9ac8a82eb6ec913c43da4ccdcd2` |
| calibration diagnostic | `af6db6ee08727a1f0913568cbe3f4a597f59bc1690989c8854889f867c6035a2` |
| score bundle `golden_oracle_BCIN-8337.json` | `3366bec0d5b609d96b0210235bb98d1aeb62a7f1ec4cbde45869baca90d8efaa` |
| scored plan (phase6 draft) | `e9502be6a131609987ad38c64bb3e44e1da6e02a109d393e448977ec2ac07ade` |

## 9. Provenance / reproduction

```
# Pass 1 (writes manifests + pending bundle), then dispatch 6 judges + write receipt, then Pass 2:
LLM_GRADER_BRIDGE=manifest GOLDEN_ORACLE_JUDGE_MODEL=claude-opus-4-8 \
  node benchmarks/qa-plan-v2/run-eval.mjs --golden-oracle BCIN-8337 \
  --run-dir output/qa-plan-orchestrator/BCIN-8337-acceptance-20260715
```

The six judge tasks were rendered by `buildCalibrationReplayManifest` (rubric v3 over the frozen
snapshots); each `general-purpose` opus subagent wrote a strict `per_leaf` verdict JSON; the
dispatch receipt was authored post-dispatch (schema_version 1, manifest_sha256 over the exact
manifest bytes, one identical execution-identity row per request).
