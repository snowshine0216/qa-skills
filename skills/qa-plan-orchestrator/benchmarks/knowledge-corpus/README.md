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
