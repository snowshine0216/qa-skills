# Stage 3 evidence — governed classification and domain fusion

## Milestone

Every page in the configured `26.08` release is represented as a classified,
faceted, lineage-bearing source artifact with an explicit knowledge
disposition. Review proposals are isolated under `knowledge/staging/`; no
proposal becomes production domain or operational knowledge without a
digest-matching approval and passing shadow checks.

## Delivery

- Branch: `codex/confluence-knowledge-corpus-s3`
- PR: [#617](https://github.com/xuyin_mstr/qa-skills/pull/617)
- Target: `main`
- Version: `0.15.99.0`
- Final merge: `ef6ce166d566fa622c8469092f05371ecb922c67` on 2026-08-03

## Live release inventory

- Snapshot: `sha256:9afa3c0dbf96f1da4f0894c76cebe711749d69a1d21482de0cd628470b66cf8f`
- Frozen/accounted/indexed/dispositioned pages: 17/17/17/17
- Page classes: eight `feature-qa-plan`; nine `feature-qa-summary`
- Knowledge dispositions: 17 `staged`; zero implicit approvals
- Attachment blockers: zero; mirror/XMind blockers: zero/zero
- Proposals with deterministic facet evidence: 17/17
- Final unchanged sync: zero page writes and zero attachment downloads

| Page ID | Feature | Class | Disposition |
|---:|---|---|---|
| 6252429596 | BCVE-6124 | feature-qa-plan | staged |
| 6437175684 | BCFR-3565 | feature-qa-summary | staged |
| 6452708442 | BCDA-8903 | feature-qa-summary | staged |
| 6458900620 | BCED-1804 | feature-qa-plan | staged |
| 6459228488 | BCDA-1142 | feature-qa-summary | staged |
| 6480166913 | BCVE-5671 | feature-qa-plan | staged |
| 6493077686 | BCVE-8235 | feature-qa-plan | staged |
| 6505070715 | BCFR-4963 | feature-qa-plan | staged |
| 6506250359 | BCIN-8038 | feature-qa-summary | staged |
| 6516146372 | BCIN-8171 | feature-qa-summary | staged |
| 6520274978 | BCIN-6827 | feature-qa-summary | staged |
| 6526501095 | BCIN-8324 | feature-qa-summary | staged |
| 6526501306 | BCIN-8194 | feature-qa-summary | staged |
| 6527090811 | BCVE-6862 | feature-qa-plan | staged |
| 6534103062 | BCIN-8337 | feature-qa-summary | staged |
| 6534529248 | BCED-5432 | feature-qa-plan | staged |
| 6534594648 | BCDA-10101 | feature-qa-plan | staged |

## Artifact and lineage inventory

The committed artifact index contains 132 records: 17 source pages, 41 source
attachments, 17 staging proposals, and 57 pre-existing live articles. The
lineage index contains one `source page → proposes → staging proposal` edge for
each release page. The index contract also covers live and golden artifact
classes; no golden case exists before Stage 5 admission.

Structured facets keep the requested concepts orthogonal. BCIN-8194 records
`server` as an execution plane, `intelligence-server`, `admin-rest`, and
`web-server` as backend components, six client surfaces, and `document` as a
product object. BCIN-6827 separately records its attached PDF as
`document-file`. Registry tests retain unknown `* Service` mentions for review
rather than silently mapping them.

## Automated evidence

| Gate | Result |
|---|---|
| Classification, facets, proposal, fusion, index, inventory, feedback, and schema | 10 files passed; 34 tests passed |
| Catalog, production retrieval, and Phase 0 integration | 4 files passed; 33 tests passed |
| Entire strategy-knowledge test tree | 79 files passed; 481 tests passed |
| BCIN-7289 pilot fixture | 1/1 page indexed/dispositioned; one proposal; one XMind converted; exit 0 |
| Live `26.08` corpus build | 17/17/17/17 parity; 17 proposals; zero blockers; exit 0 |
| Release verifier | `valid: true`, `parity_valid: true`, no unclassified or unresolved page IDs |
| Publication guard | Missing approval, stale digest, and conflict reject; valid approval publishes; replay reports already-published |
| Full repository gate | 1,440 Vitest files passed; 17,144 tests passed; isolation passed; 138 Bats passed; 13 cleanup checks passed |
| Whitespace gate | `git diff --check` exit 0 |

The first full strategy regression exposed two intended compatibility rules.
Governance fields now append after the established cross-functional catalog
fields, preserving the catalog prefix contract. Release inventory parity is
also separate from release cleanliness: a deliberately corrupt XMind produces
a complete, reviewable partial inventory instead of throwing and losing its
successful siblings. The post-fix 481-test result is recorded above.

The first combined repository run encountered a Vitest worker failure while
multiple worktrees were running full suites concurrently. The combined runner
still executed and passed isolation, Bats, and cleanup. An isolated post-red
Vitest rerun then passed all 1,440 files and 17,144 tests; the final combined
pre-ship run repeated all four gates and is the result recorded above.

## Eyeball evidence

- `output/verification/confluence-corpus/s3/classification-gallery.md` lists
  all 17 pages, evidence rules, and dispositions.
- `output/verification/confluence-corpus/s3/facet-gallery.md` separates planes,
  client surfaces, backend components, product objects, artifact kinds, and
  unmapped mentions for every page.
- `output/verification/confluence-corpus/s3/staging-final.json` reports complete
  source and corpus status without publishing a production article.
- `output/verification/confluence-corpus/s3/publish-guard.json` records the
  approval, replay, stale, missing, and conflict outcomes.
- `output/verification/confluence-corpus/s3/release-26.08-inventory.json`
  records the machine-verifiable 17/17/17/17 exit gate.

## Coverage map

- Source heterogeneity: seven-class labeled fixtures plus the 17-page gallery.
- Facet correctness: registry aliases, evidence spans, unmapped services, and
  server/service/surface/document assertions.
- Poisoning prevention: staging directory separation, production-only Phase 0,
  status/availability filters, and unchanged production Markdown count.
- Governed fusion: stable digests, all six comparison dispositions, append-only
  feedback, atomic publication, catalog rebuild, shadow check, and replay.
- Full-release accounting: source, attachment, proposal, live/golden-capable
  artifact indexes and frozen/accounted/indexed/dispositioned parity.

## Eyeball conclusion

All 17 release pages are visible and reviewable in the offline inventory; none
is silently promoted. Facet evidence is inspectable, staging is excluded from
Phase 0, and publication requires a validated reviewer event for the exact
proposal digest. Stage 3 has no open exit item after the final repository gate
is recorded above.
