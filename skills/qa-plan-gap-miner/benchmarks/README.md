# qa-plan-gap-miner — benchmarks

## Purpose

Hosts `(plan, defect_report, reviewed-and-promoted articles + one-line reviewer reason)` tuples per source spec §5.8 "Stage B byproduct" convention. Each tuple is a fixture for the qa-gap-analyzer subagent's gap-recall + over-generation eval.

## Layout

```
benchmarks/
└── fixtures/
    └── <KEY>/
        ├── plan.md
        ├── defects_report.md
        ├── expected_articles/
        │   └── xf_<pattern_id>.md
        └── reviewer_reasons.jsonl
```

One subdirectory per feature key. `reviewer_reasons.jsonl` holds one `{pattern_id, decision, reason}` line per Stage B promotion/edit/delete event.

## Authoring

**Do not author fixtures by hand.** Fixtures are produced by Stage B reviewer runs — see source design spec §7.2 ("Seed the reservoir from historical features"). The reviewer's promotion / edit / delete decision plus the one-line reason becomes the fixture ground truth.

## Target N

- **Stage A exit (this item, 003):** N = 0. Only the directory shape and this README exist.
- **Stage B exit:** N = 2. One complex feature + one different-domain feature (per source spec §7.2 selection heuristic).
- **Stage D (nice-to-have):** N = 3. Plus one negative-control simple feature.

## References

- Source design spec [§5.8 Test strategy](../../../docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#58-test-strategy)
- [ADR-0004](../../../docs/adr/0004-xf-article-lifecycle-and-dissent-feedback.md) — lifecycle drives the schema migrations these fixtures track
