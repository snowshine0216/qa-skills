# Item 004 — ship step-9 verdict BREAKS — findings routed to fix round 1

Source: /ship steps 8+9 (code review + silent-failure hunter + adversarial), 2026-07-13.
Orchestrator triage: fix 1–6; finding 7 accepted-by-design with documentation.

## Fix

1. **[P0, hunter, execution-verified] Duplicate-text golden leaves vanish from both credit and judge
   manifest** (unionCredits Set-dedup + filterResidual string-removal): the second occurrence counts
   in `total` but is credited nowhere and never judged → silent recall deflation; `leafCountMismatch`
   is written but nothing surfaces it. Fix: operate on leaf INDICES/multiset — each occurrence
   credited or judged independently; surface leafCountMismatch via console.error when true (should
   become structurally impossible). Test: duplicated-leaf fixture (1 dup, 1 match → 2 credited or
   1 credited + 1 judged; denominator intact).
2. **[P0, adversarial, execution-verified] Binding detection is immediate-parent-only** while the
   rubric claims depth-agnostic: "both attr and metric in col" nests identically-named one level
   under both Sort-Rows and Sort-Columns contexts → never flagged binding → a suffix-less
   `Iterates:` line credited all 6 leaves (real golden leaves 4-6/39-41) across both axes. Fix:
   compute binding over full normalized ancestor chains (segment is binding iff it occurs under ≥2
   distinct normalized ancestor contexts at ANY depth); binding refusal then applies per RD-Q8
   (refuses, never mints). Regression test: the exact leaves 4-6/39-41 synthetic declaration must
   be REFUSED (falls to judge).
3. **[P0, adversarial] Judge verdicts unvalidated against the residual manifest** → a stray verdict
   (e.g. the judge echoing the rubric's own Inputs example leaf "Sort Rows > metric data type >
   Integer") double-counts in combined. Fix: intersect judge verdicts with the residual actually
   sent; drop + record out-of-residual verdicts (count + names in the bundle, console.warn); no
   overlap possible with deterministic credits after intersection. Test: stray echo fixture.
4. **[P1, hunter] Malformed Iterates lines indistinguishable from none.** Fix: record
   `{iterates_lines_seen, parsed, rejected: [line…]}` in the bundle; console.warn on rejects.
   Test: near-miss line (missing `=`) appears in rejected, not silently dropped.
5. **[Note, hunter] Rubric-fill self-check.** After the 4 replaces, assert no `{{placeholder}}`
   remains in the filled rubric → throw with the placeholder name. Test.
6. **[Note, code review] Pinning test:** multi-form (binding, suffix-less) declaration is always
   refused and its 2 real leaves always fall to the judge — real-golden test naming leaves.

## Accepted by design (documented, no code change)

7. **[adversarial 1] "Gaming": declaration credit doesn't inspect steps.** Under ADR 0018's pinned
   grammar semantics an `Iterates:` line IS a per-value execution contract (executor-facing), so
   crediting the declaration matches the grammar's meaning; the judge-only path had the identical
   trust model for prose scenarios. Authoring-side bounds: 4c merges emit Iterates ONLY under the
   steps-identical rule (G2) with per-candidate audit; phase-6 per-value proof; 5a challenge.
   Operator decision D (deterministic pre-pass) is FIXED. Action: document this trust model +
   its bounds as an amendment paragraph in ADR 0022. (Scoring arbitrary third-party plans remains
   subject to the same honesty assumption as all self-reported scenario prose.)
