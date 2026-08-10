# Task 1.4 report — Rebuild revised source projections

## Implementation

- Added pure source-generation reduction that detects schema-v1 and BCEN/BHDE historical artifacts only by safe metadata, then re-ingests fixture Jira bundles through the reviewed v2 adapter.
- Rebuilds sanitized source records, lifecycle inputs, projections, cursor baselines, reconciliation state, deterministic hashes/high-water marks, and a rebuild report. Journals are retained as append-only root artifacts.
- Added atomic publication: files are written to a unique candidate, then a complete immutable generation and finally the manifest are each atomically renamed. A pre-rename crash leaves the old manifest intact.
- Added the `rebuild-source --from-policy customer-defect-source-v1 --to-policy customer-defect-source-v2 --fixture <path> --output-dir <dir>` fixture command. Fixture A3 prints the required zero excluded/replay counts.

## Files

- `skills/customer-defect-triage/scripts/lib/source-rebuild.mjs`
- `skills/customer-defect-triage/scripts/lib/source-publication.mjs`
- `skills/customer-defect-triage/scripts/lib/command-registry.mjs`
- `skills/customer-defect-triage/scripts/cli.mjs`
- `skills/customer-defect-triage/scripts/test/source-rebuild.test.mjs`
- `skills/customer-defect-triage/scripts/test/source-publication.test.mjs`
- `skills/customer-defect-triage/scripts/test/fixtures/source-rebuild-a3.json`

## RED evidence

```sh
npx vitest run skills/customer-defect-triage/scripts/test/source-rebuild.test.mjs skills/customer-defect-triage/scripts/test/source-publication.test.mjs
```

Before implementation: exit 1; both suites failed at import time because `source-rebuild.mjs` and `source-publication.mjs` did not exist.

## GREEN evidence

```sh
npx vitest run skills/customer-defect-triage/scripts/test/source-rebuild.test.mjs skills/customer-defect-triage/scripts/test/source-publication.test.mjs skills/customer-defect-triage/scripts/test/cli.test.mjs
npm test
bash skills/customer-defect-triage/scripts/run.sh rebuild-source --from-policy customer-defect-source-v1 --to-policy customer-defect-source-v2 --fixture skills/customer-defect-triage/scripts/test/fixtures/source-rebuild-a3.json --output-dir <temporary-directory>
git diff --check
```

- Focused tests: 3 files / 16 tests passed.
- `npm test`: exited 0.
- Fixture A3 output: `excludedProjectRecordCount: 0` and `replayMismatchCount: 0`; repeated invocation retained the same manifest SHA-256.
- `git diff --check`: clean.

## Self-review

- v1 records are not normalized or copied; only their schema/key metadata contributes to detection counts. Generated records all travel through `normalizeSourceRecordV2` and unsafe issue keys fail before path construction.
- Publication validates required rebuilt artifacts before it writes a manifest; a unique candidate and manifest rename are the only publication transitions. Existing generations are verified, never overwritten.
- Rebuild uses the v2 allowlist/quarantine boundary, preserves journal bytes or an append-only validated suffix, and derives journal high-water counts from retained bytes. Replay compares the expected artifacts with the active generation and records corruption as a mismatch.
- The report stores only versions, counts, hashes, and high-water marks; no raw Jira/customer text, credentials, ServiceNow values, or model reasoning enters generated artifacts.
- This task does not add live reconciliation, approvals, or gate rendering.

## Concerns

None.

## Fix Round 1

### Implementation

- Journals now accept only non-empty JSONL records with the bounded `event`, `issueKey`, `sourceRevision`, and `checksum` fields. Existing retained bytes are validated and left unchanged; only a validated suffix is appended through `appendFile`.
- Candidate publication now verifies the complete staged filesystem tree and every expected byte before generation rename. Any pre-existing generation path is verified as complete and identical or rejected without replacement.

### Covering files

- `skills/customer-defect-triage/scripts/test/source-rebuild.test.mjs`
- `skills/customer-defect-triage/scripts/test/source-publication.test.mjs`

### RED evidence

```sh
npx vitest run skills/customer-defect-triage/scripts/test/source-rebuild.test.mjs skills/customer-defect-triage/scripts/test/source-publication.test.mjs
```

Result before the fix: 2 files failed; 7 tests failed. Failures showed suffix-only overwrite (`A\n` lost), acceptance of malformed/raw/sensitive JSONL, missing staged-byte validation, and replacement of an incomplete generation.

### GREEN evidence

```sh
npx vitest run skills/customer-defect-triage/scripts/test/source-rebuild.test.mjs skills/customer-defect-triage/scripts/test/source-publication.test.mjs skills/customer-defect-triage/scripts/test/cli.test.mjs
bash skills/customer-defect-triage/scripts/run.sh rebuild-source --from-policy customer-defect-source-v1 --to-policy customer-defect-source-v2 --fixture skills/customer-defect-triage/scripts/test/fixtures/source-rebuild-a3.json --output-dir <temporary-directory>
git diff --check
```

Result: 3 files / 24 tests passed. Fixture A3 printed `excludedProjectRecordCount: 0` and `replayMismatchCount: 0`; output contains `result.json`. Diff check was clean.

### Concerns

None.
