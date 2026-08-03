# Knowledge corpus benchmark

This benchmark turns offline QA evidence into comparable current-format reference plans without silently promoting summaries into goldens.

Each case directory contains a digest-bound `source-manifest.json`, governance metadata in `case.json`, normalized terminal leaves plus one disposition per leaf in `coverage-obligations.json`, and a template-valid `reference-plan.md`. `corpus/` contains admitted cases; `candidates/` contains useful evidence that remains excluded from scoring until human leaf adjudication.

Source adapters support XMindMark outlines, current or legacy QA-plan Markdown, and explicitly bounded Confluence/knowledge-page sections. A case is admitted only when it is approved, temporally bounded, traceable to a source digest, has 100% terminal-leaf dispositions, and its reference plan conforms to the orchestrator template.

Build the tracked pilot artifacts after a source changes:

```bash
node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/build-pilot-corpus.mjs
```

Run the Stage 5 offline admission suite:

```bash
node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/run-suite.mjs \
  --suite admission --offline \
  --output output/verification/confluence-corpus/s5/admission
```

The initial approved pilot deliberately represents the evidence actually available in the repository: one XMindMark outline, two QA-plan Markdown artifacts, and two bounded knowledge-page sections. It must not be described as five original XMind files. Three additional artifacts remain candidates.

## Detailed offline evaluation

The committed Stage 6 fixtures pin source and knowledge snapshot IDs, an `as_of` cutoff, positive and negative labels, and case-specific gates. They cover all 14 Phase 0 cases, all 11 Phase 4.5 cases, and the five approved/three candidate golden cases from the implementation plan.

```bash
node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/run-suite.mjs \
  --suite all --offline \
  --output output/knowledge-corpus/all
```

Every retrieval case writes an eligibility/ranking trace. The full suite rejects any network attempt and runs labeled guard mutations. Baseline changes are separate from evaluation and require an exact digest-bound adjudication:

```bash
node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/update-baseline.mjs \
  --adjudication <approved-adjudication.json> \
  --input <candidate-baseline.json> \
  --output <baseline.json>
```

`--accept-all` is intentionally unsupported. Candidate goldens are reported as `CANDIDATE / UNSCORED`, never as passing goldens.

Baseline admission, reviewer evidence, update refusal rules, and rollback are
defined in [`references/baseline-governance.md`](references/baseline-governance.md).
