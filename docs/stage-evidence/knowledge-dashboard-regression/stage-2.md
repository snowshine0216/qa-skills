# Stage 2 Evidence — All-Release Discovery and Target Expansion

**Status:** Post-merge evidence captured
**Base SHA:** `c4712bf32dbfde02a07599dff752d1127a81cb0f`
**Branch:** `codex/knowledge-dashboard-regression-s2`
**Branch head at evidence capture:** `474a0cc7bb0205ae1ae63d44693314f73670286b`
**Fetched merge SHA:** `e1413d8ef53f19d26428bc3c110c9b718341eb2b`
**URL:** `http://127.0.0.1:4319/`
**Tracked manifest:** this file (`docs/stage-evidence/knowledge-dashboard-regression/stage-2.md`)

## Covered regression behavior

- Release-folder titles normalize to stable release keys, and ordinary root children are ignored.
- Matching folders that collide after normalization fail closed with canonical page IDs and titles.
- Every configured source root contributes release targets to an all-source run.
- Live adapters enumerate all paginated root children while preserving exact explicit-release reads.
- Discovery errors retain typed diagnostics and prevent creation of a partial parent run.
- All-source sync freezes deterministic child targets before execution; later discovery changes cannot mutate the active scope.
- Explicit `release: "26.08"` remains a one-target operation.
- Child targets carry distinct source/release keys so retries and output partitions cannot alias releases.

## Automated verification

| Command | Exit | Output |
|---|---:|---|
| `npx vitest run skills/strategy-knowledge/scripts/test/confluence-sync/releaseDiscovery.test.mjs skills/strategy-knowledge/scripts/test/confluence-sync/sourceAdapters.test.mjs tools/knowledge-dashboard/test/syncRunRegistry.test.mjs tools/knowledge-dashboard/test/syncRunAdapter.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | 0 | `8 files passed; 77 tests passed` |
| `npx vitest run --maxWorkers=1 --reporter=dot` | 0 | `1,584 files passed, 1 skipped; 18,791 tests passed, 12 skipped` |
| `npm run test:isolation` | 0 | `12 suites green against a poisoned, output-free test root` |
| `npm run test:bash` | 0 | `153 passed, 0 failed` |
| `npm run test:bash:cleanup` | 0 | `13 passed, 0 failed` |
| `git diff --check` | 0 | no output |

The full Vitest run emitted existing fixture warnings and expected OIDC-login notices; no test failed.

## Browser/API evidence

Stage 2 is an adapter and orchestration contract stage. No new curated screenshot or API capture was produced before the Stage 3 storage/readers and Stage 4 browser regression stages. The Stage 4 manifest will record the end-to-end all-release API and headed-browser evidence.

## Final evidence files and SHA-256

No Stage 2 screenshot or API-capture files exist; therefore this stage has no SHA-256 rows in this section.
