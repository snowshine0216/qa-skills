import { expect, it } from "vitest";
import { sha256 } from "../../../lib/sha256.mjs";
import { text, STAGE_2_CONTRACT_V5 } from "../../../lib/stageTrust/contract.mjs";
import { loadStage2V5Authority } from "../../../lib/stageTrust/amendment/loader.mjs";

const blob = { oid: "a".repeat(40), mode: "100644", type: "blob" };
const packageWithoutHistoricalPath = () => {
  const baseline = { schemaVersion: "customer-defect-triage/stage-trust-amendment-baseline/v5", commit: "b".repeat(40), tree: "c".repeat(40),
    priorAmendmentSealSha256: sha256("v4-seal"), protectedBlobs: { "changed.mjs": blob } };
  const successor = { schemaVersion: "customer-defect-triage/stage-trust-amendment-successor/v5", parent: baseline.commit, commit: "d".repeat(40),
    tree: "e".repeat(40), protectedBlobs: { "changed.mjs": blob } };
  const contract = { schemaVersion: "customer-defect-triage/stage-trust-amendment-contract/v5", baselineProtectedPaths: ["changed.mjs"],
    protectedPaths: ["changed.mjs"], changedPaths: ["changed.mjs"], realEvidenceVersion: "attempts/v5", stage2Contract: STAGE_2_CONTRACT_V5 };
  const files = Object.fromEntries(Object.entries({ baseline, successor, contract }).map(([name, value]) => [`${name}.json`, text(value)]));
  const verification = { schemaVersion: "customer-defect-triage/stage-trust-amendment-verification/v5", status: "green",
    baselineSha256: sha256(files["baseline.json"]), successorSha256: sha256(files["successor.json"]), contractSha256: sha256(files["contract.json"]) };
  files["verification.json"] = text(verification);
  const approval = { schemaVersion: "customer-defect-triage/stage-trust-amendment-approval/v5", approvedBy: "xuyin", approvalScope: "trust-amendment",
    baselineSha256: verification.baselineSha256, successorSha256: verification.successorSha256, contractSha256: verification.contractSha256,
    verificationSha256: sha256(files["verification.json"]) };
  files["approval.json"] = text(approval);
  files["seal.json"] = text({ schemaVersion: "customer-defect-triage/stage-trust-amendment-seal/v5", status: "green",
    baselineSha256: verification.baselineSha256, successorSha256: verification.successorSha256, contractSha256: verification.contractSha256,
    verificationSha256: approval.verificationSha256, approvalSha256: sha256(files["approval.json"]) });
  return files;
};

it("rejects a restored v5 package that omits an authenticated historical-only path", async () => {
  const files = packageWithoutHistoricalPath(), paths = { root: "/safe", amendment: "/safe/v1", amendmentV4: "/safe/v4", amendmentV5: "/safe/v5" };
  const fs = { assertSafePath: async () => undefined, directoryMetadata: async () => ({ isDirectory: true, isSymbolicLink: false, mode: 0o40500, uid: process.getuid?.() }),
    listFiles: async () => Object.keys(files), fileMetadata: async () => ({ isFile: true, isSymbolicLink: false, nlink: 1, mode: 0o100400, uid: process.getuid?.() }),
    readBound: async (_root, path) => path.endsWith("v4/seal.json") ? "v4-seal" : files[path.split("/").at(-1)],
    readDocument: async () => ({ value: { commit: "1".repeat(40) } }), commitTree: async (commit) => commit === "b".repeat(40) ? "c".repeat(40) : "e".repeat(40),
    isFirstParentAncestor: async () => true, changedPathsRange: async () => ["changed.mjs"], entryAtCommit: async () => blob, verifyRepositoryMap: async () => undefined };
  const prior = { authority: { amendment: { version: "stage-2-trust-amendment/v4", successorCommit: "b".repeat(40), successorTree: "c".repeat(40) } },
    protectedPaths: ["historical-only.mjs"] };
  await expect(loadStage2V5Authority({ fs, paths, currentHead: "d".repeat(40), transitionDeps: {} }, {
    loadPrior: async () => prior, loadEvidence: async () => ({ authority: { amendment: {} } }),
  })).rejects.toThrow("AMENDMENT_V5_INVALID");
});
