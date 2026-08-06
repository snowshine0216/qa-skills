# Stage 3 Evidence — Partitioned Storage and Aggregated Readers

**Status:** Post-merge evidence captured
**Base SHA:** `5f776a29192278eaa2af6ac865e2f9e74b3a6c16`
**Branch:** `codex/knowledge-dashboard-regression-s3`
**Branch head at evidence capture:** `5e7a226ede3db7ef066127d868ae87190cf39d91`
**Fetched merge SHA:** `4f9136c8b3fec3021266752fad97ed88b8c87aa3`
**URL:** `http://127.0.0.1:4319/`
**Tracked manifest:** this file (`docs/stage-evidence/knowledge-dashboard-regression/stage-3.md`)

## Covered regression behavior

- Mirror, manifest, inventory, lineage, staging, feedback, and release-index data are partitioned by source and release.
- Two releases cannot overwrite identical page or attachment IDs; new mirror and index identities include the release.
- Existing legacy source-corruption waivers continue to resolve against newly qualified attachment IDs through a deterministic alias.
- Incomplete partitions fail closed and do not fall through to legacy data.
- Dashboard release readers aggregate every discovered partition deterministically and retain legacy fallback only when a partition root is absent.
- Artifact listing, previews, references, and summary counts include partition-owned records without exposing internal filesystem roots.
- Release detail routes support `/api/releases/:sourceId/:release`; ambiguous release-only requests fail instead of selecting one source arbitrarily.

## Automated verification

| Command | Exit | Output |
|---|---:|---|
| `npx vitest run --maxWorkers=1 --reporter=dot skills/strategy-knowledge/scripts/test/confluence-sync/mirror.test.mjs skills/strategy-knowledge/scripts/test/confluence-sync/sync-lifecycle.test.mjs skills/strategy-knowledge/scripts/test/confluence-sync/syncCommand.test.mjs tools/knowledge-dashboard/test/readers.test.mjs tools/knowledge-dashboard/test/server.test.mjs tools/knowledge-dashboard/test/syncRunRegistry.test.mjs tools/knowledge-dashboard/test/syncRunAdapter.test.mjs` | 0 | `8 files passed; 79 tests passed` |
| `npx vitest run --maxWorkers=1 --reporter=verbose skills/strategy-knowledge/scripts/test/confluence-sync/xmindRecovery.test.mjs` | 0 | `1 file passed; 6 tests passed` |
| `npx vitest run --maxWorkers=1 --reporter=dot` — final rerun after legacy-waiver compatibility fix | 0 | `1,584 files passed, 1 skipped; 18,799 tests passed, 12 skipped` |
| `npm run test:isolation` | 0 | `12 suites green against a poisoned, output-free test root` |
| `npm run test:bash` | 0 | `153 passed, 0 failed` |
| `npm run test:bash:cleanup` | 0 | `13 passed, 0 failed` |
| `git diff --check` | 0 | no output |

The first full-suite attempt exposed the legacy-waiver compatibility gap (`xmindRecovery`: 1 failure); the follow-up added alias matching, the focused test passed, and the complete suite then passed with the totals above. Existing fixture/OIDC warnings remained non-fatal.

## Browser/API evidence

Stage 3 is a storage and reader contract stage. No new curated screenshot or API-capture files were produced before the Stage 4 end-to-end browser pass. Stage 4 will record fresh `/api/releases`, `/api/artifacts`, preview/reference, Home, Glossary, and sync-flow evidence.

## Final evidence files and SHA-256

No Stage 3 screenshot or API-capture files exist; therefore this section has no SHA-256 rows.
