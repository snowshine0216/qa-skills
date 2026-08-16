# Structured Skill Layout

Read this reference when adding or moving skill code, tests, fixtures, campaigns, or persisted artifacts.

For customer-defect-triage work, also read `docs/design/customer-defect-triage/structured-layout.md`. It is the authority for the current domain tree, frozen legacy exceptions, canonical output root, sealed gate packages, and governed durable-record hierarchy.

## Repository layout

`skills/<name>/SKILL.md` is the discovery root. Inside that root, organize by responsibility:

```text
skills/<name>/
├── SKILL.md
├── scripts/
│   ├── <entrypoint>.mjs
│   ├── lib/<domain>/*.mjs
│   └── test/<domain>/*.test.mjs
├── references/<branch>/*
├── templates/*
├── benchmarks/<benchmark>/
│   ├── README.md
│   ├── lib/*
│   ├── test/*
│   └── campaigns/<campaign>/*
└── docs/archive/*
```

- **Domain:** Place production leaves in `scripts/lib/<domain>/` and mirror their tests in `scripts/test/<domain>/`. Use the domain language already present in the skill.
- **Dispatch:** Keep literal CLI entrypoints and thin phase drivers at `scripts/` or `scripts/lib/` only when an external path contract requires that location. Their domain logic lives below `scripts/lib/<domain>/`.
- **Fixtures:** Co-locate small fixture builders with the owning test domain. Put reusable or large fixture trees in `scripts/test/<domain>/fixtures/`.
- **Reference:** Put active operator contracts in `references/`; put historical design material in `docs/archive/`. Keep one authority for each rule.
- **Completion:** Every moved module has one clear domain home, tests mirror that home, imports have no compatibility facade unless an external literal path requires one, and the size/cycle gates pass.

Flat `scripts/lib/` or `scripts/test/` collections are not an accepted destination for domain modules.

## Artifact layout

Use QPO's separation between mutable runs and immutable evidence:

```text
<primary-checkout>/output/<skill>/<subject>/runs/<run-id>/
├── context/
├── source/
├── work/
├── ledger/
└── reports/

skills/<name>/benchmarks/<benchmark>/campaigns/<campaign>/
├── README.md
├── campaign.json
├── frozen-inputs/<case>/<variant>/source/
├── frozen-inputs/<case>/<variant>/ledger/
└── reports/.gitignore
```

- Mutable captures, receipts, workspaces, evaluations, and reports belong under the primary checkout's `output/` tree with a stable subject and run identity.
- Immutable evidence belongs under its owning benchmark campaign after sanitization, hash verification, and review. A fresh clone must contain every verification input.
- Tests write to temporary directories or an explicitly injected fixture root.
- Existing sealed artifact roots remain stable until a separately approved migration replaces their hashes and consumers.

The benchmark README owns its exact source allowlist, output roots, and promotion gates.
