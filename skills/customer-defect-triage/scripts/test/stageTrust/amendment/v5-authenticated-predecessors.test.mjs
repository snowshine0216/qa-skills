import { expect, it } from "vitest";
import { sha256 } from "../../../lib/sha256.mjs";
import { text, STAGE_2_CONTRACT_V3, STAGE_2_CONTRACT_V4, STAGE_2_CONTRACT_V5 } from "../../../lib/stageTrust/contract.mjs";
import { loadStage2V3Authority, loadStage2V4Authority, loadStage2V5Authority } from "../../../lib/stageTrust/amendment/loader.mjs";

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
const packageFor = ({ version, path, baselineCommit, successorCommit, baselineTree, successorTree, priorSeal }) => {
  const contractVersion = { v3: STAGE_2_CONTRACT_V3, v4: STAGE_2_CONTRACT_V4, v5: STAGE_2_CONTRACT_V5 }[version];
  const baseline = { schemaVersion: `customer-defect-triage/stage-trust-amendment-baseline/${version}`, commit: baselineCommit, tree: baselineTree,
    priorAmendmentSealSha256: sha256(priorSeal), protectedBlobs: { [path]: blob } };
  const successor = { schemaVersion: `customer-defect-triage/stage-trust-amendment-successor/${version}`, parent: baselineCommit, commit: successorCommit,
    tree: successorTree, protectedBlobs: { [path]: blob } };
  const contract = { schemaVersion: `customer-defect-triage/stage-trust-amendment-contract/${version}`, baselineProtectedPaths: [path],
    protectedPaths: [path], changedPaths: [path], realEvidenceVersion: `attempts/${version}`, stage2Contract: contractVersion };
  const files = Object.fromEntries(Object.entries({ baseline, successor, contract }).map(([name, value]) => [`${name}.json`, text(value)]));
  const verification = { schemaVersion: `customer-defect-triage/stage-trust-amendment-verification/${version}`, status: "green",
    baselineSha256: sha256(files["baseline.json"]), successorSha256: sha256(files["successor.json"]), contractSha256: sha256(files["contract.json"]) };
  files["verification.json"] = text(verification);
  const approval = { schemaVersion: `customer-defect-triage/stage-trust-amendment-approval/${version}`, approvedBy: "xuyin", approvalScope: "trust-amendment",
    baselineSha256: verification.baselineSha256, successorSha256: verification.successorSha256, contractSha256: verification.contractSha256,
    verificationSha256: sha256(files["verification.json"]) };
  files["approval.json"] = text(approval);
  files["seal.json"] = text({ schemaVersion: `customer-defect-triage/stage-trust-amendment-seal/${version}`, status: "green",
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

it("carries the disjoint v1-v4 map into v4 and rejects its omission from v5", async () => {
  const v3Files = packageFor({ version: "v3", path: "v3.mjs", baselineCommit: "b".repeat(40), successorCommit: "d".repeat(40), baselineTree: "c".repeat(40), successorTree: "e".repeat(40), priorSeal: "v2-seal" });
  const v4Files = packageFor({ version: "v4", path: "v4.mjs", baselineCommit: "d".repeat(40), successorCommit: "9".repeat(40), baselineTree: "e".repeat(40), successorTree: "8".repeat(40), priorSeal: v3Files["seal.json"] });
  const v5Files = packageFor({ version: "v5", path: "v5.mjs", baselineCommit: "9".repeat(40), successorCommit: "7".repeat(40), baselineTree: "8".repeat(40), successorTree: "6".repeat(40), priorSeal: v4Files["seal.json"] });
  const packages = { v3: v3Files, v4: v4Files, v5: v5Files }, paths = { root: "/safe", amendment: "/safe/v1", amendmentV2: "/safe/v2", amendmentV3: "/safe/v3", amendmentV4: "/safe/v4", amendmentV5: "/safe/v5" };
  const fs = { assertSafePath: async () => undefined, directoryMetadata: async () => ({ isDirectory: true, isSymbolicLink: false, mode: 0o40500, uid: process.getuid?.() }),
    listFiles: async (directory) => Object.keys(packages[directory.split("/").at(-1)]), fileMetadata: async () => ({ isFile: true, isSymbolicLink: false, nlink: 1, mode: 0o100400, uid: process.getuid?.() }),
    readBound: async (_root, path) => { const [directory, name] = path.split("/").slice(-2); return packages[directory]?.[name] ?? `${directory}-seal`; },
    readDocument: async () => ({ value: { commit: "1".repeat(40) } }), commitTree: async (commit) => ({ ["b".repeat(40)]: "c".repeat(40), ["d".repeat(40)]: "e".repeat(40), ["9".repeat(40)]: "8".repeat(40), ["7".repeat(40)]: "6".repeat(40) })[commit],
    isFirstParentAncestor: async () => true, changedPathsRange: async (_baseline, successor) => ({ ["d".repeat(40)]: ["v3.mjs"], ["9".repeat(40)]: ["v4.mjs"], ["7".repeat(40)]: ["v5.mjs"] })[successor], entryAtCommit: async () => blob, verifyRepositoryMap: async () => undefined };
  const v2 = { authority: { amendment: { version: "stage-2-trust-amendment/v2", successorCommit: "b".repeat(40), successorTree: "c".repeat(40) } }, protectedPaths: ["v1.mjs", "v2.mjs"] };
  const evidence = { authority: { amendment: {} }, protectedPaths: ["v1.mjs"] };
  const v3 = await loadStage2V3Authority({ fs, paths, currentHead: "d".repeat(40), transitionDeps: {} }, { loadPrior: async () => v2, loadEvidence: async () => evidence });
  const v4 = await loadStage2V4Authority({ fs, paths, currentHead: "9".repeat(40), transitionDeps: {} }, { loadPrior: async () => v3, loadEvidence: async () => evidence });
  expect(v4.protectedPaths).toEqual(["v1.mjs", "v2.mjs", "v3.mjs", "v4.mjs"]);
  await expect(loadStage2V5Authority({ fs, paths, currentHead: "7".repeat(40), transitionDeps: {} }, { loadPrior: async () => v4, loadEvidence: async () => evidence }))
    .rejects.toThrow("AMENDMENT_V5_INVALID");
});
