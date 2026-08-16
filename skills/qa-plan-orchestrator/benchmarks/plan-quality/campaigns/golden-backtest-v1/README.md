# Golden backtest v1 — frozen capture operator notes

## Artifact locations

The production staging root is always the primary checkout's
`/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/`.
Invoking from a linked or Codex-managed worktree does not change that location,
and `PLAN_QUALITY_OUTPUT_ROOT` cannot redirect production writes elsewhere.

The reviewable immutable corpus is tracked at
`skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs/`.
Its schema-v2 lock, receipt, and digest ledger use repository-relative
coordinates. Provider responses and mutable relay state stay in primary-checkout
staging; only the allowlisted, secret-scanned projection is published.

## Reusable case preparation command

Prepare one configured case with an explicit hash-bound request and recapture
authorization:

```bash
npm run eval:plan-quality -- prepare \
  --campaign golden-backtest-v1 \
  --case BCVE-6124 \
  --capture-request /absolute/path/to/capture-request.json \
  --capture-authorization /absolute/path/to/capture-authorization.json
```

The request declares `jira_key`, `as_of`, `feature_decision`, `design_url`, and
either a Figma URL plus the complete approved `view_ids` or a justified Figma
N/A. `research_hints` is optional; when omitted, the committed campaign selector
task remains authoritative. The authorization must bind the request digest and
name the configured `unified` lane plus the exact ordered capture families:
`jira_catalog`, `github_eligible_capture`, `confluence_se`, `figma`,
`wiki_knowledge`, `capability`, `knowledge_pack`, `deep_research`,
`supplemental_research`, `xf_knowledge`, and `input_lock`.

The command persists no-replace request, authorization, selector provenance,
and the 11 case contracts below `preparation/cases/<KEY>/`. It emits the
canonical relay manifest used by capture workers and never publishes a partial
campaign lock or creates a trial. Re-run the same command after each completed
relay request to advance that case. A new future case must first be added to and
committed in `campaign.json`; workers verify the case contract against that
pinned Git object.

Stage 2 freezes evidence only. It must not create a QA plan or a measured trial.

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
canonical per-trial frozen-manifest ledger. Campaign-wide `prepare` publishes all
three complete unified case packages to the tracked corpus and issues the portable lock. No
answer-set, Golden plan, defect oracle, credential, or attempt receipt belongs in
any Stage 2 request or frozen artifact.

Before live collection, review the deterministic fixture evidence under
`docs/superpowers/plans/evidence/qpo-capture-worker/`. After live preparation,
require `INPUTS_PREPARED`, then run the input-only verifier and require
`INPUTS_VALID`. Confirm `output/plan-quality/golden-backtest-v1/trials/` does not
exist, review every frozen catalog and digest ledger, and stop at
`INPUT-LOCK-APPROVAL`.

## Superseded frozen-input history

The first 2026-08-11 capture was pinned to QPO commit
`72a2ad4e9c2ed1045987fd7022cf29fc4cfbb8cb` and passed input verification, but
its gitignored worktree-local corpus was deleted during worktree archive cleanup.
The absolute-path lock that survived is superseded.

The 2026-08-11 unified recapture was pinned to QPO commit
`813ad29ccbd4034040e2710e371dcdc00ff02128` with lock digest
`03f2616394f24c0ea9d2f03a9cd7d76bda76e35570c89b1e658a505274b250fc` and
corpus-tree digest
`f7b80a4a18affd9a629e6748521563e5dc2a78b2785c59111bac4833eea0ddaf`. That
generator pin predates forward-only review, ownership-aware convergence, and
the causal-runtime prevention stages. A pin-only rewrite on 2026-08-13 moved
lock-owned `qpo_commit` to
`c7ba95e616c3045425c3b4adcbadafedf85288f7` (r5+r6). Family payloads were not
recaptured. That successor lock digest
`488f9638a34f3c75553ea7c91f173da3f82e40cde29256be2c4d401ecf2a6425` / tree
`50d8f5ef2e412f1b47ae1609a1112525c8fdccb436cc43fca765123d111b299a` is now
superseded. A 2026-08-15 rematerialize copied the BCED research body
`0e26901337dd6cf14b56b5c9f05f3c3159cea42b5b2663c001573b5a35d7a482` onto a
distinct supplemental `source_path` so exact evaluation can key mappings
one-to-one. `qpo_commit` stayed
`c7ba95e616c3045425c3b4adcbadafedf85288f7`. Family payloads were not
recaptured. The successor lock digest is
`189f6d369bb32fc7ba7917af6acb82820c51f735a3eb61a988cfa95cb1ddaa12` and the
successor corpus-tree digest is
`a23c93106fe4ba6a3da3e94bb6a36d0140586b49da25660775ecb8ca7cff1880`.

The replacement capture must publish the complete sanitized corpus here, pass
`verify-frozen-corpus.mjs`, and pass clean-checkout replay before new
`INPUT-LOCK-APPROVAL`.

Raw Jira catalogs and GitHub provider envelopes are complete, parent-attested
audit sources. Each case lock marks them `audit_only: true` and
`generator_visible: false` with `audit/` targets, so no trial manifest exposes
raw `context/jira.json` or `context/github.json`. Ordinary QPO receives only the
native projections. Jira related-issue projections require cutoff-valid rows and
exclude every `Defect` or `Bug` issue case-insensitively while retaining the root
feature. The previous two-lane corpus is superseded and is not an active input;
Stage 2 replaces it with nine unified manifests before any canary or measured run.

BCVE-6124 and BCFR-4963 retain net-new feature decisions. BCED-5432 retains its
Workstation parity-port decision. Their unified evidence packages must be
recaptured and reviewed before the portable input lock is approved.

Wiki knowledge, supplemental Confluence search, XF knowledge, capability, and
deep-research captures are projected into the ordinary QPO artifact contracts.
GitHub capture retains the raw provider ledger for audit and projects the native
summary, traceability, raw-diff index, and one complete repository-qualified
patch per PR. The committed review index is
[review/README.md](review/README.md); the portable file-level inventory is
[input-digest-ledger.json](input-digest-ledger.json).
