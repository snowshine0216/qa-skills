# Golden backtest v1 — frozen capture operator notes

Stage 4 freezes evidence only. It must not create a QA plan or a measured trial.

For each row in `preparation/capture-manifest.json`, the dispatched provider role
collects the authorized source and writes the declared normalized provider-response
envelope. The role then runs the exact `campaignCaptureWorker.mjs` command embedded
in the relay request. The QPO-owned worker resolves the repository's actual
`HEAD^{commit}`, regenerates the complete campaign contract from that immutable
Git blob, and requires the persisted pin, relay, source contract, role, worker,
and dependency coordinates to match it exactly. It then validates dependency
attestations and the provider response before publishing one deterministic family
output with no-replace semantics.

The child must not write or claim either attestation. After the worker exits, the
Codex parent writes the standard dispatch receipt defined by
`docs/reference/codex-subagent-dispatch.md` and the separate parent-owned output
attestation that binds the output bytes. A later `prepare` invocation accepts both
or remains `PREPARATION_PENDING`.

The final `input_lock` request verifies all ten upstream family outputs and their
parent attestations, materializes the immutable knowledge snapshot, and writes the
canonical per-trial frozen-manifest ledger plus compact `inputs.lock.json`. No
answer-set, Golden plan, defect oracle, credential, or attempt receipt belongs in
any Stage 4 request or frozen artifact.

Before live collection, review the deterministic fixture evidence under
`docs/superpowers/plans/evidence/qpo-capture-worker/`. After live preparation,
require `INPUTS_PREPARED`, then run the input-only verifier and require
`INPUTS_VALID`. Confirm `output/plan-quality/golden-backtest-v1/trials/` does not
exist, review every frozen catalog and digest ledger, and stop at
`INPUT-LOCK-APPROVAL`.

## Stage 4 frozen-input history

The 2026-08-11 capture is pinned to QPO commit
`72a2ad4e9c2ed1045987fd7022cf29fc4cfbb8cb`. Production `prepare` reported
`INPUTS_PREPARED`; production `verify --inputs-only` reported `INPUTS_VALID`;
and no `trials/` directory was created. The tracked `inputs.lock.json` is compact
provenance for the external aggregate lock, six lane locks, source-family
digests, and trial-manifest ledgers. Raw evidence stays under the external output
root.

Raw Jira catalogs and GitHub provider envelopes are complete, parent-attested
audit sources. Each lane lock marks them `audit_only: true` and
`generator_visible: false` with `audit/` targets, so no trial manifest exposes
raw `context/jira.json` or `context/github.json`. Ordinary QPO receives only the
native projections. Jira related-issue projections require cutoff-valid rows and
exclude every `Defect` or `Bug` issue case-insensitively while retaining the root
feature. The independent six-lane audit found zero internal-defect rows across
all 18 manifests; related-row counts per lane are BCVE 60, BCFR 8, and BCED 11.

BCVE-6124 and BCFR-4963 are frozen as net-new features with capability evidence
justified N/A. BCED-5432 is frozen as a Workstation parity port with required
capability evidence. Its design-shadow Figma catalog contains an overview plus
five functionality-level crops for save-location comments, comments-only save,
required-comment enforcement, application control, and environment-enforced
application states.

Wiki knowledge, supplemental Confluence search, XF knowledge, capability, and
deep-research captures are projected into the ordinary QPO artifact contracts.
GitHub capture retains the raw provider ledger for audit and projects the native
summary, traceability, raw-diff index, and one complete repository-qualified
patch per PR. The review index is
`output/plan-quality/golden-backtest-v1/reports/input-digest-ledger.json`.
