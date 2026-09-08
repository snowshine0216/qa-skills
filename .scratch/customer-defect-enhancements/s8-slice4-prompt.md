# Slice 4 — shadow migration, cutover, rollback

Repo: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s8`
You are an implementer. TDD. Do not commit. Do not bump VERSION/CHANGELOG. Do not touch `docs/handoffs/evidence/qpo-clarification/`. Do not start a production refresh or live Jira. Do not write under the production Trends campaign root except the E2 path below. Do not edit `static/`. Do not edit prevention/http/export/projection modules owned by slice 1.

Read first:
- `.scratch/customer-defect-enhancements/s8-contract.md` §8 and versions/vocabularies
- `docs/agents/skill-layout.md`
- `scripts/lib/series/calendarMigration.mjs` and `calendarPolicy.mjs`
- `scripts/lib/refresh/pointer.mjs`
- `scripts/cli.mjs` and `scripts/test/runtime/cli.test.mjs`
- `docs/design/customer-defect-trends/structured-layout.md`

Create under `skills/customer-defect-trends/scripts/lib/migration/`:
- `schema.mjs`, `paths.mjs`, `provenance.mjs`, `axes.mjs`, `attribute.mjs`, `events.mjs`, `shadow.mjs`, `cutover.mjs`, `rollback.mjs`, `report.mjs`

Mirrored tests under `scripts/test/migration/`. Combine tiny path assertions into `paths` or `events` tests. Add fixtures under `scripts/test/migration/fixtures/` if useful.

Extend:
- `scripts/cli.mjs` — verbs `shadow-migrate`, `cutover`, `rollback`; parse `--baseline-dir`, `--from`, `--to`. If `cli.mjs` would exceed 200 lines, extract `scripts/lib/runtime/cliDispatch.mjs` (entrypoint stays a thin parse/dispatch). Update `scripts/test/runtime/cli.test.mjs`.
- `docs/design/customer-defect-trends/structured-layout.md` — add `migration/` domain only (do not rewrite unrelated trees).

Reuse `diffCalendarPolicies`, `CURRENT_CALENDAR_POLICY`, `writeCurrent`/`readCurrent`, `writeJsonAtomic`, `digestOf` for **new** event bodies only. Never backfill legacy evidence hashes.

## provenance

`classifyLegacyProvenance` / `importLegacyField` exactly as the contract. Tests:

- acceptedAt → `legacy-accepted`; draft without acceptedAt → `legacy-draft`; neither → `unknown-origin`
- imported field has `confidence: null`, `reviewer: null`, `planVersion: null`, `evidenceDigest: null` even when the caller passes invented ones
- do not mutate input

## axes + attribute

Five axes as the contract. Tests:

- population added/removed/unchanged keys
- calendar policy change is attributed `policy-change` (use same-month vs shifted via `diffCalendarPolicies`); assignment buckets unchanged when only the generated parser changes (CAL-03 spirit: planted July assignment stays July)
- timing: firstToDoneAt change on a key is listed; nLeadTimeMeasured/nMissingDuration/nInvalidDuration present
- classification: conflicted/proposed counts move without inventing reviewers
- source-completeness: truncated/unknown vs complete
- every non-empty difference has exactly one `CHANGE_ATTRIBUTION`
- REF-05 spirit: dropped key is membership-change on population, historical bundle still readable on baseline

## shadow / cutover / rollback

- `runShadow` never writes into `baselineRoot` (assert mtime/contents of a sentinel file in baseline)
- writes report JSON under shadowRoot
- `cutover` updates CURRENT to `toSnapshotId` when that snapshot dir exists; refuses missing snapshot; appends event; does not set any auto-accept flag; overlay-accepts.jsonl and reviews/events.jsonl unchanged
- `rollback` restores CURRENT to `toSnapshotId`; appends `action: 'rollback'`; preserves those jsonl files byte-for-byte
- REF-09 spirit: a failed cutover (missing target) leaves CURRENT on fromSnapshotId
- REF-12 spirit: cutover does not need to take refresh.lock, but must not rewrite review events

CLI tests: usage lists the three verbs; `shadow-migrate --baseline-dir A --output-dir B` calls through (inject temp dirs + fixture bundles; do not hit production).

## E2

After tests pass, generate by **calling** the real functions on fixtures:

`/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/verification/enhancements/s8/migration-audit.md`

Create parent dirs as needed. The markdown must make visible: five-axis before/after; every difference attributed; legacy accepted/draft/unknown-origin without fabricated hashes/reviewers; cutover pointer change; rollback restoring the previous CURRENT; automation/auto-accept not enabled.

## Verify

```bash
npx vitest run \
  skills/customer-defect-trends/scripts/test/migration \
  skills/customer-defect-trends/scripts/test/runtime/cli.test.mjs
```

Must exit 0. Modules < 200 lines. Functions < 50.

When done, print: files created/changed, command output summary, E2 path, any deviation from the contract.
