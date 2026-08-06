# Knowledge Dashboard Regression Recovery Specification

**Date:** 2026-08-06  
**Status:** Approved for implementation  
**Target:** `tools/knowledge-dashboard` and `skills/strategy-knowledge`

## Goal

Recover the Knowledge Ops dashboard from the current regression while preserving the existing governance boundaries:

1. Home must render the existing knowledge articles even when optional evaluation history is corrupt.
2. Default sync must fetch every release folder beneath every configured Confluence root.
3. Explicit single-release sync, including `26.08`, must remain available for targeted recovery.
4. The existing Glossary tab must be visible and fully functional again.
5. Stage 5 and its handoff must be reconciled with the already-merged code and rechecked with fresh evidence.

## Evidence and current causes

- `GET /api/artifacts` returns the existing inventory, but Home is blank because `GET /api/evaluation-promotions` returns HTTP 500 and `static/app.js` treats that optional load as fatal through `Promise.all`.
- The promotion reader correctly rejects historical packets whose digest does not match the packet. The fix is to isolate that failure from inventory loading, not to rewrite or delete historical evidence.
- The configured source has `pilot_release: "26.08"`. The all-source run builder turns each configured source into one child target using that pilot release, so the current default run cannot discover older or newer folders.
- The live source adapter and discovery pipeline are release-scoped. The safest expansion is to discover all release folders, freeze one child target per `(source_id, release)`, and reuse the existing release-scoped pipeline.
- `renderGovernance.js`, `api.js`, and `governanceController.js` still contain Glossary behavior, but `viewState.js` and `render.js` no longer register the `glossary` destination.
- The current handoff describes Stage 5 as pending even though the branch already contains the merged Stage 5 PR. The handoff must be updated from evidence, not marked complete by assumption.

## Product behavior

### Home startup

The dashboard startup flow separates required inventory data from optional diagnostics. Inventory, releases, summary, and core run data must render when the evaluation-promotion endpoint fails. The UI shows a non-blocking warning identifying the unavailable evaluation-history diagnostic and offers retry. It does not claim that evaluation history is healthy.

The required inventory reader is isolated from ancillary release and summary readers as well. A malformed ancillary partition produces a degraded-data diagnostic; it must not replace the available inventory with a fatal blank screen. The warning identifies which data is unavailable and whether the displayed count is complete or degraded.

The backend remains fail-closed for invalid historical promotion packets. No historical packet is migrated, deleted, or rewritten as part of this recovery.

### Glossary

Glossary is a first-class navigation destination alongside the current workflow destinations. Its existing renderer, state, API, preview, save, and archive actions remain the source of behavior. The route registry, navigation labels, and route validation must all include `glossary`.

Every navigation destination must have a renderer. Unsupported route actions must produce an explicit diagnostic rather than silently falling back to Inventory.

### All-release Confluence sync

For the default all-source operation:

1. Read every configured source root.
2. Discover every direct child that matches the configured release-folder convention.
3. Sort release targets deterministically by source ID and normalized release key.
4. Freeze the target list into the parent run before processing starts.
5. Execute the existing release-scoped page discovery, download, corpus build, and staging flow once per target.
6. Aggregate child status, counts, errors, and manifests into the parent run.

Discovery is fail-closed for the all-release operation: an inaccessible root, pagination failure, malformed release-folder response, or release-key collision fails discovery with a typed diagnostic and does not start a partial-success parent run. The diagnostic records the source root and remote operation. A later retry performs a fresh discovery.

The release folder itself remains scope metadata. Its child pages continue to be the knowledge-page inputs, preserving current release-scoped semantics.

An explicit release request continues to execute exactly one `(source_id, release)` target and may be used for retries, recovery, and tests. `pilot_release` may remain as configuration metadata for compatibility, but it must not constrain default all-release discovery.

The parent scope is immutable after run creation. If discovery changes while a run is active, the active run still reports and processes the frozen set; a later run discovers the new set.

Each child has the stable logical identity `(parent_run_id, source_id, release)`, persisted as `target_key: "<source_id>::<release>"`. The filesystem-safe child directory is derived from that key and the parent run ID. Retries reuse the same target key and create a new attempt rather than overwriting a different release.

Release-folder normalization never silently merges different Confluence pages. If two matching folders normalize to the same release key but have different page IDs, discovery fails with `RELEASE_KEY_COLLISION` and lists both page IDs and titles.

### Storage and identity

New sync output is partitioned by source and release:

~~~text
<sync-output>/mirror/<source_id>/<release>/manifest.json
<sync-output>/staging/<source_id>/<release>/...
<sync-output>/inventory/<source_id>/<release>/...
~~~

The exact existing output-root convention remains unchanged; only the release partition is added where the current code would overwrite a single source manifest or shared release inventory. Existing legacy `26.08` paths remain readable through compatibility fallback. No destructive migration is required for this recovery.

Artifact and lineage aggregation is immutable at the record level and deterministic at the index level. A child run must not erase another release’s records. Existing article IDs and digests remain stable when a release is re-read.

Artifact, lineage, and staging indexes use a source/release-qualified identity when the same page or feature key occurs in multiple releases. A duplicate qualified identity with a different digest is retained as a conflict diagnostic rather than silently replacing the earlier record.

The canonical writer always writes the new partitioned path, including for explicit `26.08` recovery. Legacy paths are read only when the new partition directory does not exist at all. If a new partition exists but is incomplete or invalid, readers fail with a partial-write diagnostic and never fall back to legacy data.

### Stage 5 and handoff

The handoff records:

- the merged Stage 5 commit and PR;
- the fresh post-merge smoke commands and evidence;
- any still-open publication-transaction contract decision;
- the exact next action if that decision remains unresolved.

The recovery does not silently close the publication-transaction blocker. Stage 5 is considered rechecked only when the required automated checks and headed browser smoke evidence are present.

## Non-goals

- Automatically publishing Confluence content into the committed knowledge corpus.
- Rewriting, deleting, or migrating historical evaluation-promotion packets.
- Implementing a Golden Plan comparator.
- Changing retrieval ranking or evaluation scoring.
- Replacing the existing dashboard visual language.

## Architecture decision

Use an all-release parent run with release-scoped child runs. A single monolithic all-release manifest would require a larger rewrite of discovery, retries, storage, and compatibility. A dashboard-only fan-out would leave CLI and durable-run semantics inconsistent. Parent/child orchestration gives the default operation full coverage while retaining the proven release-level recovery boundary.

## Invariants

- Pure target expansion, release normalization, aggregation, and route validation functions have no I/O or mutation side effects.
- All filesystem writes are confined to the configured output root and use atomic replacement where the existing pipeline requires it.
- A failed optional diagnostic never prevents required inventory data from rendering.
- A default all-source run contains one child target for every discovered release folder under every configured source root.
- A single-release run contains exactly one requested target.
- Re-running one release cannot remove records from another release.
- Glossary state/API behavior remains digest-bound and append-only where the existing implementation requires it.
- Browser acceptance evidence is captured under `output/playwright/` and inspected before a stage is shipped.

## Acceptance criteria

1. With `/api/evaluation-promotions` returning 500, Home displays the existing articles and a non-blocking warning.
2. Glossary appears in navigation, survives a direct-link reload, lists the seeded terms, and retains preview/save/archive actions against the selected glossary state.
3. A fixture root with at least `26.07` and `26.08` produces two all-source child targets and two release-scoped results.
4. Every configured source root participates in all-source discovery.
5. `cmd-sync-confluence --release 26.08` and the underlying explicit-release API process only `26.08`.
6. Per-release output and aggregation preserve records across multiple releases.
7. Discovery fails closed for an inaccessible configured root, malformed folder response, or normalized-key collision.
8. The handoff contains tracked evidence metadata tied to the fetched merge commit and accurately identifies any remaining publication blocker.
9. Focused tests, repository tests, and headed Playwright checks pass.
