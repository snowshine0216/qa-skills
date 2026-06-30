# Re-verification report is built independently of the dormant product-defect store

`qa-browser-test` gains a **re-verification report** (`reverification_report.md`) plus its
deterministic **join sidecar** (`reverification_data.json`): a per-scenario, re-checkable
surface for every failed/blocked scenario, built purely by joining on-disk run artifacts
(`test_progress.md` step text + `scenarios/<id>/result.json` `errors[]`/`observations[]` +
`objects_to_create.json` + screenshots) and synthesized by a new `qa-repro-reporter` agent.
It is deliberately built **independently** of the skill's existing product-defect subsystem,
even though that subsystem already models "observed vs expected."

## The situation: a complete but unproduced defect subsystem

The skill ships a full product-defect pipeline that **nothing populates**:

- `productDefect.mjs` — a record schema with `observed`, `expected`, `evidence`, `severity`,
  `title`, `scenario_id`, and a `fingerprint`.
- `defectFingerprint.mjs` (`computeFingerprint`) + `defectTriage.mjs`
  (`dedupeDefectsByFingerprint`, severity gating) — a real defect identity + clustering key.
- `productDefectStore.mjs` (`appendDefect`/`readDefects`) over `product_defects.jsonl`.
- `githubIssuesStage.mjs` — reads `product_defects.jsonl` → writes
  `product_defects_triage.json` → files GitHub issues.

No code calls `appendDefect`; `product_defects.jsonl` is absent from real runs (e.g.
BCIN-8099); and `final_report.md` builds its failures from `result.json` `errors[]`, not from
defects. The producer side was never wired.

## Why independent (not revive the store)

Reviving the dormant store as the backbone of the re-verification report was considered and
rejected for this change:

- **It needs data `result.json` does not carry.** A valid product-defect record requires
  `fingerprint`/`signal`/`severity` (and a clean `observed`/`expected` split). `result.json`
  carries `errors[]` (`component`, `code`, `detail`, `message`, `screenshot`) and free-text
  `observations[]` — no `signal`, no severity. Synthesizing records would itself be an
  agent/heuristic step, i.e. new producer logic, not free reuse.
- **It cannot backfill.** A producer that runs during execution cannot regenerate reports for
  runs that already finished. Backfilling the existing BCIN-8099 output was an explicit
  requirement; an artifact-only builder satisfies it, a store-populating producer does not.
- **Scope.** The user-facing ask is a human re-verification report. Lighting up
  fingerprinting + triage + GitHub filing is a materially larger, separately-reviewable change
  with its own correctness surface (severity gating, dedupe, issue filing).

The re-verification report therefore reuses *cheap, applicable* pieces of the subsystem
(`redactEvidenceObject` for secret scrubbing; `errorCodes.mjs` to distinguish block vs product)
but keeps its own representation in the tested `reverification_data.json` sidecar, and reuses
`final_report.md`'s root-cause groupings for the cluster index rather than the fingerprint key.

## Consequences

- **Two "observed vs expected" representations coexist.** The active sidecar
  (`reverification_data.json`) and the dormant `productDefect.mjs` schema both describe failed
  behavior. This is the surprising part and is recorded here deliberately. They are not wired
  together; a future unification (a single producer feeding both the report and the
  triage/GitHub path) is left as follow-up work.
- **The report stays backfillable and decoupled.** It is a post-completion stage modeled on
  `suggestion_generation` (untracked, rebuilt unconditionally, terminating via the orchestrator
  output-file handshake) plus a standalone `--repro-report <ISSUE_KEY>` entrypoint. It never
  blocks run completion and has no hard dependency beyond the run-dir artifacts.
- **The GitHub-filing path remains dormant.** This change does not begin populating
  `product_defects.jsonl`; `github_issues` continues to read an empty store. Anyone wiring the
  producer later should decide then whether the sidecar becomes that producer or stays separate.
