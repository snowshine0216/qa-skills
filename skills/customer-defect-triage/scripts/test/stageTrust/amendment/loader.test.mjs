import { expect, it } from "vitest";
import { sha256 } from "../../../lib/sha256.mjs";
import { canonicalJson } from "../../../lib/canonical-json.mjs";
import { enrichStage2V2Authority, loadStage2V2Authority, loadStage2V3Authority, loadStage2V4Authority, loadStage2V5Authority, loadStage2V6Authority } from "../../../lib/stageTrust/amendment/loader.mjs";
import { STAGE_2_CONTRACT_V1, STAGE_2_CONTRACT_V2, STAGE_2_CONTRACT_V3, STAGE_2_CONTRACT_V4, STAGE_2_CONTRACT_V5, STAGE_2_CONTRACT_V6, text } from "../../../lib/stageTrust/contract.mjs";
import { validateAmendment } from "../../../lib/stageTrust/amendment/topology.mjs";
const blob = (char) => Object.freeze({ oid: char.repeat(40), mode: "100644", type: "blob" });
const v2Package = ({ path = "x.mjs", baselineBlob = blob("a"), successorBlob = baselineBlob,
  baselineCommit = "b".repeat(40), successorCommit = "d".repeat(40), priorSealSha256 = "f".repeat(64), version = "v2" } = {}) => {
  const stage2Contract = ({ v3: STAGE_2_CONTRACT_V3, v4: STAGE_2_CONTRACT_V4, v5: STAGE_2_CONTRACT_V5, v6: STAGE_2_CONTRACT_V6 })[version] ?? STAGE_2_CONTRACT_V2;
  const baseline = { schemaVersion: `customer-defect-triage/stage-trust-amendment-baseline/${version}`, commit: baselineCommit, tree: "c".repeat(40),
    priorAmendmentSealSha256: priorSealSha256, protectedBlobs: { [path]: baselineBlob } };
  const successor = { schemaVersion: `customer-defect-triage/stage-trust-amendment-successor/${version}`, parent: baselineCommit, commit: successorCommit,
    tree: "e".repeat(40), protectedBlobs: { [path]: successorBlob } };
  const contract = { schemaVersion: `customer-defect-triage/stage-trust-amendment-contract/${version}`, baselineProtectedPaths: [path],
    protectedPaths: [path], changedPaths: [path], realEvidenceVersion: `attempts/${version}`, stage2Contract };
  const files = { "baseline.json": text(baseline), "successor.json": text(successor), "contract.json": text(contract) };
  const verification = { schemaVersion: `customer-defect-triage/stage-trust-amendment-verification/${version}`, status: "green",
    baselineSha256: sha256(files["baseline.json"]), successorSha256: sha256(files["successor.json"]), contractSha256: sha256(files["contract.json"]) };
  files["verification.json"] = text(verification);
  const approval = { schemaVersion: `customer-defect-triage/stage-trust-amendment-approval/${version}`, approvedBy: "xuyin", approvalScope: "trust-amendment",
    baselineSha256: verification.baselineSha256, successorSha256: verification.successorSha256, contractSha256: verification.contractSha256,
    verificationSha256: sha256(files["verification.json"]) };
  files["approval.json"] = text(approval);
  files["seal.json"] = text({ schemaVersion: `customer-defect-triage/stage-trust-amendment-seal/${version}`, status: "green",
    baselineSha256: approval.baselineSha256, successorSha256: approval.successorSha256, contractSha256: approval.contractSha256,
    verificationSha256: approval.verificationSha256, approvalSha256: sha256(version === "v2" ? canonicalJson(approval) : files["approval.json"]) });
  return { baseline, successor, files };
};
const v1Package = (oldBlob, successorCommit) => {
  const successor = { schemaVersion: "customer-defect-triage/stage-trust-amendment-successor/v1", parent: "0".repeat(40),
    commit: successorCommit, tree: "3".repeat(40), protectedBlobs: { "changed.mjs": oldBlob } };
  const baseline = { schemaVersion: "customer-defect-triage/stage-trust-amendment-baseline/v1", commit: "0".repeat(40), tree: "4".repeat(40),
    oldTransitionSealSha256: sha256("old-seal"), oldTransitionSuccessor: "5".repeat(40), protectedBlobs: { "changed.mjs": oldBlob } };
  const contract = { schemaVersion: "customer-defect-triage/stage-trust-amendment-contract/v1", baselineProtectedPaths: ["changed.mjs"],
    protectedPaths: ["changed.mjs"], changedPaths: ["changed.mjs"], realEvidenceVersion: "v2", stage2Contract: STAGE_2_CONTRACT_V1 };
  const docs = { baseline, successor, contract };
  docs.verification = { schemaVersion: "customer-defect-triage/stage-trust-amendment-verification/v1", status: "green",
    baselineSha256: sha256(text(baseline)), successorSha256: sha256(text(successor)), contractSha256: sha256(text(contract)) };
  docs.approval = { schemaVersion: "customer-defect-triage/stage-trust-amendment-approval/v1", approvedBy: "xuyin", approvalScope: "trust-amendment",
    baselineSha256: docs.verification.baselineSha256, successorSha256: docs.verification.successorSha256,
    contractSha256: docs.verification.contractSha256, verificationSha256: sha256(text(docs.verification)) };
  docs.seal = { schemaVersion: "customer-defect-triage/stage-trust-amendment-seal/v1", status: "green",
    baselineSha256: docs.approval.baselineSha256, successorSha256: docs.approval.successorSha256, contractSha256: docs.approval.contractSha256,
    verificationSha256: docs.approval.verificationSha256, approvalSha256: sha256(text(docs.approval)) };
  return docs;
};
const v1Deps = (docs, oldBlob, amendmentDirectory) => ({
  approvedBaseline: docs.baseline.commit, baselineProtectedPaths: ["changed.mjs"], protectedPaths: ["changed.mjs"],
  changedPathsExpected: ["changed.mjs"], oldTransitionDirectory: "/canonical/transition", amendmentDirectory,
  assertImmutableDirectory: async () => undefined, listFiles: async () => Object.keys(docs).map((name) => `${name}.json`),
  readDocument: async (name) => ({ value: docs[name.replace(".json", "")], text: text(docs[name.replace(".json", "")]) }),
  commitParent: async () => docs.baseline.commit, commitParents: async () => [docs.baseline.commit],
  commitTree: async (commit) => commit === docs.baseline.commit ? docs.baseline.tree : docs.successor.tree,
  changedPaths: async () => ["changed.mjs"], entryAtCommit: async () => oldBlob, isFirstParentAncestor: async () => true,
  worktreeStatus: async () => "", verifyRepositoryFiles: async () => undefined,
  validateOldTransition: async () => ({ successorCommit: docs.baseline.oldTransitionSuccessor }),
  readOldSeal: async () => "old-seal", hashText: sha256,
});
const composedFixture = () => {
  const oldBlob = blob("1"), newBlob = blob("2"), v1Commit = "1".repeat(40), currentHead = "d".repeat(40);
  const v2 = v2Package({ path: "changed.mjs", baselineBlob: oldBlob, successorBlob: newBlob,
    successorCommit: currentHead, priorSealSha256: sha256("v1-seal") });
  const docs = v1Package(oldBlob, v1Commit), paths = { root: "/canonical", amendment: "/canonical/v1", amendmentV2: "/canonical/v2" };
  const fs = { assertSafePath: async () => undefined,
    directoryMetadata: async () => ({ isDirectory: true, isSymbolicLink: false, mode: 0o40500, uid: process.getuid?.() }),
    listFiles: async () => Object.keys(v2.files),
    fileMetadata: async () => ({ isFile: true, isSymbolicLink: false, nlink: 1, mode: 0o100400, uid: process.getuid?.() }),
    readBound: async (_root, path) => path === `${paths.amendment}/seal.json` ? "v1-seal" : v2.files[path.split("/").at(-1)],
    readDocument: async () => ({ value: docs.successor, text: JSON.stringify(docs.successor) }),
    commitTree: async (commit) => commit === v2.baseline.commit ? v2.baseline.tree : v2.successor.tree,
    isFirstParentAncestor: async () => true, changedPathsRange: async () => ["changed.mjs"],
    entryAtCommit: async (commit) => commit === v2.baseline.commit ? oldBlob : newBlob, verifyRepositoryMap: async () => undefined };
  const prior = { authority: { amendment: { version: "stage-2-trust-amendment/v1", successorCommit: v1Commit }, rateAuthority: {} } };
  return { currentHead, docs, fs, paths, prior, v1Commit, v1Deps: v1Deps(docs, oldBlob, paths.amendment), v2 };
};
const loadValidated = (fixture, observe = () => undefined) => loadStage2V2Authority({ fs: fixture.fs, paths: fixture.paths,
  currentHead: fixture.currentHead, transitionDeps: {} }, { loadPrior: async (input) => {
  observe(input);
  await validateAmendment({ stage: 2, currentHead: input.authorityHead }, fixture.v1Deps);
  return fixture.prior;
} });

it("loads the sealed v2 authority shape consumed by Stage 2 gate commands", async () => {
  const value = v2Package(), stableBlob = blob("a");
  const prior = { authority: { amendment: { version: "stage-2-trust-amendment/v1", seal: { sha256: "f".repeat(64) } }, rateAuthority: { blob: "a".repeat(40) } } };
  const result = await enrichStage2V2Authority({ prior, files: value.files, priorSealSha256: "f".repeat(64), currentHead: value.successor.commit }, {
    commitTree: async (commit) => commit === value.baseline.commit ? value.baseline.tree : value.successor.tree,
    isFirstParentAncestor: async () => true,
    changedPathsRange: async () => ["x.mjs"],
    entryAtCommit: async () => stableBlob,
  });
  expect(result.authority.amendment).toMatchObject({ version: "stage-2-trust-amendment/v2", successorCommit: value.successor.commit });
});
it("validates v1 at its sealed successor boundary before applying changed v2 bytes at current HEAD", async () => {
  const fixture = composedFixture(), observed = [];
  const result = await loadValidated(fixture, (input) => observed.push(input));
  expect(observed[0]).toMatchObject({ authorityHead: fixture.v1Commit, currentHead: fixture.currentHead });
  expect(result.authority.amendment).toMatchObject({ version: "stage-2-trust-amendment/v2", successorCommit: fixture.currentHead });
  await expect(loadStage2V2Authority({ fs: fixture.fs, paths: fixture.paths, currentHead: fixture.currentHead, transitionDeps: {} }, {
    loadPrior: async () => ({ authority: { amendment: { successorCommit: "9".repeat(40) } } }),
  })).rejects.toThrow("REAL_E2_AMENDMENT_AUTHORITY_REQUIRED");
  fixture.docs.approval = { ...fixture.docs.approval, approvedBy: "tampered" };
  await expect(loadValidated(fixture)).rejects.toThrow("AMENDMENT_APPROVAL_INVALID");
  fixture.docs.approval = { ...fixture.docs.approval, approvedBy: "xuyin" };
  fixture.v2.files["successor.json"] = `${fixture.v2.files["successor.json"]} `;
  await expect(loadStage2V2Authority({ fs: fixture.fs, paths: fixture.paths, currentHead: fixture.currentHead,
    transitionDeps: {} }, { loadPrior: async () => fixture.prior }))
    .rejects.toThrow("AMENDMENT_V2_INVALID");
});
it("does not compare historical v2 bytes against the active worktree", async () => {
  const fixture = composedFixture();
  const fs = { ...fixture.fs, verifyRepositoryMap: async () => { throw new Error("WORKTREE_BLOB_MISMATCH"); } };
  await expect(loadStage2V2Authority({ fs, paths: fixture.paths, currentHead: "7".repeat(40), transitionDeps: {} }, {
    loadPrior: async (input) => {
      await validateAmendment({ stage: 2, currentHead: input.authorityHead }, fixture.v1Deps);
      return fixture.prior;
    },
  })).resolves.toMatchObject({ authority: { amendment: { version: "stage-2-trust-amendment/v2" } } });
});

it("composes v3 evidence onto the validated v2 authority and rejects a mismatched baseline", async () => {
  const fixture = composedFixture(), v3 = v2Package({ version: "v3", path: "changed.mjs", baselineBlob: blob("2"), successorBlob: blob("3"),
    baselineCommit: fixture.currentHead, successorCommit: "7".repeat(40), priorSealSha256: sha256(fixture.v2.files["seal.json"]) });
  const paths = { ...fixture.paths, amendmentV3: "/canonical/v3" };
  const fs = { ...fixture.fs, listFiles: async () => Object.keys(v3.files),
    readBound: async (_root, path) => path === `${paths.amendmentV2}/seal.json` ? fixture.v2.files["seal.json"]
      : path === `${paths.amendment}/seal.json` ? "v1-seal" : v3.files[path.split("/").at(-1)],
    commitTree: async (commit) => commit === fixture.currentHead ? "c".repeat(40) : "e".repeat(40),
    entryAtCommit: async (commit) => commit === fixture.currentHead ? blob("2") : blob("3") };
  const prior = { authority: { amendment: { version: "stage-2-trust-amendment/v2", successorCommit: fixture.currentHead, successorTree: "c".repeat(40) } } };
  const evidence = { authority: { amendment: { version: "stage-2-trust-amendment/v1" }, a2PromptArtifact: { path: "v3" } } };
  const loaded = await loadStage2V3Authority({ fs, paths, currentHead: "7".repeat(40), transitionDeps: {} }, {
    loadPrior: async () => prior, loadEvidence: async () => evidence,
  });
  expect(loaded.authority.amendment).toMatchObject({ version: "stage-2-trust-amendment/v3", successorCommit: "7".repeat(40) });
  expect(loaded.authority.a2PromptArtifact).toEqual({ path: "v3" });
  v3.files["baseline.json"] = text({ ...v3.baseline, commit: "8".repeat(40) });
  await expect(loadStage2V3Authority({ fs, paths, currentHead: "7".repeat(40), transitionDeps: {} }, {
    loadPrior: async () => prior, loadEvidence: async () => evidence,
  })).rejects.toThrow("REAL_E2_AMENDMENT_AUTHORITY_REQUIRED");
});

it("validates the historical v1/v2 chain before reporting a missing v3 package", async () => {
  const fixture = composedFixture(), paths = { ...fixture.paths, amendmentV3: "/canonical/v3" }, calls = [];
  const fs = { ...fixture.fs, listFiles: async () => {
    calls.push("v3");
    throw new Error("AMENDMENT_V3_INVALID");
  } };
  const loadPrior = async () => {
    calls.push("v2");
    return loadValidated(fixture, () => calls.push("v1"));
  };
  await expect(loadStage2V3Authority({ fs, paths, currentHead: "7".repeat(40), transitionDeps: {} }, { loadPrior }))
    .rejects.toThrow("AMENDMENT_V3_INVALID");
  expect(calls).toEqual(["v2", "v1", "v3"]);
});

it("returns a corrupted historical authority error before probing a missing v3 package", async () => {
  const fixture = composedFixture(), paths = { ...fixture.paths, amendmentV3: "/canonical/v3" }, calls = [];
  const fs = { ...fixture.fs, listFiles: async () => {
    calls.push("v3");
    throw new Error("AMENDMENT_V3_INVALID");
  } };
  fixture.docs.approval = { ...fixture.docs.approval, approvedBy: "tampered" };
  await expect(loadStage2V3Authority({ fs, paths, currentHead: "7".repeat(40), transitionDeps: {} }, {
    loadPrior: async () => loadValidated(fixture),
  })).rejects.toThrow("AMENDMENT_APPROVAL_INVALID");
  expect(calls).toEqual([]);
});

it("uses repository-map validation only for the active v3 authority", async () => {
  const fixture = composedFixture(), v3 = v2Package({ version: "v3", path: "changed.mjs", baselineBlob: blob("2"), successorBlob: blob("3"),
    baselineCommit: fixture.currentHead, successorCommit: "7".repeat(40), priorSealSha256: sha256(fixture.v2.files["seal.json"]) });
  const paths = { ...fixture.paths, amendmentV3: "/canonical/v3" };
  const fs = { ...fixture.fs, listFiles: async () => Object.keys(v3.files),
    readBound: async (_root, path) => path === `${paths.amendmentV2}/seal.json` ? fixture.v2.files["seal.json"]
      : path === `${paths.amendment}/seal.json` ? "v1-seal" : v3.files[path.split("/").at(-1)],
    commitTree: async (commit) => commit === fixture.currentHead ? "c".repeat(40) : "e".repeat(40),
    entryAtCommit: async (commit) => commit === fixture.currentHead ? blob("2") : blob("3"),
    verifyRepositoryMap: async () => { throw new Error("WORKTREE_BLOB_MISMATCH"); } };
  const prior = { authority: { amendment: { version: "stage-2-trust-amendment/v2", successorCommit: fixture.currentHead, successorTree: "c".repeat(40) } } };
  const evidence = { authority: { amendment: { version: "stage-2-trust-amendment/v1" }, a2PromptArtifact: { path: "v3" } } };
  await expect(loadStage2V3Authority({ fs, paths, currentHead: "7".repeat(40), transitionDeps: {} }, {
    loadPrior: async () => prior, loadEvidence: async () => evidence,
  })).rejects.toThrow("WORKTREE_BLOB_MISMATCH");
});

it("validates v5 before reporting a missing v6 package", async () => {
  const fixture = composedFixture(), paths = { ...fixture.paths, amendmentV3: "/canonical/v3", amendmentV4: "/canonical/v4", amendmentV5: "/canonical/v5", amendmentV6: "/canonical/v6" }, calls = [];
  const fs = { ...fixture.fs, listFiles: async () => {
    calls.push("v6");
    throw new Error("AMENDMENT_V6_INVALID");
  }, readBound: async (_root, path) => path === `${paths.amendmentV5}/seal.json` ? "v5-seal" : fixture.fs.readBound(_root, path) };
  const prior = { authority: { amendment: { version: "stage-2-trust-amendment/v5", successorCommit: "d".repeat(40), successorTree: "e".repeat(40) } }, protectedPaths: ["changed.mjs"] };
  await expect(loadStage2V6Authority({ fs, paths, currentHead: "7".repeat(40), transitionDeps: {} }, {
    loadPrior: async () => { calls.push("v5"); return prior; },
  })).rejects.toThrow("AMENDMENT_V6_INVALID");
  expect(calls).toEqual(["v5", "v6"]);
});
