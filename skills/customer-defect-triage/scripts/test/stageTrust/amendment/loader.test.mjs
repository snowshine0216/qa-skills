import { expect, it } from "vitest";
import { sha256 } from "../../../lib/sha256.mjs";
import { enrichStage2V2Authority, loadStage2V2Authority } from "../../../lib/stageTrust/amendment/loader.mjs";
import { STAGE_2_CONTRACT_V2, text } from "../../../lib/stageTrust/contract.mjs";
import { validateAmendment } from "../../../lib/stageTrust/amendment/topology.mjs";

it("loads the sealed v2 authority shape consumed by Stage 2 gate commands", async () => {
  const blob = { oid: "a".repeat(40), mode: "100644", type: "blob" };
  const baseline = { schemaVersion: "customer-defect-triage/stage-trust-amendment-baseline/v2", commit: "b".repeat(40), tree: "c".repeat(40),
    priorAmendmentSealSha256: "f".repeat(64), protectedBlobs: { "x.mjs": blob } };
  const successor = { schemaVersion: "customer-defect-triage/stage-trust-amendment-successor/v2", parent: baseline.commit, commit: "d".repeat(40),
    tree: "e".repeat(40), protectedBlobs: { "x.mjs": blob } };
  const contract = { schemaVersion: "customer-defect-triage/stage-trust-amendment-contract/v2", baselineProtectedPaths: ["x.mjs"],
    protectedPaths: ["x.mjs"], changedPaths: ["x.mjs"], realEvidenceVersion: "attempts/v2", stage2Contract: {} };
  const files = { "baseline.json": JSON.stringify(baseline), "successor.json": JSON.stringify(successor), "contract.json": JSON.stringify(contract) };
  const verification = { schemaVersion: "customer-defect-triage/stage-trust-amendment-verification/v2", status: "green",
    baselineSha256: sha256(files["baseline.json"]), successorSha256: sha256(files["successor.json"]), contractSha256: sha256(files["contract.json"]) };
  files["verification.json"] = JSON.stringify(verification);
  const approval = { schemaVersion: "customer-defect-triage/stage-trust-amendment-approval/v2", approvedBy: "xuyin", approvalScope: "trust-amendment",
    baselineSha256: verification.baselineSha256, successorSha256: verification.successorSha256, contractSha256: verification.contractSha256,
    verificationSha256: sha256(files["verification.json"]) };
  files["approval.json"] = JSON.stringify(approval);
  files["seal.json"] = JSON.stringify({ schemaVersion: "customer-defect-triage/stage-trust-amendment-seal/v2", status: "green",
    baselineSha256: approval.baselineSha256, successorSha256: approval.successorSha256, contractSha256: approval.contractSha256,
    verificationSha256: approval.verificationSha256, approvalSha256: sha256(files["approval.json"]) });
  const prior = { authority: { amendment: { version: "stage-2-trust-amendment/v1", seal: { sha256: "f".repeat(64) } }, rateAuthority: { blob: "a".repeat(40) } } };
  const result = await enrichStage2V2Authority({ prior, files, priorSealSha256: "f".repeat(64), currentHead: successor.commit }, {
    commitTree: async (commit) => commit === baseline.commit ? baseline.tree : successor.tree,
    isFirstParentAncestor: async () => true,
    changedPathsRange: async () => ["x.mjs"],
    entryAtCommit: async () => blob,
  });
  expect(result.authority.amendment).toMatchObject({ version: "stage-2-trust-amendment/v2", successorCommit: successor.commit });
});

it("validates v1 at its sealed successor boundary before applying changed v2 bytes at current HEAD", async () => {
  const oldBlob = { oid: "1".repeat(40), mode: "100644", type: "blob" };
  const newBlob = { oid: "2".repeat(40), mode: "100644", type: "blob" };
  const v1Commit = "1".repeat(40), baselineCommit = "b".repeat(40), currentHead = "d".repeat(40);
  const baseline = { schemaVersion: "customer-defect-triage/stage-trust-amendment-baseline/v2", commit: baselineCommit, tree: "c".repeat(40),
    priorAmendmentSealSha256: sha256("v1-seal"), protectedBlobs: { "changed.mjs": oldBlob } };
  const successor = { schemaVersion: "customer-defect-triage/stage-trust-amendment-successor/v2", parent: baselineCommit, commit: currentHead,
    tree: "e".repeat(40), protectedBlobs: { "changed.mjs": newBlob } };
  const contract = { schemaVersion: "customer-defect-triage/stage-trust-amendment-contract/v2", baselineProtectedPaths: ["changed.mjs"],
    protectedPaths: ["changed.mjs"], changedPaths: ["changed.mjs"], realEvidenceVersion: "attempts/v2", stage2Contract: {} };
  const files = { "baseline.json": JSON.stringify(baseline), "successor.json": JSON.stringify(successor), "contract.json": JSON.stringify(contract) };
  const verification = { schemaVersion: "customer-defect-triage/stage-trust-amendment-verification/v2", status: "green",
    baselineSha256: sha256(files["baseline.json"]), successorSha256: sha256(files["successor.json"]), contractSha256: sha256(files["contract.json"]) };
  files["verification.json"] = JSON.stringify(verification);
  const approval = { schemaVersion: "customer-defect-triage/stage-trust-amendment-approval/v2", approvedBy: "xuyin", approvalScope: "trust-amendment",
    baselineSha256: verification.baselineSha256, successorSha256: verification.successorSha256, contractSha256: verification.contractSha256,
    verificationSha256: sha256(files["verification.json"]) };
  files["approval.json"] = JSON.stringify(approval);
  files["seal.json"] = JSON.stringify({ schemaVersion: "customer-defect-triage/stage-trust-amendment-seal/v2", status: "green",
    baselineSha256: approval.baselineSha256, successorSha256: approval.successorSha256, contractSha256: approval.contractSha256,
    verificationSha256: approval.verificationSha256, approvalSha256: sha256(files["approval.json"]) });
  const v1Successor = { schemaVersion: "customer-defect-triage/stage-trust-amendment-successor/v1", parent: "0".repeat(40),
    commit: v1Commit, tree: "3".repeat(40), protectedBlobs: { "changed.mjs": oldBlob } };
  const v1Baseline = { schemaVersion: "customer-defect-triage/stage-trust-amendment-baseline/v1", commit: "0".repeat(40), tree: "4".repeat(40),
    oldTransitionSealSha256: sha256("old-seal"), oldTransitionSuccessor: "5".repeat(40), protectedBlobs: { "changed.mjs": oldBlob } };
  const v1Contract = { schemaVersion: "customer-defect-triage/stage-trust-amendment-contract/v1", baselineProtectedPaths: ["changed.mjs"],
    protectedPaths: ["changed.mjs"], changedPaths: ["changed.mjs"], realEvidenceVersion: "v2", stage2Contract: STAGE_2_CONTRACT_V2 };
  const v1Docs = { baseline: v1Baseline, successor: v1Successor, contract: v1Contract };
  v1Docs.verification = { schemaVersion: "customer-defect-triage/stage-trust-amendment-verification/v1", status: "green",
    baselineSha256: sha256(text(v1Baseline)), successorSha256: sha256(text(v1Successor)), contractSha256: sha256(text(v1Contract)) };
  v1Docs.approval = { schemaVersion: "customer-defect-triage/stage-trust-amendment-approval/v1", approvedBy: "xuyin", approvalScope: "trust-amendment",
    baselineSha256: v1Docs.verification.baselineSha256, successorSha256: v1Docs.verification.successorSha256,
    contractSha256: v1Docs.verification.contractSha256, verificationSha256: sha256(text(v1Docs.verification)) };
  v1Docs.seal = { schemaVersion: "customer-defect-triage/stage-trust-amendment-seal/v1", status: "green",
    baselineSha256: v1Docs.approval.baselineSha256, successorSha256: v1Docs.approval.successorSha256,
    contractSha256: v1Docs.approval.contractSha256, verificationSha256: v1Docs.approval.verificationSha256,
    approvalSha256: sha256(text(v1Docs.approval)) };
  const paths = { root: "/canonical", amendment: "/canonical/v1", amendmentV2: "/canonical/v2" };
  const fs = {
    assertSafePath: async () => undefined,
    directoryMetadata: async () => ({ isDirectory: true, isSymbolicLink: false, mode: 0o40500, uid: process.getuid?.() }),
    listFiles: async () => Object.keys(files),
    fileMetadata: async () => ({ isFile: true, isSymbolicLink: false, nlink: 1, mode: 0o100400, uid: process.getuid?.() }),
    readBound: async (_root, path) => path === `${paths.amendment}/seal.json` ? "v1-seal" : files[path.split("/").at(-1)],
    readDocument: async () => ({ value: v1Successor, text: JSON.stringify(v1Successor) }),
    commitTree: async (commit) => commit === baselineCommit ? baseline.tree : successor.tree,
    isFirstParentAncestor: async () => true,
    changedPathsRange: async () => ["changed.mjs"],
    entryAtCommit: async (commit) => commit === baselineCommit ? oldBlob : newBlob,
    verifyRepositoryMap: async () => undefined,
  };
  let priorInput;
  const prior = { authority: { amendment: { version: "stage-2-trust-amendment/v1", successorCommit: v1Commit }, rateAuthority: {} } };
  const v1Deps = { approvedBaseline: v1Baseline.commit, baselineProtectedPaths: ["changed.mjs"], protectedPaths: ["changed.mjs"],
    changedPathsExpected: ["changed.mjs"], oldTransitionDirectory: "/canonical/transition", amendmentDirectory: paths.amendment,
    assertImmutableDirectory: async () => undefined, listFiles: async () => Object.keys(v1Docs).map((name) => `${name}.json`),
    readDocument: async (name) => ({ value: v1Docs[name.replace(".json", "")], text: text(v1Docs[name.replace(".json", "")]) }),
    commitParent: async () => v1Baseline.commit, commitParents: async () => [v1Baseline.commit],
    commitTree: async (commit) => commit === v1Baseline.commit ? v1Baseline.tree : v1Successor.tree,
    changedPaths: async () => ["changed.mjs"], entryAtCommit: async () => oldBlob, isFirstParentAncestor: async () => true,
    worktreeStatus: async () => "", verifyRepositoryFiles: async () => undefined,
    validateOldTransition: async () => ({ successorCommit: v1Baseline.oldTransitionSuccessor }),
    readOldSeal: async () => "old-seal", hashText: sha256 };
  const result = await loadStage2V2Authority({ fs, paths, currentHead, transitionDeps: {} }, {
    loadPrior: async (input) => {
      priorInput = input;
      await validateAmendment({ stage: 2, currentHead: input.authorityHead }, v1Deps);
      return prior;
    },
  });
  expect(priorInput).toMatchObject({ authorityHead: v1Commit, currentHead });
  expect(result.authority.amendment).toMatchObject({ version: "stage-2-trust-amendment/v2", successorCommit: currentHead });
  await expect(loadStage2V2Authority({ fs, paths, currentHead, transitionDeps: {} }, {
    loadPrior: async () => ({ authority: { amendment: { successorCommit: "9".repeat(40) } } }),
  })).rejects.toThrow("REAL_E2_AMENDMENT_AUTHORITY_REQUIRED");
  v1Docs.approval = { ...v1Docs.approval, approvedBy: "tampered" };
  await expect(loadStage2V2Authority({ fs, paths, currentHead, transitionDeps: {} }, {
    loadPrior: async (input) => {
      await validateAmendment({ stage: 2, currentHead: input.authorityHead }, v1Deps);
      return prior;
    },
  })).rejects.toThrow("AMENDMENT_APPROVAL_INVALID");
  v1Docs.approval = { ...v1Docs.approval, approvedBy: "xuyin" };
  files["successor.json"] = `${files["successor.json"]} `;
  await expect(loadStage2V2Authority({ fs, paths, currentHead, transitionDeps: {} }, { loadPrior: async () => prior }))
    .rejects.toThrow("AMENDMENT_V2_INVALID");
});
