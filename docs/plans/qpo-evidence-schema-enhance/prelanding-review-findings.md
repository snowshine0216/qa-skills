# Evidence schema v3 pre-landing findings

Date: 2026-08-02

## Findings and dispositions

| Severity | Finding | Disposition |
|---|---|---|
| P0 | Typed-only cutoff and closure validation were not wired into production contract validation. | Fixed: execution-contract v3 rejects legacy schemas, and recorded closure payloads are validated by `validateExecutionContract`. Frozen v1/v2 contracts remain readable. |
| P0 | Optional-only entries allowed an empty submission to pass. | Fixed: all required fields, artifacts, assertions, and redaction rules must be active; a canonical required `result` field is mandatory. |
| P1 | Missing template IDs became `undefined-<campaign>`. | Fixed: missing IDs remain missing so schema validation rejects them. |
| P1 | Artifact kinds and redaction proof references were self-attested. | Fixed: submitted artifact kinds must match the schema and resolvable artifact metadata; redaction proofs require resolvable artifact references. |
| P0 | Contract schema-version downgrade could re-enable legacy evidence. | Fixed: legacy compatibility requires explicit trusted caller context and is never inferred from editable contract data. |
| P0 | A closure could self-attest its available artifact registry. | Fixed: artifact availability is verifier-owned context; embedded registries are rejected. |
| P1 | Nested field constraints, route scope, and ID uniqueness were not enforced. | Fixed: supported constraints execute at close, unsupported keywords fail schema validation, and contract validation binds scope plus unique IDs. |
| P1 | Nested item schemas could declare ignored constraints. | Fixed: field descriptors are recursively validated; unknown keywords and malformed enum/minimum/format constraints fail closed. |
| P1 | Trusted re-promotion did not opt into frozen v1/v2 compatibility. | Fixed: only the existing-sidecar reader explicitly enables legacy parsing for pre-v3 contracts; new emission remains strict. |
| P0 | Existing-sidecar version downgrades could trigger compatibility mode. | Fixed: ordinary production reads never infer compatibility from sidecar data; only explicit migration callers may opt in. |
| P1 | Planner revalidation lacked artifact authority for recorded closures. | Fixed: planner contracts reject closure state; qa-browser-test preserves gate schemas and validates typed evidence at `record-manual-gate` against run-local files. |
| P0 | Typed negative verdicts were confused with invalid evidence. | Fixed: closure validation reports structural validity separately from pass/fail/blocked outcome, and the CLI requires status/verdict agreement. |
| P0 | Schema-v3 manifests could fall back when gate metadata was absent. | Fixed: v3 close requires a matching typed gate; only explicitly legacy manifests use attributed free text. |
| P1 | Evidence files lacked immutable identity and content checks. | Fixed: canonical contained files are read once, and journal records include canonical paths, sizes, kinds, and SHA-256 digests. |
| P1 | Submitted evidence JSON was not integrity-bound to the journal. | Fixed: the canonical submission is journaled with SHA-256, size, and an explicit `evidence-submission` kind. |
| P1 | Screenshot validation accepted signature-only files. | Fixed: PNG/JPEG evidence requires valid dimensions and structural image markers; signature-only payloads are rejected by regression coverage. |

## Review outcome

The initial adversarial verdict was `BREAKS`. All listed findings were addressed before shipping and are covered by focused regression tests.
