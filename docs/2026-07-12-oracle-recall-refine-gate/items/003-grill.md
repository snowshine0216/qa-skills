Verdict: PASS

Subagent: opus

Questions resolved: 8 (see `items/003-spec.md` → `## Resolved decisions` for the full Q&A with rationale)

## Grill scope

Hardened `items/003-spec.md` (the `Iterates:` dimension-declaration grammar chain, 17 ACs) against
the project's domain model and the real code at HEAD before the plan phase reads it. Origin §10
decisions (grammar shape, path rule, enumerate-vs-iterate guard) were treated as SETTLED and not
reopened; the grill verified the spec honors them rather than diverging.

## Byte-for-byte grammar check (load-bearing)

The spec's `Iterates:` grammar is **byte-identical** to the already-merged rubric v3 rule 3
(`benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md` line 51). Verified by hexdump — all
three spec occurrences and the rubric render the same bytes:

    2d 20 49 74 65 72 61 74 65 73 3a 20 3c 64 69 6d 65 6e 73 69 6f 6e 2d 69 64 3e
    20 3d 20 3c 76 61 6c 75 65 3e 3b 20 3c 76 61 6c 75 65 3e 3b 20 e2 80 a6

= `- Iterates: <dimension-id> = <value>; <value>; ` + U+2026 (`e2 80 a6`). The origin design §4
(line 166) matches too. A mismatch between what the drafter/parser produces and what the judge
credits would silently break the recall-credit loop; it does not exist. This is the sole condition
under which the verdict would have been FAIL.

## §10 contradiction check

**None.** Grammar shape = byte-match confirmed; path rule = item 002's rubric rule 2, untouched
here; enumerate-vs-iterate guard = AC 15 is exactly the §10 "drafter judgment + one phase-5a
reviewer rubric check line." All three settled rows honored.

## Spec refined

`## Resolved decisions` appended to `items/003-spec.md`. **No strike-throughs** — every code
cross-reference in the spec's "Background — the exact code today" was verified accurate against
HEAD (`parseQaPlan.mjs`, `spineCoverageValidator.mjs`, `runPhase.mjs`, `runPhase2_5.mjs`,
`refine.mjs`, `phase4a.mjs`, `phase4b.mjs` — all line numbers correct), so nothing in the spec was
wrong to correct.

## Docs touched (git blob SHAs)

| Doc | Change | Blob SHA |
|---|---|---|
| `docs/adr/0018-declared-dimension-iteration-is-credited-coverage.md` | new ADR (three-of-three bar cleared) | `4fd2c73a96096061d5372cccb2019ba80a8d3c0b` |
| `CONTEXT.md` | +5 glossary terms (`### Dimension iteration (Iterates grammar)`), extended "Coverage spine" validator sentence | `68b0a67b0164fa1bece8cd48254b862802d7a40b` |
| `docs/2026-07-12-oracle-recall-refine-gate/items/003-spec.md` | `## Resolved decisions` appended | `a08a9af0fa7509f1b78febeded45051018901692` |

(SHAs are pre-commit blob hashes of the files committed together in `grill(003): refine spec + sync docs`.)

`references/phase4a-contract.md` (AC 8) and `references/review-rubric-phase6.md` (AC 16) remain
implementation deliverables authored during plan/implement — out of scope for this doc-sync grill.
