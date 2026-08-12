# Customer Defect Triage Structured Layout

**Status:** Active. The Stage 2 real-evidence trust amendment implements this layout at exact reviewed successor `18131d4dbf296f4785b4b59f98ff22e742027bfc`, a direct child of amendment baseline `46bb577e82d8f4449ea46fdb618d4fceb7496450`.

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
    │   │   ├── v2/
    │   │   │   ├── bundle.mjs
    │   │   │   ├── lifecycle.mjs
    │   │   │   ├── publication.mjs
    │   │   │   ├── rateAuthority.mjs
    │   │   │   ├── schema.mjs
    │   │   │   └── staged.mjs
    │   │   └── <real-evidence boundary modules>.mjs
    │   ├── runtime/
    │   │   └── canonicalRoot.mjs
    │   └── stageTrust/
    │       ├── amendment/
    │       │   ├── authority.mjs
    │       │   ├── e2.mjs
    │       │   ├── integration.mjs
    │       │   └── topology.mjs
    │       └── <sealed stage-trust modules>.mjs
    └── test/
        ├── authorityVerifier/
        ├── promptAuthority/
        ├── realEvidence/
        │   └── v2/
        ├── runtime/
        └── stageTrust/
            └── amendment/
```

Tests mirror production ownership. For example, `scripts/lib/realEvidence/v2/publication.mjs` is covered in `scripts/test/realEvidence/v2/publication.test.mjs`, and amendment topology tests live under `scripts/test/stageTrust/amendment/`.

The reviewed amendment maps are exact rather than conventions: 61 changed paths, 117 protected paths, and 85 baseline paths. The executing production import closure is also protected. Change those maps only through a new reviewed trust successor.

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

Gate evidence is immutable authority, not mutable run state:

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
├── trust-amendment/
│   ├── baseline.json
│   ├── successor.json
│   ├── contract.json
│   ├── verification.json
│   ├── approval.json
│   └── seal.json
├── real/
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
│   └── durable-records/
│       └── attempt-<16-lowercase-hex>/
│           ├── trace.json
│           ├── cost.json
│           └── journal.json
├── gate-result.json
└── gate-capsule/
    ├── contract.json
    ├── verification.json
    ├── approval.json
    └── seal.json
```

Each trust directory has exact six-file cardinality. Real E2 has exact ten-file cardinality. A gate capsule has exact four-file cardinality. Extra siblings inside those governed packages fail validation.

## Governed durable records

`real/durable-records/` is dynamic only at the attempt-directory level. Every accepted attempt directory:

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
