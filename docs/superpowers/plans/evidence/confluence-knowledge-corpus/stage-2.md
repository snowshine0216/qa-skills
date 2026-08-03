# Stage 2 evidence — secure XMind and attachment ingestion

## Milestone

Every attachment in the configured `26.08` release has a durable inventory
record. Supported XMind workbooks convert through one shared hardened library;
non-XMind files and attachment-absent pages remain visible; failures are
diagnosable, retryable, repairable, or explicitly waivable without changing
mirrored source bytes or rolling back successful siblings.

## Delivery

- Branch: `codex/confluence-knowledge-corpus-s2`
- PR: [#615](https://github.com/xuyin_mstr/qa-skills/pull/615)
- Target: `main`
- Version: `0.15.98.0`
- Final merge: `b3378e9befdc9b63c6636d96518d6a85d7a00e74` on 2026-08-03

## Live release inventory

- Source: `cqt-feature-qa`; configured root: `4895441192`; release: `26.08`
- Snapshot: `sha256:9afa3c0dbf96f1da4f0894c76cebe711749d69a1d21482de0cd628470b66cf8f`
- Frozen/accounted pages: 17/17; page bodies: 17; attachment records: 41
- Eligible XMind: 30; converted: 30; repaired: 0; waived: 0
- Supporting non-XMind files: 11; attachment-absent pages: 7
- Rejected: 0; failed: 0; unresolved mirror/XMind failures: 0/0
- Idempotent final rerun: 0 page writes and 0 attachment downloads
- Observed maxima: 4/4 page, 2/2 attachment, and 2/2 XMind workers

The two MIME canaries used the hermetic source fixture because the named
historical BCIN-7289 and F43011 pages are not children of the current live
`26.08` release. `application/octet-stream` with `.xmind` extension and
`application/vnd.xmind.workbook` both converted. Live BCIN-8194 completed with
one usable page body and an `absent` attachment state. A final real-source
BCVE-6124 canary removed only its generated ingest/derived outputs, retained a
temporary backup, and regenerated one XMindMark through the final worker code.

## Automated evidence

| Gate | Result |
|---|---|
| Shared XMind, compatibility, attachment, recovery, sync, and CLI focus | 12 files passed; 86 tests passed |
| Entire strategy-knowledge test tree | 70 files passed; 457 tests passed |
| Architectural ratchet plus changed orchestrator consumers | 5 files passed; 92 tests passed |
| MIME canaries | BCIN-7289 fixture: 1 converted; F43011 fixture: 1 converted; exit 0 |
| No-XMind canary | Live BCIN-8194: body usable, absent pages 1, unresolved 0; exit 0 |
| Partial/recovery contract | Malformed sibling returns partial/exit 3; valid sibling commits; doctor/repair/waiver/retry rules pass |
| Hostile archive matrix | 8 cases rejected: malformed, too-large, traversal, nested archive, symlink, entry count, uncompressed size, encrypted |
| Full live release | 17/17 pages, 41 attachments, 30/30 XMind converted, zero unresolved; exit 0 |
| Current-tree metadata security scan | 0 credential-bearing source files; 0 invalid ingest records |
| Full repository gate | 1,431 Vitest files passed; 17,119 tests passed; isolation passed; 138 Bats passed; 13 cleanup checks passed |
| Whitespace gate | `git diff --check` exit 0 |

## Recovery and immutability evidence

`xmind-doctor` inspected the real artifact
`cqt-feature-qa:attachment:att6464372739@v2` as a ZIP/Zen JSON workbook and
reported no release-gate impact. Doctor mode did not write to the mirror unless
an explicit evidence output was supplied. `repair-xmind` accepts only an
absolute replacement path, runs the same hardened conversion, and writes under
`derived/repair/` with original and replacement digests plus approver lineage.
Digest-bound waivers resolve only the exact reviewed artifact bytes; a changed
digest makes the waiver stale. A malformed XMind leaves the release partial
and returns process exit `3` while successfully converted siblings remain
committed.

The pre-ship whitespace gate exposed trailing spaces emitted by source topic
labels. A red worker-boundary test reproduced the output, normalization was
placed before size/hash/write, and all 30 live XMindMark files were moved to a
recoverable temporary backup and regenerated. The final scan found zero
derived files with trailing whitespace. A second regression proves a matching
`converted` ingest record cannot hide a missing derived file; it regenerates
the derivative through the hardened path.

The Stage 1 source snapshot initially included nine expired signed attachment
names supplied by Confluence. Stage 2 added deterministic title sanitization,
rewrote those nine current source records without exposing their values,
regenerated the manifest from snapshot `c52e43…` to `9afa3c…`, and scanned the
current mirror with zero credential-bearing filenames or metadata fields. Raw
blobs remain gitignored in the content-addressed cache; the repository tracks
only source metadata, SHA-256 lineage, ingest records, and XMindMark.

## Eyeball evidence

- `output/verification/confluence-corpus/s2/bcin-7289.xmindmark.md` renders a
  readable `BCIN-7289 / Scenario A` hierarchy with no binary garbage.
- `output/verification/confluence-corpus/s2/security-rejections.md` names each
  violated archive control without rendering unsafe source content.
- `output/verification/confluence-corpus/s2/xmind-recovery.md` links failure,
  diagnosis, immutable source hash, repair/waiver semantics, and final gate.
- `output/verification/confluence-corpus/s2/release-26.08-final.json` contains
  all 41 attachment dispositions and configured/observed worker limits.

## Coverage map

- Shared safety and orchestrator compatibility: shared-library tests,
  compatibility exports, direct physical imports, and the architecture ratchet.
- Heterogeneous inputs: both MIME variants, extension fallback, Zen JSON,
  legacy XML, images, documents, unknown files, and no-attachment pages.
- Hostile inputs: path, link, nesting, encryption, malformed, size, count,
  output, timeout, and worker-memory gates.
- Failure recovery: changed/unchanged re-download, read-only doctor, derived
  repair, digest waiver, partial exit, and successful-sibling persistence.
- Release completeness: 41 tracked ingest records, 30 tracked XMindMark files,
  zero invalid records, and live count parity.

## Eyeball conclusion

Every release attachment is inspectable from a stable artifact record; every
eligible XMind is readable offline; unsupported and absent material is explicit;
and no current failure or unsafe source title is hidden. Stage 2 has no open
release-gate item.
