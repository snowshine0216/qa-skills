import { expect, it } from "vitest";
import { sha256 } from "../../../lib/sha256.mjs";
import { enrichStage2V2Authority } from "../../../lib/stageTrust/amendment/loader.mjs";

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
