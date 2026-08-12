import { expect, it } from "vitest";
import { AMENDMENT_FILES, captureSuccessorAmendment, reviewSuccessorAmendment, validateSuccessorAmendment, validateSuccessorRepositoryAuthority, verifySuccessorAmendment } from "../../../lib/stageTrust/amendment/successor.mjs";
import { sha256 } from "../../../lib/sha256.mjs";

it("requires an append-only v2 package chained to the immutable v1 seal", async () => {
  const priorSeal = "f".repeat(64), files = Object.fromEntries(AMENDMENT_FILES.map((name) => [name, "{}"]));
  expect(() => validateSuccessorAmendment({ files, priorSealSha256: priorSeal })).toThrow("AMENDMENT_V2_INVALID");
  expect(AMENDMENT_FILES).toHaveLength(6);
});

it("rejects malformed v2 authority before publishing a green verification", async () => {
  const files = Object.fromEntries(AMENDMENT_FILES.slice(0, 3).map((name) => [name, "{}"]));
  const writePackage = async () => { throw new Error("must not write"); };
  await expect(verifySuccessorAmendment({ priorSealSha256: "f".repeat(64) }, {
    readFiles: async () => files, writePackage,
  })).rejects.toThrow("AMENDMENT_V2_INVALID");
});

const amendmentPackage = (schemas = {}) => {
  const blob = { oid: "a".repeat(40), mode: "100644", type: "blob" };
  const baseline = { schemaVersion: "customer-defect-triage/stage-trust-amendment-baseline/v2", commit: "b".repeat(40), tree: "c".repeat(40), priorAmendmentSealSha256: "f".repeat(64), protectedBlobs: { "x.mjs": blob } };
  const successor = { schemaVersion: "customer-defect-triage/stage-trust-amendment-successor/v2", parent: baseline.commit, commit: "d".repeat(40), tree: "e".repeat(40), protectedBlobs: { "x.mjs": blob } };
  const contract = { schemaVersion: "customer-defect-triage/stage-trust-amendment-contract/v2", baselineProtectedPaths: ["x.mjs"], protectedPaths: ["x.mjs"], changedPaths: ["x.mjs"], realEvidenceVersion: "attempts/v2", stage2Contract: {} };
  const files = { "baseline.json": JSON.stringify(baseline), "successor.json": JSON.stringify(successor), "contract.json": JSON.stringify(contract) };
  const verification = { schemaVersion: schemas.verification ?? "customer-defect-triage/stage-trust-amendment-verification/v2", status: "green", baselineSha256: sha256(files["baseline.json"]), successorSha256: sha256(files["successor.json"]), contractSha256: sha256(files["contract.json"]) };
  files["verification.json"] = JSON.stringify(verification);
  const approval = { schemaVersion: schemas.approval ?? "customer-defect-triage/stage-trust-amendment-approval/v2", approvedBy: "xuyin", approvalScope: "trust-amendment", baselineSha256: verification.baselineSha256, successorSha256: verification.successorSha256, contractSha256: verification.contractSha256, verificationSha256: sha256(files["verification.json"]) };
  files["approval.json"] = JSON.stringify(approval);
  files["seal.json"] = JSON.stringify({ schemaVersion: schemas.seal ?? "customer-defect-triage/stage-trust-amendment-seal/v2", status: "green", baselineSha256: approval.baselineSha256, successorSha256: approval.successorSha256, contractSha256: approval.contractSha256, verificationSha256: approval.verificationSha256, approvalSha256: sha256(files["approval.json"]) });
  return files;
};

it("checks v2 repository ancestry, reviewed-range paths, and protected blob maps", async () => {
  const files = amendmentPackage();
  const entryAtCommit = async () => ({ oid: "a".repeat(40), mode: "100644", type: "blob" });
  const deps = { commitTree: async (commit) => commit === "b".repeat(40) ? "c".repeat(40) : "e".repeat(40),
    isFirstParentAncestor: async () => true, changedPathsRange: async () => ["x.mjs"], entryAtCommit };
  await expect(validateSuccessorRepositoryAuthority({ files, priorSealSha256: "f".repeat(64), currentHead: "d".repeat(40) }, deps)).resolves.toMatchObject({ successor: { commit: "d".repeat(40) } });
  await expect(validateSuccessorRepositoryAuthority({ files, priorSealSha256: "f".repeat(64), currentHead: "d".repeat(40) }, { ...deps, isFirstParentAncestor: async () => false })).rejects.toThrow("AMENDMENT_V2_INVALID");
});

it("rejects every wrong final v2 schema version", () => {
  for (const name of ["verification", "approval", "seal"])
    expect(() => validateSuccessorAmendment({ files: amendmentPackage({ [name]: "wrong/v2" }), priorSealSha256: "f".repeat(64) })).toThrow("AMENDMENT_V2_INVALID");
});

it("rejects review-time repository drift before writing approval or seal", async () => {
  const files = amendmentPackage(), entryAtCommit = async () => ({ oid: "a".repeat(40), mode: "100644", type: "blob" });
  let writes = 0;
  await expect(reviewSuccessorAmendment({ priorSealSha256: "f".repeat(64), currentHead: "d".repeat(40), approvedBy: "xuyin" }, {
    readFiles: async () => Object.fromEntries(AMENDMENT_FILES.slice(0, 4).map((name) => [name, files[name]])),
    commitTree: async (commit) => commit === "b".repeat(40) ? "c".repeat(40) : "e".repeat(40), commitParent: async () => "b".repeat(40),
    isFirstParentAncestor: async () => true, changedPathsRange: async () => ["drift.mjs"], entryAtCommit,
    writePackage: async () => { writes += 1; },
  })).rejects.toThrow("AMENDMENT_V2_INVALID");
  expect(writes).toBe(0);
});

it("captures every reviewed range path and records an explicit absent baseline leaf", async () => {
  const written = [];
  await captureSuccessorAmendment({ baselineCommit: "b".repeat(40), successorCommit: "d".repeat(40), priorSealSha256: "f".repeat(64) }, {
    changedPaths: async () => ["last-commit-only.mjs"],
    changedPathsRange: async () => ["added.mjs", "retained.mjs"],
    commitTree: async (commit) => commit === "b".repeat(40) ? "c".repeat(40) : "e".repeat(40),
    entryAtCommit: async (commit, path) => commit === "b".repeat(40) && path === "added.mjs"
      ? null : { oid: "a".repeat(40), mode: "100644", type: "blob" },
    stage2Contract: {},
    writePackage: async (documents) => written.push(documents),
  });
  expect(written[0]["contract.json"].changedPaths).toEqual(["added.mjs", "retained.mjs"]);
  expect(written[0]["baseline.json"].protectedBlobs["added.mjs"]).toEqual({ absent: true });
});

it("rejects protected-byte drift at the current descendant head", async () => {
  const files = amendmentPackage();
  const deps = {
    commitTree: async (commit) => commit === "b".repeat(40) ? "c".repeat(40) : "e".repeat(40),
    isFirstParentAncestor: async () => true,
    changedPathsRange: async () => ["x.mjs"],
    entryAtCommit: async (commit) => commit === "9".repeat(40)
      ? { oid: "9".repeat(40), mode: "100644", type: "blob" }
      : { oid: "a".repeat(40), mode: "100644", type: "blob" },
  };
  await expect(validateSuccessorRepositoryAuthority({ files, priorSealSha256: "f".repeat(64), currentHead: "9".repeat(40) }, deps))
    .rejects.toThrow("AMENDMENT_V2_INVALID");
});

it("requires xuyin to approve the v2 amendment before its seal is written", () => {
  const files = amendmentPackage();
  const approval = { ...JSON.parse(files["approval.json"]), approvedBy: "fixture-reviewer" };
  files["approval.json"] = JSON.stringify(approval);
  files["seal.json"] = JSON.stringify({ ...JSON.parse(files["seal.json"]), approvalSha256: sha256(files["approval.json"]) });
  expect(() => validateSuccessorAmendment({ files, priorSealSha256: "f".repeat(64) })).toThrow("AMENDMENT_V2_INVALID");
});
