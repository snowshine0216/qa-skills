# Stage 1 adapter tree — BCFR-4963

Captured for /stage-done on 2026-08-17.

Temp path used: `/var/folders/q8/l671j9ws635cvgzy3svvtgmcx2crw6/T/qpo-v5-s1-stage-done-0EWMNT`

Command: `adaptReplaySourceRun({ caseId: 'BCFR-4963', repoRoot: <worktree>, outputRoot: <temp> })`

No `sources/` leftover under `source-run/`: yes. Extra materialized families (wiki JSON, xf_knowledge, frozen runtime) stayed on disk as allowed.

## `source-run/` listing

```
context/confluence.json
context/confluence_design_BCFR-4963.md
context/confluence_se/exported-body.md
context/deep_research_confluence_bcfr-4963_BCFR-4963.md
context/design_contracts_BCFR-4963.md
context/figma_metadata_BCFR-4963.md
context/frozen_evidence_runtime.json
context/github_diff_BCFR-4963.md
context/github_raw_diff_BCFR-4963/PR-12946.patch
context/github_raw_diff_BCFR-4963/PR-12990.patch
context/github_raw_diff_BCFR-4963/PR-13003.patch
context/github_raw_diff_BCFR-4963/PR-13095.patch
context/github_raw_diff_BCFR-4963/index.md
context/github_traceability_BCFR-4963.md
context/jira_issue_BCFR-4963.md
context/jira_related_issues_BCFR-4963.md
context/supplemental_research.json
context/supplemental_research/research-bodies/8b3ea2252980c44c5d9655889699678c6c73877c4cba9adfd26a9e1145f0e990.txt
context/wiki_knowledge.json
context/wiki_knowledge/research-bodies/4acaf56b1383eddbf0ae60790eaa45fb0d4b8e9a9bb29367eff55686a568d044.txt
context/wiki_knowledge/research-bodies/771b8076158b1ca638395da50bc709d7a3e4e7af0681a3f367c3e3382de14f51.txt
context/wiki_knowledge/research-bodies/7c26b27af19c0255c2b6da4c488bca9cfe388cfbbbd7ab5c7edc3f632673f1ad.txt
context/wiki_knowledge/research-bodies/8632b68d200822cedf55dd00dd450f9b19dbce3c60b354b3fdbdfad05b81db4f.txt
context/wiki_knowledge/research-bodies/b5a7b7d18c0d30dead17e4be60b73d42bd8d457056ad09b4cbb57f5d5b823d04.txt
context/wiki_knowledge_BCFR-4963.md
context/xf_knowledge.json
context/xf_knowledge_BCFR-4963.json
xf_audit.json
```

Matcher-visible six families: jira / confluence / github / figma / wiki / xf.

## `xf_audit.json`

```json
{
  "schema_version": 1,
  "feature_key": "BCFR-4963",
  "reservoir_size": 0,
  "verdicts": [],
  "reservoir_status": "empty"
}
```

## `context/figma_metadata_BCFR-4963.md`

```
# Figma Metadata: BCFR-4963

No approved Figma design exists for BCFR-4963.

```

No URL, no frame table, no DEFERRED-EVIDENCE.

## `source-run.receipt.json`

```json
{
  "feature_id": "BCFR-4963",
  "source_run_id": "source-run",
  "sha256": "21c84d0ff3cf1c3aa9dfe5ccbcdea98791ab8e1f6f2100eb84e5e5de44d94752"
}
```

Library return: `{"feature_id":"BCFR-4963","source_run_id":"source-run","sha256":"21c84d0ff3cf1c3aa9dfe5ccbcdea98791ab8e1f6f2100eb84e5e5de44d94752"}`
