import { describe, expect, it } from "vitest";
import { AMENDMENT_FILES, captureAmendment, reviewAmendment, validateAmendment, verifyAmendment } from "../../../lib/stageTrust/amendment/topology.mjs";
import { text } from "../../../lib/stageTrust/contract.mjs";

const oid = (char) => char.repeat(40);
const hash = (char) => char.repeat(64);
const paths = Object.freeze(["skills/customer-defect-triage/scripts/stage-trust.mjs", "skills/customer-defect-triage/scripts/lib/stageTrust/amendment/topology.mjs"]);
const entry = (char) => Object.freeze({ mode: "100644", type: "blob", oid: oid(char) });
const documents = new Map();
const deps = (overrides = {}) => ({
  approvedBaseline: oid("a"),
  baselineProtectedPaths: [paths[0]],
  protectedPaths: paths,
  changedPathsExpected: paths,
  oldTransitionDirectory: "/canonical/gates/stage-2/trust-transition",
  amendmentDirectory: "/canonical/gates/stage-2/trust-amendment",
  currentHead: async () => oid("b"),
  commitParent: async () => oid("a"),
  commitParents: async () => [oid("a")],
  commitTree: async (commit) => oid(commit === oid("a") ? "c" : "d"),
  changedPaths: async () => paths,
  entryAtCommit: async (commit, path) => commit === oid("a")
    ? path === paths[0] ? entry("1") : null
    : entry(path.endsWith("stage-trust.mjs") ? "2" : "3"),
  isFirstParentAncestor: async () => true,
  worktreeStatus: async () => "",
  verifyRepositoryFiles: async () => undefined,
  validateOldTransition: async () => ({ successorCommit: oid("f") }),
  readOldSeal: async () => "old-seal\n",
  hashText: (value) => value === "old-seal\n" ? hash("e") : hash("f"),
  listFiles: async () => [...AMENDMENT_FILES],
  readDocument: async (name) => documents.get(name),
  writePackage: async (_directory, values) => {
    for (const [name, value] of Object.entries(values)) documents.set(name, { value, text: text(value) });
  },
  ...overrides,
});

const captured = async (options = {}) => {
  documents.clear();
  const value = deps(options);
  await captureAmendment({ stage: 2, baselineCommit: oid("a"), successorCommit: oid("b") }, value);
  await verifyAmendment({ stage: 2, currentHead: oid("b") }, value);
  await reviewAmendment({ stage: 2, currentHead: oid("b"), approvedBy: "xuyin" }, value);
  return value;
};

describe("Stage 2 trust amendment topology", () => {
  it("anchors the old seal, exact amendment baseline, direct child, and complete protected map", async () => {
    const value = await captured();
    const result = await validateAmendment({ stage: 2, currentHead: oid("b") }, value);
    expect(result).toMatchObject({ baselineCommit: oid("a"), successorCommit: oid("b") });
    expect(documents.get("baseline.json").value.oldTransitionSealSha256).toBe(hash("e"));
    expect(documents.get("baseline.json").value.protectedBlobs).toEqual({ [paths[0]]: entry("1") });
    expect(documents.get("successor.json").value.protectedBlobs).toEqual({ [paths[0]]: entry("2"), [paths[1]]: entry("3") });
  });

  it("fails closed on old seal drift, a rewrite, protected drift, amendment reuse, and dirty descendants", async () => {
    const corruptions = [
      { readOldSeal: async () => "rewritten-old-seal\n", code: "OLD_TRANSITION_SEAL_MISMATCH" },
      { commitParent: async () => oid("c"), code: "AMENDMENT_PARENT_MISMATCH" },
      { commitParents: async () => [oid("a"), oid("c")], code: "AMENDMENT_PARENT_MISMATCH" },
      { entryAtCommit: async () => entry("9"), code: "AMENDMENT_BLOB_MISMATCH" },
      { changedPaths: async () => [...paths, "undeclared"], code: "AMENDMENT_CHANGED_PATHS_MISMATCH" },
      { isFirstParentAncestor: async () => false, code: "AMENDMENT_NOT_FIRST_PARENT_ANCESTOR" },
      { worktreeStatus: async () => " M protected", code: "AMENDMENT_WORKTREE_DIRTY" },
    ];
    for (const { code, ...override } of corruptions) {
      const value = await captured();
      await expect(validateAmendment({ stage: 2, currentHead: oid("b") }, { ...value, ...override })).rejects.toThrow(code);
    }
  });

  it("rejects drift in the old transition successor identity", async () => {
    const value = await captured();
    await expect(validateAmendment({ stage: 2, currentHead: oid("b") }, { ...value,
      validateOldTransition: async () => ({ successorCommit: oid("9") }),
    })).rejects.toThrow("OLD_TRANSITION_SEAL_MISMATCH");
  });

  it("rejects protected blob drift at a clean first-parent descendant", async () => {
    const value = await captured();
    const currentHead = oid("9");
    await expect(validateAmendment({ stage: 2, currentHead }, { ...value,
      entryAtCommit: async (commit, path) => commit === currentHead ? entry("9") : value.entryAtCommit(commit, path),
    })).rejects.toThrow("AMENDMENT_BLOB_MISMATCH");
  });

  it("verifies current worktree bytes against the selected descendant", async () => {
    const value = await captured();
    const calls = [];
    await validateAmendment({ stage: 2, currentHead: oid("b") }, { ...value,
      verifyRepositoryFiles: async (commit, protectedPaths) => calls.push([commit, protectedPaths]),
    });
    expect(calls).toEqual([[oid("b"), paths]]);
  });

  it("rejects reuse of either immutable transition directory and undeclared protected paths", async () => {
    await expect(captureAmendment({ stage: 2, baselineCommit: oid("a"), successorCommit: oid("b") }, deps({
      amendmentDirectory: "/canonical/gates/stage-2/trust-transition",
    }))).rejects.toThrow("AMENDMENT_DIRECTORY_REUSED");
    const value = await captured();
    documents.get("successor.json").value.protectedBlobs.extra = entry("4");
    documents.get("successor.json").text = text(documents.get("successor.json").value);
    await expect(validateAmendment({ stage: 2, currentHead: oid("b") }, value)).rejects.toThrow("AMENDMENT_BLOB_MAP_INVALID");
  });

  it("requires independently immutable old and amendment transition directories", async () => {
    const checked = [];
    const value = await captured({ assertImmutableDirectory: async (directory) => checked.push(directory) });
    await validateAmendment({ stage: 2, currentHead: oid("b") }, value);
    expect(checked).toEqual(["/canonical/gates/stage-2/trust-transition", "/canonical/gates/stage-2/trust-amendment"]);
  });

  it("rejects non-production approval and unexpected amendment fields", async () => {
    documents.clear();
    const value = deps();
    await captureAmendment({ stage: 2, baselineCommit: oid("a"), successorCommit: oid("b") }, value);
    await verifyAmendment({ stage: 2, currentHead: oid("b") }, value);
    await expect(reviewAmendment({ stage: 2, currentHead: oid("b"), approvedBy: "someone-else" }, value))
      .rejects.toThrow("AMENDMENT_REVIEW_INVALID");
    await reviewAmendment({ stage: 2, currentHead: oid("b"), approvedBy: "xuyin" }, value);
    documents.get("baseline.json").value.extra = true;
    documents.get("baseline.json").text = text(documents.get("baseline.json").value);
    await expect(validateAmendment({ stage: 2, currentHead: oid("b") }, value))
      .rejects.toThrow("AMENDMENT_DOCUMENT_INVALID");
  });
});
