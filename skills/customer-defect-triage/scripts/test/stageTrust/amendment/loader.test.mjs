import { expect, it } from "vitest";
import { sha256 } from "../../../lib/sha256.mjs";
import { enrichStage2V2Authority, loadStage2V2Authority, loadStage2V3Authority, loadStage2V6Authority, loadStage2V7Authority } from "../../../lib/stageTrust/amendment/loader.mjs";
import { blob, composedFixture, loadValidated, v2Package } from "./loaderFixtures.mjs";
import { validateAmendment } from "../../../lib/stageTrust/amendment/topology.mjs";
import { text } from "../../../lib/stageTrust/contract.mjs";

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

it("validates v6 before reporting a missing v7 package", async () => {
  const fixture = composedFixture(), paths = { ...fixture.paths, amendmentV5: "/canonical/v5", amendmentV6: "/canonical/v6", amendmentV7: "/canonical/v7" }, calls = [];
  const fs = { ...fixture.fs, listFiles: async () => {
    calls.push("v7");
    throw new Error("AMENDMENT_V7_INVALID");
  }, readBound: async (_root, path) => path === `${paths.amendmentV6}/seal.json` ? "v6-seal" : fixture.fs.readBound(_root, path) };
  const prior = { authority: { amendment: { version: "stage-2-trust-amendment/v6", successorCommit: "d".repeat(40), successorTree: "e".repeat(40) } }, protectedPaths: ["changed.mjs"] };
  await expect(loadStage2V7Authority({ fs, paths, currentHead: "7".repeat(40), transitionDeps: {} }, {
    loadPrior: async () => { calls.push("v6"); return prior; },
  })).rejects.toThrow("AMENDMENT_V7_INVALID");
  expect(calls).toEqual(["v6", "v7"]);
});
