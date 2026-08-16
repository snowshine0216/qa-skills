# Customer Defect Triage Structured Layout

**Status:** Active. V1–v6 authority and evidence are immutable, superseded records. V4 is partial real-E2 evidence, and v5–v6 are complete but superseded evidence; none is an active capture. The v7 successor remains the Stage 2 capsule and real-E2 contract (`attempts/v7`, candidate `98dcf77f`). The live Stage 2 amendment is append-only v8, chained to the immutable v7 seal; it must never rewrite earlier bytes.

Read this document before adding or moving customer-defect-triage code, tests, fixtures, run state, or sealed evidence.

## Rules

- Flat production and test collections are forbidden. Put domain logic below a named `scripts/lib/<domain>/` subtree and mirror it below `scripts/test/<domain>/`.
- Keep a file directly under `scripts/` only when an external literal-path contract requires an entrypoint. Entrypoints parse and dispatch; domain logic stays in a domain subtree.
- Existing flat legacy modules are frozen trust state or migration debt, not examples for new work. Move them only through a separately reviewed transition that updates every import, test, path contract, and protected blob map atomically.
- Production artifacts use the canonical primary checkout only: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- Never write customer-defect-triage output beneath `/Users/xuyin/.qa-skills`, `~/.qa-skills`, or a managed worktree's `output/` tree.
- Tests use temporary directories or an explicitly injected fixture root.

## Code layout

The current Stage 2 authority and real-evidence code uses this structure:

```text
skills/customer-defect-triage/
├── SKILL.md
├── config/
│   └── real-evidence/rate-authority-v2.json
└── scripts/
    ├── run.sh                         # literal skill entrypoint
    ├── cli.mjs                        # literal application CLI entrypoint
    ├── stage-trust.mjs                # literal trust-authority entrypoint
    ├── authorityVerifier/
    │   ├── install-wizard.sh          # reviewed, separately privileged installer
    │   └── verifier.py                # pinned external-authority verifier source
    ├── lib/
    │   ├── promptAuthority/
    │   │   └── sanitizedObservationEvidence.mjs
    │   ├── realEvidence/
    │   │   ├── adapters/
    │   │   │   ├── durableRecords.mjs
    │   │   │   ├── governedStorage.mjs
    │   │   │   ├── index.mjs
    │   │   │   └── outerDispatch.mjs
│   │   ├── v2/                     # parameterized v2–v7 evidence schemas
    │   │   │   ├── bundle.mjs
    │   │   │   ├── lifecycle.mjs
    │   │   │   ├── publication.mjs
    │   │   │   ├── rateAuthority.mjs
    │   │   │   ├── schema.mjs
    │   │   │   └── staged.mjs
    │   │   └── <real-evidence boundary modules>.mjs
│   ├── runtime/
│   │   └── canonicalRoot.mjs
│   ├── stage2/
│   │   └── runtime.mjs              # Stage 2 command handlers
│   ├── observation/
│   │   └── schema.mjs               # Observation result validation
│   └── stageTrust/
    │       ├── amendment/
    │       │   ├── authority.mjs
    │       │   ├── e2.mjs
    │       │   ├── integration.mjs
    │       │   └── topology.mjs
    │       └── <sealed stage-trust modules>.mjs
    └── test/
        ├── observation/
        │   ├── fixtures.mjs
        │   ├── schema-import.test.mjs
        │   └── schema-validation.test.mjs
        ├── authorityVerifier/
        ├── promptAuthority/
        ├── realEvidence/
        │   └── v2/
        ├── runtime/
        └── stageTrust/
            └── amendment/
```

Tests mirror production ownership. For example, `scripts/lib/realEvidence/v2/publication.mjs` is covered in `scripts/test/realEvidence/v2/publication.test.mjs`, and amendment topology tests live under `scripts/test/stageTrust/amendment/`.

The reviewed v5 map is immutable historical input: it had 45 changed paths and 169 protected paths. The active v7 map must preserve the complete prior v1–v6 set and add its own exact changed paths plus the active execution/resource closure. Counts are candidate-specific and must be recomputed for every successor; historical 61/117/85 counts must not be used as active sizing or authority criteria.

## Mutable run layout

Ordinary, non-authorizing mutable work follows the QPO-style hierarchy:

```text
/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/
└── <subject>/runs/<run-id>/
    ├── context/
    ├── source/
    ├── work/
    ├── ledger/
    └── reports/
```

Do not flatten captures, workspaces, ledgers, and reports into the skill output root. Stable subject and run identities are required so retries and later audits do not mix state.

## Sealed Stage 2 gate layout

Gate evidence is immutable authority, not mutable run state. The Stage 2 capsule still binds `attempts/v7` and must not be recaptured. The live amendment is `trust-amendments/v8/`. The frozen legacy `real/` location plus `attempts/v2/` through `attempts/v6/` and their corresponding trust amendments are superseded evidence and remain readable only for chain validation. V4 is incomplete real-E2 evidence, while v5–v6 are complete but superseded; none can qualify for the v7 capsule:

```text
/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/
├── automated/
│   ├── A1/...
│   ├── A2/
│   │   ├── vitest.json
│   │   ├── comment-author-facts.json
│   │   ├── full-comment-inventory.json
│   │   └── sanitized-observation-evidence.json
│   └── A3..A5/...
├── eyeball/
│   └── E1/...
├── trust-transition/
│   ├── predecessor.json
│   ├── successor.json
│   ├── contract.json
│   ├── verification.json
│   ├── approval.json
│   └── seal.json
├── trust-amendment/                # immutable v1 predecessor
│   ├── baseline.json
│   ├── successor.json
│   ├── contract.json
│   ├── verification.json
│   ├── approval.json
│   └── seal.json
├── trust-amendments/
│   ├── v2/                         # sealed predecessor, six locked files
│   ├── v3/                         # sealed predecessor, six locked files
│   ├── v4/                         # sealed predecessor, partial E2 evidence
│   ├── v5/                         # immutable superseded successor, six locked files
│   ├── v6/                         # immutable superseded successor, six locked files
│   ├── v7/                         # immutable Stage 2 capsule/E2 successor, six locked files
│   └── v8/                         # live successor, six locked files; Stage 2 evidence stays attempts/v7
├── attempts/
│   ├── v2/                         # immutable superseded A1–A5/E1/E2 bytes
│   ├── v3/                         # immutable superseded A1–A5/E1 and partial E2 bytes
│   ├── v4/                         # immutable partial E2 evidence
│   ├── v5/                         # immutable superseded A1–A5/E1/E2 bytes
│   ├── v6/                         # immutable superseded A1–A5/E1/E2 bytes
│   └── v7/
│       ├── gate-result.json         # active v7 capsule manifest
│       ├── automated/{A1,A2,A3,A4,A5}/
│       ├── eyeball/E1/
│       └── real/
│           ├── E2/
│           └── durable-records/attempt-<16-lowercase-hex>/
├── real/                           # frozen v1 historical location
│   ├── E2/
│   │   ├── manifest.json
│   │   ├── dispatch-receipt.json
│   │   ├── validated-result.json
│   │   ├── resume-receipt.json
│   │   ├── trace-join.json
│   │   ├── cost-join.json
│   │   ├── journal-join.json
│   │   ├── sanitization-result.json
│   │   ├── verification.json
│   │   └── approval.json
│   └── durable-records/              # frozen v1 historical location
│       └── attempt-<16-lowercase-hex>/
│           ├── trace.json
│           ├── cost.json
│           └── journal.json
├── gate-result.json                 # immutable v5 historical gate result
└── gate-capsule/
    ├── contract.json
    ├── verification.json
    ├── approval.json
    └── seal.json
```

Each trust directory has exact six-file cardinality. Real E2 has exact ten-file cardinality. A gate capsule has exact four-file cardinality. Extra siblings inside those governed packages fail validation. The active Stage 2 gate result is append-only at `attempts/v7/gate-result.json`; the root `gate-result.json` is immutable v5 history and is never overwritten or rebound by a v7 capsule.

The active `write-gate` and `require-gate` paths accept only the matched v7 amendment, v7 E2 schemas, `attempts/v7` evidence, and `attempts/v7/gate-result.json`. The pinned source verifier accepts internally coherent v2–v7 packages, but mixed versions are rejected before publication. The privileged installed verifier remains a separately reviewed deployment boundary.

## Governed durable records

`attempts/v7/real/durable-records/` is dynamic only at the attempt-directory level. Earlier attempt directories and the legacy `real/durable-records/` tree are frozen historical evidence. Every accepted active attempt directory:

- is named exactly `attempt-<16-lowercase-hex>`;
- contains exactly `trace.json`, `cost.json`, and `journal.json`—no partial group and no extras;
- is reread through no-follow descriptors with exact mode `0400`, expected owner, one link, stable ancestors, and stable device/inode/mode/UID/GID/link/size/mtime/ctime identity;
- matches the three record hashes committed by the authenticated outer SSH signature; and
- survives initial snapshot validation, relocation validation, an independent final rescan/reread, exact set comparison, final snapshot validation, and original-snapshot revalidation.

The E2 join documents are the ten-file package's references to these durable records. They do not authorize a different record body merely because a receipt is internally coherent.

## Immutable benchmark evidence

Sanitized benchmark inputs that must survive a fresh clone belong in the tracked owning campaign, not in `output/`:

```text
skills/customer-defect-triage/benchmarks/<benchmark>/campaigns/<campaign>/
├── README.md
├── campaign.json
├── frozen-inputs/<case>/<variant>/source/
├── frozen-inputs/<case>/<variant>/ledger/
└── reports/.gitignore
```

Read the benchmark README before capture or promotion. It owns the exact allowlist, hashes, output roots, and review gates.

## Approval boundaries

Layout does not grant authority. Keep these actions separate:

1. exact successor implementation review;
2. amendment capture and verification;
3. explicit amendment review approval;
4. separately privileged verifier installation;
5. authenticated real-E2 dispatch and explicit E2 approval; and
6. final Stage 2 capsule approval and seal.

Never infer a later approval from an earlier one.
