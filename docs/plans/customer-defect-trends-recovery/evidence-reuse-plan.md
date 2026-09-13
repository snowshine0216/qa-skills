# Plan: preserve Stage 0 evidence through reviewed deltas

## Context (required)

The user requires completion without repeating evidence unrelated to each change. The 2026-09-12 recovery handoff preserves the completed full Stage 0 baseline and identifies the remaining mirror correction and evidence lifecycle defect. Current `tools/cdt-recovery/scripts/lib/evidence/closureEvidence.mjs` (`identityPacket`) places candidate commit/tree in the whole evidence digest; `receipts.mjs` (`bindingIssues`) compares global bindings; `contract/transition.mjs` (`reduceStageEvent`) clears every receipt on identity changes. These are current source observations, not inferred from historical failures.

The existing baseline remains immutable. A commit identifies where evidence originated; its input manifest determines whether the evidence still proves the claim. No Stage 1 work begins in this session.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Validity identity | Per-evidence canonical dependency manifest, separate candidate provenance | Whole-commit invalidation | v2 reader and audited migration |
| Dependency completeness | Exact files/modes and transitive runner/config/runtime/toolchain/fixture/schema/claim dependencies; independently reviewed | Guess by file extension | Scoped recapture if omitted dependencies are found |
| Historical reuse | Immutable baseline and ordered hash-linked deltas | Rewrite receipt bindings | Preserve old bytes; append corrected delta |
| Terminal metadata | Frozen execution packet digest plus separately verified metadata hashes and reachability | Self-referential commit digest | Separate post-merge verifier |
| Migration | Explicit audited v1 import when dependencies can be reconstructed; otherwise scoped recapture | Trust old candidate label alone | Affected artifacts recaptured only |

## Assumptions & open questions (required)

The user explicitly authorized completing this plan and Stage 0 in the follow-up message “so finsh the plan as well as stage0 in 5-min”. This covers implementation and closure on the existing integration branches. Preserve the protected foreign index and actual evidence requirements.

**Personal workflow work item:** S0.P1 is now represented directly in the canonical Stage 0 `implementation-plan/v1` packet. That existing packet uses `/Users/xuyin/.codex/worktrees` as its checkout root and already supports both `a2cf/qa-skills/` and `cdt-stage-workflow-s0-agents/` paths. S0.D2 has typed dependencies on S0.D1 and S0.P1. No separate external packet is required. The personal implementation, focused tests and fresh installation proof remain required before closure.

## Out of scope (required)

Stage 1 dashboard work, protected branch merges, broad repository baseline runs, unrelated foreign edits, and changing historical artifact or acceptance bytes.

## Numbered work items (required)

1. **S0.D1 — immutable input identities and delta validation** — R06/R11/R15; [packet](evidence-reuse-work-items.json). Implementer owns only its listed evidence modules/tests. Exact diff coverage includes committed, staged, unstaged, untracked, deletion and mode/symlink changes. Independent reviewers classify every path; uncovered or ambiguous changes block.
2. **S0.D2 — compose closure and retain claim acceptance** — R06/R11/R15; [packet](evidence-reuse-work-items.json). Implementer owns only its listed gate, approval, dispatch and transition modules/tests and contract packet edits. Depends on S0.D1 and the S0.P1 in the canonical cross-repository packet.

Do not use `browserCapture.mjs` to re-adapt old captures with current bindings. Consume original artifact hashes. `approval.mjs` must retain acceptance for unchanged evidence-specific claims while obtaining any required fresh aggregate authorization over the final composed packet. Changed claims require new acceptance. Gate/impact-policy changes require independent trust review, their own tests and configured pre-push; the validator cannot exempt itself.

The final mapping is: agent changes rerun mirror/generator/model/affected contract tests and authoritative pre-push; UI changes rerun affected browser journeys and acceptance; personal files rerun personal tests and installation; ownership changes require inventory deltas; ordinary metadata changes require hash/schema/lineage checks. Reuse is allowed only when all corresponding manifests remain identical.

## Planning readiness reviews (required)

### Cold implementer review

Independent cold review completed and resolved all design findings; see `evidence-reuse-review.md`. The personal work item is incorporated into the existing cross-repository Stage 0 packet before final closure validation.

### Cross-stage contract review

Independent cross-stage review completed: consumer ownership and terminal separation findings are resolved; the explicit personal implementation remains required. Final code/delta review verifies the implemented contracts.

## Stage closure gate hook (required for staged work)

This is an amendment, not a replacement executable dispatch packet. S0.D2 must regenerate the existing Stage 0 execution packet with the approved amendment and the existing literal read-only closure hook, binding its exact plan/packet/contract digests. No placeholder hook may execute. The hook must return `cdt-stage-gate-result/v1`, `ready`, Stage `0`, gate `stage-evidence`, matching plan/packet/contract digests and empty issues. The immutable execution digest is distinct from subsequent terminal metadata digest and reachability proof. Until that packet exists this plan cannot be used as a closure authorization.

## Stages

Only Stage 0 remains active. QA stage `codex/cdt-recovery-s0` integrates only into `codex/cdt-recovery`; personal stage integrates only into `codex/cdt-stage-workflow`.

### Stage 0 — finish evidence lifecycle and close existing work

**Milestone:** independently reviewed deltas preserve unchanged immutable proof, rerun every affected claim, and close the existing stage through verified integration/handoff without restarting evidence.

**Work items:** S0.D1, S0.D2, S0.P1, and the existing authorized agent-mirror correction. Existing Stage 0 IDs remain; the parent must reconcile these supplemental IDs into the approved stage contract before dispatch.

**Automated verification (blocking)**

| ID | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Dependency/chain regression | `npx vitest run tools/cdt-recovery/test/evidence/evidenceLineage.test.mjs` | All named positive/negative fixtures pass |
| A2 | Gate and existing trust regressions | `npx vitest run tools/cdt-recovery/test/evidence/ tools/cdt-recovery/test/contract/` | No failures, mandatory cases discovered |
| A3 | Authoritative pre-push scope | `npx vitest run lib/tests/ lib/run-trace/tests/ test-support/tests/ tools/run-dashboard/tests/` | No failures; preserve output with candidate/input manifests |
| A4 | Personal changed workflow | `node --test /Users/xuyin/.agents/skills/stage-done/tests/validate-trace.test.mjs /Users/xuyin/.agents/skills/stage-done/tests/validate-trace-hardening.test.mjs` | All pass plus fresh installed-byte manifest matches changed candidate |

**Eyeball verification (pre-captured)**

| ID | What to inspect | How to get there | What good looks like | Evidence |
|---|---|---|---|---|
| E1 | Independent impact review | Open final delta report beneath primary checkout `output/customer-defect-trends/recovery/2026-09-12-stage0-evidence/s0/` | Every exact changed path has a reviewed impact; all reused hashes match untouched original artifacts; affected claims have actual new proof | Proposed `delta-review.json` beside existing baseline |
| E2 | Existing accepted visual proof | Open existing `planning-workflow-review.html` in the same evidence root | Acceptance retained only if renderer, viewport, fixture, visible claim and source manifests are unchanged; any changed input has replacement proof | Existing accepted HTML plus explicit no-visual-impact attestation |

**Coverage map**

| Milestone claim | Proof |
|---|---|
| Unchanged proof survives new commits | A1, A2, E1, E2 |
| All affected evidence is rerun | A1, A3, A4, E1 |
| Historical bytes cannot be relabeled or tampered | A1, A2, E1 |
| Safe integration/handoff and unchanged hard gates | A2 and final literal closure hook plus post-merge reachability receipt |

## Rollback and execution order

Preserve immutable baseline and protected staged digest first. Finish the bounded agent mirror fix. The user authorized this reviewed amendment and the combined personal/QA work in the follow-up message. Implement S0.D1, then S0.D2 and personal compatibility. Run focused tests and configured pre-push once after final source edits, classify all deltas, reuse unchanged artifacts, capture new personal installation if changed, regenerate independent reviews, and run composed closure. Merge each stage only into its agreed integration branch. Commit terminal metadata once, verify hashes and reachability, refresh the handoff, provide Stage 1 fresh-session prompt, and stop. A failure after merge enters transition repair without another merge. Rollback disables v2 closure and preserves all baseline/delta history; it never marks invalid v2 evidence accepted via the old reader.

## Consumer routes and exact v2 value constraints

S0.D2 also owns existing `evidence/packet.mjs`, `evidence/browserCapture.mjs`, `evidence/installation.mjs`, `evidence/runtime.mjs` and `git/readState.mjs` beneath `tools/cdt-recovery/scripts/lib/`. `validatePacketArtifact` gets an explicit v2 projection over verified effective evidence; its current v1 global projection remains unchanged. The capture adapter is used only for newly executed captures; v2 historical reuse directly consumes immutable capture artifacts and verified original manifests. Installation v2 validates actual file/mode/symlink/installer manifests against current bytes while preserving old candidate provenance; changed personal files require new installation proof. Runtime/readState must produce or verify exact Git diff and dirty snapshots independently of the submitter's impact classifications. Reusable evidence identity never substitutes for exact currently accepted HEAD, branch topology or protected index identity.

Canonical v2 values have these required types: `schema` is literal `cdt-evidence-lineage/v2`; `stageId` is nonempty string; `baseline` is `{artifact:{path:string,sha256:hex64}, candidate:{commit:gitOid,tree:gitOid}, manifests:Manifest[], acceptanceRefs:Artifact[]}`. `Manifest` is `{evidenceId:string, inputs:[{path:string,sha256:hex64,mode:string,kind:string}], commandDigest:hex64, configDigest:hex64, runtimeDigest:hex64, toolchainDigest:hex64, fixturesDigest:hex64, schemaDigest:hex64, claimDigest:hex64, digest:hex64}`. Paths are canonical relative to the explicitly identified repository or artifact root; symlink target and executable mode are inputs; empty/missing dependency sets are invalid unless the reviewer attests the claim has no such dependencies.

A `delta` is `{sequence:positiveInteger, previousDigest:hex64, from:{commit:gitOid,tree:gitOid,inventoryDigest:hex64}, to:{commit:gitOid,tree:gitOid,inventoryDigest:hex64}, changes:[{path:string,oldPath:string|null,oldSha256:hex64|null,newSha256:hex64|null,oldMode:string|null,newMode:string|null}], dispositions:[{path:string,evidenceIds:string[],reason:string}], reruns:[{evidenceId:string,receipt:Artifact,manifestDigest:hex64}], reused:[{evidenceId:string,receipt:Artifact,manifestDigest:hex64,acceptanceRefs:Artifact[]}], reviewer:{identity:string,independent:true,decision:'accepted',report:Artifact}, digest:hex64}`. Changes and dispositions have unique exact path coverage; rename pairs and deletion/mode changes are validated against authoritative Git plus dirty inventory. A changed dependency cannot be classified unaffected; reviewer acceptance does not override manifest mismatch. Every `Artifact` is `{path:string,sha256:hex64}` and every referenced byte must exist and hash correctly. `gitOid` uses the repository's actual object format. Canonical digests exclude only their own `digest` field and order dependency paths by bytes; chain arrays preserve sequence. An initial baseline digest is the first `previousDigest`.

Premerge execution gate output remains the existing typed result over the frozen packet and composed evidence. **Postmerge** terminal validator emits `{schema:'cdt-terminal-metadata/v1',executionPacketDigest:hex64,acceptedHead:gitOid,mergeCommit:gitOid,metadata:[Artifact],reachable:true,digest:hex64}`; it validates exact allowed metadata-only delta, merge reachability and bytes. It does not feed its own digest into the premerge packet. A later consumer verifies this postmerge record rather than requiring a commit to contain its own identifier.

Independent reviewers identified consumer ownership, external personal migration, authoritative diff acquisition, and premerge/postmerge separation as material. The additions above specify the intended resolutions. **Design re-review completed. The canonical packet includes S0.P1; final implementation tests and independent code/delta review remain closure gates.**

Pure API boundaries: `resolveEvidenceInputs({evidenceId, declaredInputs, authoritativeSnapshot, environment}) -> {manifest, issues}` validates declared dependency completeness using independently reviewed runner/import dependency inventory; no filesystem I/O occurs inside it. `validateEvidenceLineage({baseline, deltas, artifactsByHash, authoritativeTransitions, currentManifests}) -> {valid, effectiveEvidence, affectedIds, issues}` consumes bytes and Git facts acquired by runtime boundaries. `validateTerminalMetadata({frozenExecution, metadataDelta, authoritativeGit, artifactBytes}) -> {valid, receipt, issues}` runs only after the successful merge. Tests inject real fixture facts through these interfaces and include falsified caller facts rejected by the runtime adapter.
