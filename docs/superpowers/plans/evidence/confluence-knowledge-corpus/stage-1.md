# Stage 1 evidence — incremental Confluence source mirror

## Milestone

The configured `26.08` release is frozen into a deterministic inventory and
mirrored with immutable page/attachment provenance. Bounded workers, atomic
manifests, changed-only downloads, durable queue state, resume, retry, and
human/machine delta reports are implemented without accepting a root-page CLI
argument.

## Delivery

- Branch: `codex/confluence-knowledge-corpus-s1`
- PR: [#614](https://github.com/xuyin_mstr/qa-skills/pull/614)
- Target: `main`
- Version: `0.15.97.0`
- Final merge: `c5c610a94dfc0e70311a7491870b32025ac0900e` on 2026-08-03

## Live release inventory

- Source: `cqt-feature-qa`; configured root: `4895441192`; release: `26.08`
- Snapshot: `sha256:c52e43efbf4cbc9bbdf30dfff2d90ff53b0fe9677120279945a04b6136d52663`
- Frozen pages: 17; terminally accounted: 17; mirrored page bodies: 17
- Attachment manifests: 41; unresolved failures: 0
- First run: 75 writes and 41 downloads
- Unchanged second run: 0 writes, 0 downloads, 17 unchanged pages
- Observed concurrency: 4/4 page workers and 2/2 attachment workers

| Feature | Page ID | Version | Attachments | State |
|---|---:|---:|---:|---|
| BCVE-6124 | 6252429596 | 8 | 1 | mirrored |
| BCFR-3565 | 6437175684 | 20 | 0 | mirrored |
| BCDA-8903 | 6452708442 | 1 | 0 | mirrored |
| BCED-1804 | 6458900620 | 3 | 2 | mirrored |
| BCDA-1142 | 6459228488 | 8 | 10 | mirrored |
| BCVE-5671 | 6480166913 | 13 | 3 | mirrored |
| BCVE-8235 | 6493077686 | 10 | 2 | mirrored |
| BCFR-4963 | 6505070715 | 2 | 1 | mirrored |
| BCIN-8038 | 6506250359 | 4 | 0 | mirrored |
| BCIN-8171 | 6516146372 | 4 | 0 | mirrored |
| BCIN-6827 | 6520274978 | 3 | 1 | mirrored |
| BCIN-8324 | 6526501095 | 2 | 0 | mirrored |
| BCIN-8194 | 6526501306 | 2 | 0 | mirrored |
| BCVE-6862 | 6527090811 | 4 | 1 | mirrored |
| BCIN-8337 | 6534103062 | 5 | 0 | mirrored |
| BCED-5432 | 6534529248 | 2 | 10 | mirrored |
| BCDA-10101 | 6534594648 | 2 | 10 | mirrored |

## Automated evidence

| Gate | Result |
|---|---|
| Read client, discovery, mirror, queue, worker, retry, atomic writer, resume, and CLI tests | 10 files passed; 78 tests passed |
| Offline fixture first run | 6 discovered/accounted; 4 bodies; 3 attachments; 11 writes; 3 downloads; exit 0 |
| Offline fixture second run | Same snapshot; 0 writes; 0 downloads; 6 unchanged; exit 0 |
| Live `26.08` first run | 17 discovered/accounted; 17 bodies; 41 attachments; 0 unresolved; exit 0 |
| Live `26.08` second run | Same snapshot; 0 writes; 0 downloads; 17 unchanged; exit 0 |
| Interrupted-run helper | Snapshot digest parity true; resumed writes/downloads 0; final queue 4 completed, 1 restricted, 1 excluded |
| Portability/security scan | No workstation absolute path or credential-like field in tracked source metadata |
| Full repository gate | 1,424 Vitest files passed; 17,093 tests passed; isolation passed; 138 Bats passed; 13 cleanup checks passed |
| Whitespace gate | `git diff --check` exit 0 |

## Failure and recovery evidence

The injected manifest-commit failure preserved the previous manifest
byte-for-byte at snapshot
`sha256:8d358f8b4977c84f50e361cc96c821bb00e77f83ad4f3d345a8ab53fec75f044`.
A resumed interrupted fixture produced the same snapshot as an uninterrupted
run and repeated no writes or downloads. Resume now rejects nonexistent runs
and any source/release/feature scope mismatch. The persisted `discovery.json`
also keeps the original page IDs, titles, and versions when Confluence changes
after a run is interrupted.

The pre-ship audit found absolute blob paths in the first generated mirror.
A failing regression test reproduced the defect; immutable attachment records
now contain `.cache/blobs/sha256/...` paths. The live mirror was rebuilt from
the configured Confluence source, then scanned clean before this evidence was
recorded.

## Coverage map

- Complete release traversal: frozen discovery and the 17-row live inventory.
- Immutable provenance: version directories, content digests, relative blob
  lineage, deterministic snapshots, and atomic commit failure verification.
- Parallelism: worker unit tests plus observed maxima at configured 4-page and
  2-attachment limits.
- Incremental behavior: identical first/second live snapshot with zero second
  writes and downloads.
- Resumability: durable `run.json` scope, atomic `queue.json`, prepared-item
  recovery, retry filtering, and uninterrupted/resumed digest parity.

## Eyeball conclusion

Every page in one full release is present in the tracked knowledge inventory,
every attachment has immutable metadata, and every path is repository-relative.
The JSON summary, Markdown delta, queue, and per-artifact records are directly
reviewable; no Stage 1 failure remains unresolved.
