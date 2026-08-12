# Customer Defect Triage Structured Layout

**Status:** Approved target on 2026-08-12 and amended after exact-OID review. Task 2.6 implements the successor-trust slice and its canonical-root runtime binding; the remaining migration follows through a separately sealed transition. The current focused trust state is 87 passing tests.

Read this document before adding or moving customer-defect-triage code, tests, fixtures, or durable artifacts.

## Target

Production and tests use mirrored domain directories. Only literal external entrypoints remain directly under `scripts/`.

```text
skills/customer-defect-triage/
├── SKILL.md
├── agents/
├── config/
├── deploy/
└── scripts/
    ├── run.sh
    ├── cli.mjs
    ├── stage-trust.mjs
    ├── lib/
    │   ├── shared/
    │   ├── source/
    │   ├── observation/
    │   ├── triage/
    │   ├── stage1/
    │   ├── stageTrust/
    │   └── runtime/
    └── test/
        ├── shared/
        ├── source/
        ├── observation/
        ├── triage/
        ├── stage1/
        ├── stageTrust/
        ├── runtime/
        └── fixtures/<domain>/
```

| Domain | Responsibility | Current examples to migrate later |
|---|---|---|
| `shared/` | Canonical encoding, hashing, CLI parsing, and shared value helpers | `canonical-json.mjs`, `sha256.mjs`, `cli-options.mjs`, `command-registry.mjs` |
| `source/` | Jira acquisition, source policy, revision, records, publication, rebuild, and storage | `jira-source.mjs`, `source-*.mjs`, `live-source-approval.mjs` |
| `observation/` | Body-free author facts and manifest/result/resume model boundary | `author-kind.mjs`, `comment-author-facts.mjs`, `observation-*.mjs`, `attempt-evidence.mjs` |
| `triage/` | Consolidation, reconciliation, adjudication, and deterministic reduction | `consolidate.mjs`, `reconcile.mjs`, `triage-reducer.mjs`, `approval-review.mjs` |
| `stage1/` | Promotion, seal, Git evidence, and Stage 1 evidence contracts | `stage-promotion*.mjs`, `git-evidence.mjs`, `stage1-*.mjs` |
| `stageTrust/` | Rooted successor transition and Stage 2–7 gate authority | The protected Task 2.6 surface below |
| `runtime/` | Non-authorizing runtime commands and mutable application orchestration | `stage2-runtime.mjs`, `gate-command.mjs`, `gate-writer.mjs` |

Tests mirror these domains. A production module in `scripts/lib/source/` belongs with its tests and builders in `scripts/test/source/`; reusable fixture trees belong in `scripts/test/fixtures/source/` or the owning domain's `fixtures/` directory.

## Task 2.6 protected surface

Task 2.6 adds exactly 28 protected paths: the fixed launcher, fifteen production leaves, and twelve mirrored tests/helpers.

```text
scripts/stage-trust.mjs
scripts/lib/stageTrust/
├── authority.mjs
├── contract.mjs
├── core.mjs
├── entry.mjs
├── fs.mjs
├── gates.mjs
├── observation.mjs
├── profiles.mjs
├── publisher.py
├── registry.mjs
├── rollout.mjs
├── stage4.mjs
├── stage6.mjs
├── stage7.mjs
└── transition.mjs
scripts/test/stageTrust/
├── authority.test.mjs
├── capsuleFixtures.mjs
├── entry.test.mjs
├── evidenceFixtures.mjs
├── gateCapsule.test.mjs
├── gitFixtures.mjs
├── profileFixtures.mjs
├── profiles.test.mjs
├── publisher.test.mjs
├── rolloutFixtures.mjs
├── transition.test.mjs
└── trust.test.mjs
```

`stage-trust.mjs` remains a thin literal-path launcher. `rollout.mjs` composes the stage-specific validators; Stage 4, Stage 6, and Stage 7 logic lives in its named leaves. `authority.mjs` owns the fixed privileged-verifier protocol; filesystem validation remains in `fs.mjs`. The readable `publisher.py` leaf owns descriptor-relative, no-follow package publication. `fs.mjs` reads it through a pinned descriptor and compares those bytes with trusted Git at the already validated selected commit OID immediately before execution; it is protected and reviewed like every other executing successor file.

The protected surface is the complete 28-path map above, not a changed-path count. Exact candidate `4c1182fbbccf969bf630468f4657c44c60dfd018` is a direct child of relocation baseline `a6bd5b384612764636a973c64f3ed6ed453068e3`; its closed implementation delta has exactly fourteen paths while its successor record binds all 28 paths, modes, and blobs. Runtime filesystem resolution for customer-defect-triage accepts only `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`; it rejects every other root before a write.

## Migration sequence

1. **Freeze:** The original Stage 1 promotion-bound files remain at their current flat paths and byte-identical through Task 2.6. Their location is legacy trust state, not the destination layout.
2. **Root:** Task 2.6 seals the 28-path `stageTrust/` surface and makes the successor capsule chain authoritative.
3. **Migrate:** A later approved transition moves each remaining flat production/test pair into the domain map above. Move one domain atomically with its imports, tests, fixtures, path contracts, and artifact consumers.
4. **Retire:** Keep a compatibility entrypoint only when an external literal path requires it. Remove internal compatibility facades after all callers use the domain path.

The migration is complete when no domain module remains directly in `scripts/lib/` or `scripts/test/`, every test mirrors its production domain, import-cycle and size gates pass, and the replacement trust transition binds every moved path and blob.

## Artifact storage

New mutable runs use a structured primary-checkout root:

```text
output/customer-defect-triage/<subject>/runs/<run-id>/
├── context/
├── source/
├── work/
├── ledger/
└── reports/
```

Immutable reviewed benchmark evidence belongs below its tracked campaign:

```text
skills/customer-defect-triage/benchmarks/<benchmark>/campaigns/<campaign>/
├── README.md
├── campaign.json
├── frozen-inputs/<case>/<variant>/source/
├── frozen-inputs/<case>/<variant>/ledger/
└── reports/.gitignore
```

Existing sealed gate roots retain their literal paths until the transition that replaces their hashes and consumers is independently approved. Tests use temporary directories or an injected fixture root.

The relocated Stage 1 evidence is accepted only after read-only validation at the canonical root: commit `a6bd5b384612764636a973c64f3ed6ed453068e3`; `migration-manifest.sha256` digest `fc1789f767023f54027cca1e56f54bf8aea46009fafba076d38b125bd74c8c4e`; exactly 140 manifest entries and matching files; promotion closure SHA-256 `c789aa53f72e1983a2493c4de4ec5f4ce6846a996e4afe4ee9d5b0f05a60eb84`; and promotion seal SHA-256 `8e76f4cde18ed8d7a41fa83d23182c2e4e113d9f5b98498722b2849bc6da0f9a`. No canonical gate output may be written before the exact successor OID passes both required reviews.

The migration manifest freezes the pre-Stage-2 namespace. Its 140 listed files remain exact and every unlisted file remains forbidden unless it is one of the 30 protected `STAGE2_POST_MIGRATION_FILES`: six successor-transition files, four gate-capsule files, `gate-result.json`, eleven Stage 2 contract evidence files, and eight bound real-E2 artifacts. The allowlist is derived from the protected transition constants, Stage 2 evidence contract, capsule constants, and real-artifact registry. Arbitrary Stage 2 siblings and extras inside governed evidence directories fail the historical topology comparison.

### Sealed gate evidence

Gate evidence is immutable authority, not a mutable run. Keep the stage/check hierarchy and give every independently reviewed artifact its own file:

```text
/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/
├── stage-1/
│   └── eyeball/E1/
│       ├── reconciliation.json
│       └── source-records/<issue-key>.json
├── stage-2/
│   ├── automated/A2/
│   │   ├── vitest.json
│   │   ├── comment-author-facts.json
│   │   └── full-comment-inventory.json
│   ├── trust-transition/{predecessor,successor,contract,verification,approval,seal}.json
│   └── gate-capsule/{verification,approval,seal}.json
└── stage-<n>/
    ├── automated/A<check>/...
    ├── eyeball/E<check>/...
    └── gate-capsule/{verification,approval,seal}.json
```

`comment-author-facts.json` is the named 16-comment `BCDA-10700` acceptance subset. It is not a completeness oracle. `full-comment-inventory.json` is the protected, body-free five-project inventory: it binds the sealed Stage 1 reconciliation and every reconciled source record, declares exact issue/comment counts, and lists every composite comment identity and source revision. At the current Stage 1 root that means 33 issues and 216 comments across `BCDA`, `BCED`, `BCFR`, `BCIN`, and `BCVE`.

The successor protected surface anchors that historical input with reconciliation SHA-256 `86bc7c5b561f85a8eeb2f42bfadbfd04c8af55c6d54643d313c91397adb7534d` and source-set root `40345dbc06ad5f84c3949d9a3ecbf91ba960b346ae2be9d0065cbb89d1d3cf6c`. The source-set root is SHA-256 over canonical JSON of the issue-key-sorted array of exact `{issueKey,sourceRecordSha256}` pairs. Self-checksums and hashes declared only by the inventory are not authority.

This first full inventory has protected `lifecycleGeneration: 1` and one protected `asOfCutoff: 2026-08-10T01:33:05.412Z`, the sealed Stage 1 gate evaluation instant. Jira source revisions retain their exact calendar-valid source spelling, including the historical `-0400` offset form; approval timestamps remain strict UTC RFC3339.

Stage 4 must prove exact equality between that full inventory, its corpus generations, the raw processor ledger, and final adjudication identities. Project labels, internally consistent counts, or the 16-comment acceptance subset cannot establish completeness.
