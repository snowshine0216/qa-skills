import { expect, it } from "vitest";
import { AMENDMENT_FILES, captureSuccessorAmendment, reviewSuccessorAmendment, validateSuccessorAmendment, validateSuccessorRepositoryAuthority, verifySuccessorAmendment } from "../../../lib/stageTrust/amendment/successor.mjs";
import { sha256 } from "../../../lib/sha256.mjs";
import { canonicalJson } from "../../../lib/canonical-json.mjs";
import { createStageTrustFs } from "../../../lib/stageTrust/fs.mjs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { STAGE_2_CONTRACT_V2, STAGE_2_CONTRACT_V3, STAGE_2_CONTRACT_V4 } from "../../../lib/stageTrust/contract.mjs";
import { v2Package } from "./loaderFixtures.mjs";

it("requires an append-only v2 package chained to the immutable v1 seal", async () => {
  const priorSeal = "f".repeat(64), files = Object.fromEntries(AMENDMENT_FILES.map((name) => [name, "{}"]));
  expect(() => validateSuccessorAmendment({ files, priorSealSha256: priorSeal })).toThrow("AMENDMENT_V2_INVALID");
  expect(AMENDMENT_FILES).toHaveLength(6);
});

it("RED: captures a closed v3 package chained to v2 and binding attempts/v3", async () => {
  const written = [];
  await captureSuccessorAmendment({ baselineCommit: "b".repeat(40), successorCommit: "d".repeat(40), priorSealSha256: "f".repeat(64), version: "v3" }, {
    changedPathsRange: async () => ["changed.mjs"],
    commitTree: async (commit) => commit === "b".repeat(40) ? "c".repeat(40) : "e".repeat(40),
    entryAtCommit: async () => ({ oid: "a".repeat(40), mode: "100644", type: "blob" }),
    stage2Contract: STAGE_2_CONTRACT_V3, isFirstParentAncestor: async () => true, writePackage: async (documents) => written.push(documents),
  });
  expect(written[0]["baseline.json"].schemaVersion).toBe("customer-defect-triage/stage-trust-amendment-baseline/v3");
  expect(written[0]["contract.json"].realEvidenceVersion).toBe("attempts/v3");
});

it("captures a closed v4 package chained to v3 and binding attempts/v4", async () => {
  const written = [];
  await captureSuccessorAmendment({ baselineCommit: "b".repeat(40), successorCommit: "d".repeat(40), priorSealSha256: "f".repeat(64), version: "v4" }, {
    changedPathsRange: async () => ["changed.mjs"],
    commitTree: async (commit) => commit === "b".repeat(40) ? "c".repeat(40) : "e".repeat(40),
    entryAtCommit: async () => ({ oid: "a".repeat(40), mode: "100644", type: "blob" }),
    stage2Contract: STAGE_2_CONTRACT_V4, isFirstParentAncestor: async () => true, writePackage: async (documents) => written.push(documents),
  });
  expect(written[0]["baseline.json"].schemaVersion).toBe("customer-defect-triage/stage-trust-amendment-baseline/v4");
  expect(written[0]["contract.json"].realEvidenceVersion).toBe("attempts/v4");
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
  const contract = { schemaVersion: "customer-defect-triage/stage-trust-amendment-contract/v2", baselineProtectedPaths: ["x.mjs"], protectedPaths: ["x.mjs"], changedPaths: ["x.mjs"], realEvidenceVersion: "attempts/v2", stage2Contract: STAGE_2_CONTRACT_V2 };
  const files = { "baseline.json": JSON.stringify(baseline), "successor.json": JSON.stringify(successor), "contract.json": JSON.stringify(contract) };
  const verification = { schemaVersion: schemas.verification ?? "customer-defect-triage/stage-trust-amendment-verification/v2", status: "green", baselineSha256: sha256(files["baseline.json"]), successorSha256: sha256(files["successor.json"]), contractSha256: sha256(files["contract.json"]) };
  files["verification.json"] = JSON.stringify(verification);
  const approval = { schemaVersion: schemas.approval ?? "customer-defect-triage/stage-trust-amendment-approval/v2", approvedBy: "xuyin", approvalScope: "trust-amendment", baselineSha256: verification.baselineSha256, successorSha256: verification.successorSha256, contractSha256: verification.contractSha256, verificationSha256: sha256(files["verification.json"]) };
  files["approval.json"] = JSON.stringify(approval);
  files["seal.json"] = JSON.stringify({ schemaVersion: schemas.seal ?? "customer-defect-triage/stage-trust-amendment-seal/v2", status: "green", baselineSha256: approval.baselineSha256, successorSha256: approval.successorSha256, contractSha256: approval.contractSha256, verificationSha256: approval.verificationSha256, approvalSha256: sha256(canonicalJson(approval)) });
  return files;
};

it("accepts the actual sealed v2 package with its historical approval hash bytes", () => {
  const root = "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2";
  if (!existsSync(`${root}/trust-amendments/v2/seal.json`)) return;
  const names = AMENDMENT_FILES, read = (directory, name) => readFileSync(`${root}/${directory}/${name}`, "utf8");
  const files = Object.fromEntries(names.map((name) => [name, read("trust-amendments/v2", name)]));
  const priorSealSha256 = sha256(read("trust-amendment", "seal.json"));
  expect(validateSuccessorAmendment({ files, priorSealSha256, version: "v2" })).toMatchObject({ contract: { stage2Contract: STAGE_2_CONTRACT_V2 } });
});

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
    stage2Contract: STAGE_2_CONTRACT_V2, isFirstParentAncestor: async () => true,
    writePackage: async (documents) => written.push(documents),
  });
  expect(written[0]["contract.json"].changedPaths).toEqual(["added.mjs", "retained.mjs"]);
  expect(written[0]["baseline.json"].protectedBlobs["added.mjs"]).toEqual({ absent: true });
});

it("accepts v8 descendant HEAD blob drift while still requiring first-parent ancestry", async () => {
  const value = v2Package({ version: "v8" }), files = value.files, descendantHead = "9".repeat(40);
  const deps = {
    commitTree: async (commit) => commit === value.baseline.commit ? value.baseline.tree : value.successor.tree,
    isFirstParentAncestor: async () => true,
    changedPathsRange: async () => ["x.mjs"],
    entryAtCommit: async (commit) => commit === descendantHead
      ? { oid: "9".repeat(40), mode: "100644", type: "blob" }
      : { oid: "a".repeat(40), mode: "100644", type: "blob" },
  };
  await expect(validateSuccessorRepositoryAuthority({ files, priorSealSha256: "f".repeat(64), currentHead: descendantHead, version: "v8" }, deps))
    .resolves.toMatchObject({ successor: { commit: value.successor.commit } });
  await expect(validateSuccessorRepositoryAuthority({ files, priorSealSha256: "f".repeat(64), currentHead: descendantHead, version: "v8" }, {
    ...deps, isFirstParentAncestor: async (ancestor, descendant) => !(ancestor === value.successor.commit && descendant === descendantHead),
  })).rejects.toThrow("AMENDMENT_V8_INVALID");
  await expect(validateSuccessorRepositoryAuthority({ files, priorSealSha256: "f".repeat(64), currentHead: descendantHead, version: "v8" }, {
    ...deps, verifyRepositoryMap: async () => { throw new Error("WORKTREE_BLOB_MISMATCH"); },
  })).resolves.toMatchObject({ successor: { commit: value.successor.commit } });
  await expect(validateSuccessorRepositoryAuthority({ files, priorSealSha256: "f".repeat(64), currentHead: value.successor.commit, version: "v8" }, {
    ...deps, verifyRepositoryMap: async () => { throw new Error("WORKTREE_BLOB_MISMATCH"); },
  })).rejects.toThrow("WORKTREE_BLOB_MISMATCH");
});

it("still rejects v7 HEAD blob drift on a first-parent descendant", async () => {
  const value = v2Package({ version: "v7" }), files = value.files, descendantHead = "9".repeat(40);
  const deps = {
    commitTree: async (commit) => commit === value.baseline.commit ? value.baseline.tree : value.successor.tree,
    isFirstParentAncestor: async () => true,
    changedPathsRange: async () => ["x.mjs"],
    entryAtCommit: async (commit) => commit === descendantHead
      ? { oid: "9".repeat(40), mode: "100644", type: "blob" }
      : { oid: "a".repeat(40), mode: "100644", type: "blob" },
  };
  await expect(validateSuccessorRepositoryAuthority({ files, priorSealSha256: "f".repeat(64), currentHead: descendantHead, version: "v7" }, deps))
    .rejects.toThrow("AMENDMENT_V7_INVALID");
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
  files["seal.json"] = JSON.stringify({ ...JSON.parse(files["seal.json"]), approvalSha256: sha256(canonicalJson(approval)) });
  expect(() => validateSuccessorAmendment({ files, priorSealSha256: "f".repeat(64) })).toThrow("AMENDMENT_V2_INVALID");
});

it("collects every no-rename path changed anywhere in the reviewed first-parent range", async () => {
  const fs = createStageTrustFs(process.cwd());
  const paths = await fs.changedPathsRange("117b13667a04d65ee06c3a62071716fd9c5bcca8", "1b6f2ff0d0420abf0061438cc8c510715d1529c3");
  expect(paths).toEqual(expect.arrayContaining([
    "skills/customer-defect-triage/scripts/test/stage2-public.test.mjs",
    "skills/customer-defect-triage/scripts/test/stage2/publicEvidence.test.mjs",
  ]));
  expect(paths).toEqual([...paths].sort());
});

it("captures deleted leaves and rejects their recreation at a descendant", async () => {
  const blob = { oid: "a".repeat(40), mode: "100644", type: "blob" }, written = [];
  await captureSuccessorAmendment({ baselineCommit: "b".repeat(40), successorCommit: "d".repeat(40), priorSealSha256: "f".repeat(64) }, {
    changedPathsRange: async () => ["deleted.mjs"],
    commitTree: async (commit) => commit === "b".repeat(40) ? "c".repeat(40) : "e".repeat(40),
    entryAtCommit: async (commit) => commit === "b".repeat(40) ? blob : null,
    stage2Contract: STAGE_2_CONTRACT_V2, isFirstParentAncestor: async () => true, writePackage: async (documents) => written.push(documents),
  });
  expect(written[0]["successor.json"].protectedBlobs["deleted.mjs"]).toEqual({ absent: true });
  const { "baseline.json": baseline, "successor.json": successor, "contract.json": contract } = written[0];
  const files = amendmentPackage();
  files["baseline.json"] = JSON.stringify(baseline);
  files["successor.json"] = JSON.stringify(successor);
  files["contract.json"] = JSON.stringify(contract);
  const verification = { ...JSON.parse(files["verification.json"]), baselineSha256: sha256(files["baseline.json"]),
    successorSha256: sha256(files["successor.json"]), contractSha256: sha256(files["contract.json"]) };
  files["verification.json"] = JSON.stringify(verification);
  const approval = { ...JSON.parse(files["approval.json"]), baselineSha256: verification.baselineSha256,
    successorSha256: verification.successorSha256, contractSha256: verification.contractSha256,
    verificationSha256: sha256(files["verification.json"]) };
  files["approval.json"] = JSON.stringify(approval);
  files["seal.json"] = JSON.stringify({ ...JSON.parse(files["seal.json"]), baselineSha256: approval.baselineSha256,
    successorSha256: approval.successorSha256, contractSha256: approval.contractSha256,
    verificationSha256: approval.verificationSha256, approvalSha256: sha256(canonicalJson(approval)) });
  const deps = { commitTree: async (commit) => commit === baseline.commit ? baseline.tree : successor.tree,
    isFirstParentAncestor: async () => true, changedPathsRange: async () => ["deleted.mjs"],
    entryAtCommit: async (commit) => commit === baseline.commit ? blob : null,
    verifyRepositoryMap: async (_commit, map) => expect(map["deleted.mjs"]).toEqual({ absent: true }) };
  await expect(validateSuccessorRepositoryAuthority({ files, priorSealSha256: "f".repeat(64), currentHead: "9".repeat(40) }, deps))
    .resolves.toMatchObject({ successor: { commit: successor.commit } });
  await expect(validateSuccessorRepositoryAuthority({ files, priorSealSha256: "f".repeat(64), currentHead: "9".repeat(40) }, {
    ...deps, entryAtCommit: async (commit) => commit === baseline.commit ? blob : commit === "9".repeat(40) ? blob : null,
  })).rejects.toThrow("AMENDMENT_V2_INVALID");
});

it("rejects an untracked worktree recreation of a sealed-absent path", async () => {
  const repository = await mkdtemp(join(tmpdir(), "stage-v2-absent-"));
  const fs = createStageTrustFs(repository), map = { "deleted.mjs": { absent: true } };
  await expect(fs.verifyRepositoryMap("a".repeat(40), map)).resolves.toBeUndefined();
  await writeFile(join(repository, "deleted.mjs"), "recreated\n");
  await expect(fs.verifyRepositoryMap("a".repeat(40), map)).rejects.toThrow("WORKTREE_BLOB_MISMATCH");
  await rm(repository, { recursive: true, force: true });
});
