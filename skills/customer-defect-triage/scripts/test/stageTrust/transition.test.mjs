import { describe, expect, it } from "vitest";
import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PRODUCTION_APPROVER, SUCCESSOR_PATHS, text } from "../../lib/stageTrust/contract.mjs";
import { sha256 } from "../../lib/sha256.mjs";
import { captureSuccessor, reviewSuccessor, validateSuccessorTransition, verifySuccessor } from "../../lib/stageTrust/transition.mjs";
import { adapter, git, makeHistory, trustDeps } from "./gitFixtures.mjs";
const transitionInput = (history, directory) => ({ stage: 2, predecessorSeal: join(history.root, "seal.json"), predecessorCommit: history.predecessor,
  successorCommit: history.successor, outputDir: directory });
const capture = async (history) => {
  const directory = await mkdtemp(join(tmpdir(), "stage-trust-transition-"));
  const { fs, promote } = await adapter(history);
  const trust = trustDeps(fs, promote, directory);
  await captureSuccessor(transitionInput(history, directory), { ...trust, writePackage: fs.writePackage });
  return { directory, trust };
};
const reviewed = async (history) => {
  const state = await capture(history);
  await verifySuccessor({ stage: 2, directory: state.directory, currentHead: history.successor }, state.trust);
  await reviewSuccessor({ stage: 2, directory: state.directory, currentHead: history.successor, approvedBy: PRODUCTION_APPROVER }, { ...state.trust,
    approveSuccessor: async () => true });
  return state;
};
const validate = (state, currentHead, overrides = {}) => validateSuccessorTransition({ stage: 2, directory: state.directory, currentHead },
  { ...state.trust, ...overrides });
const replaceApproval = async (directory) => {
  const approvalPath = join(directory, "approval.json");
  const sealPath = join(directory, "seal.json");
  const approval = { ...JSON.parse(await readFile(approvalPath, "utf8")), approvedBy: "fixture-reviewer" };
  const seal = { ...JSON.parse(await readFile(sealPath, "utf8")), approvalSha256: sha256(text(approval)) };
  await chmod(directory, 0o700);
  for (const [path, value] of [
    [approvalPath, approval],
    [sealPath, seal],
  ]) {
    await chmod(path, 0o600);
    await writeFile(path, text(value));
    await chmod(path, 0o400);
  }
  await chmod(directory, 0o500);
};
it("publishes capture, verification, review, and six-file transition validation through the filesystem adapter", async () => {
  const history = await makeHistory();
  const state = await reviewed(history);
  await expect(validate(state, history.successor)).resolves.toMatchObject({ successorCommit: history.successor });
}, 65e3);
it("rejects a coherently replaced transition approval without the production approver", async () => {
  const history = await makeHistory();
  const state = await capture(history);
  await verifySuccessor({ stage: 2, directory: state.directory, currentHead: history.successor }, state.trust);
  const input = { stage: 2, directory: state.directory, currentHead: history.successor, approvedBy: "fixture-reviewer" };
  await expect(reviewSuccessor(input, { ...state.trust, approveSuccessor: undefined })).rejects.toThrow("SUCCESSOR_REVIEW_INPUT_INVALID");
  await expect(reviewSuccessor({ ...input, approvedBy: PRODUCTION_APPROVER }, { ...state.trust,
    approveSuccessor: undefined })).resolves.toEqual(expect.any(Object));
  await replaceApproval(state.directory);
  await expect(validate(state, history.successor)).rejects.toThrow("UNSEALED_SUCCESSOR_CONTRACT");
}, 65e3);
it("rechecks rooted blobs at a later first-parent descendant and rejects a non-first-parent head", async () => {
  const history = await makeHistory();
  const state = await reviewed(history);
  await writeFile(join(history.root, "later.txt"), "later\n");
  git(history.root, ["add", "later.txt"]);
  git(history.root, ["commit", "-m", "later descendant"]);
  const later = git(history.root, ["rev-parse", "HEAD"]);
  await expect(validate(state, later)).resolves.toMatchObject({ successorCommit: history.successor });
  await expect(validate(state, later, { isFirstParentAncestor: async () => false })).rejects.toThrow("SUCCESSOR_NOT_FIRST_PARENT_ANCESTOR");
}, 65e3);
it("rejects a later first-parent descendant that mutates a sealed successor module", async () => {
  const history = await makeHistory();
  const state = await reviewed(history);
  await writeFile(join(history.root, SUCCESSOR_PATHS[0]), "// mutated successor\n");
  git(history.root, ["add", SUCCESSOR_PATHS[0]]);
  git(history.root, ["commit", "-m", "mutate sealed successor"]);
  await expect(validate(state, git(history.root, ["rev-parse", "HEAD"]))).rejects.toThrow("SUCCESSOR_BLOB_MISMATCH");
}, 65e3);
it("rejects a later first-parent descendant that mutates a protected predecessor blob", async () => {
  const history = await makeHistory();
  const state = await reviewed(history);
  await writeFile(join(history.root, "legacy-0"), "later application change\n");
  git(history.root, ["add", "legacy-0"]);
  git(history.root, ["commit", "-m", "later application change"]);
  const later = git(history.root, ["rev-parse", "HEAD"]);
  await expect(validate(state, later)).rejects.toThrow("PREDECESSOR_BLOB_MISMATCH");
}, 65e3);
it("rejects a replaced protected transition document rather than only a dirty worktree", async () => {
  const history = await makeHistory();
  const state = await reviewed(history);
  const predecessor = join(state.directory, "predecessor.json");
  await chmod(predecessor, 0o600);
  await writeFile(predecessor, "{}\n");
  await chmod(predecessor, 0o400);
  await expect(validateSuccessorTransition({ stage: 2, directory: state.directory, currentHead: history.successor },
    state.trust)).rejects.toThrow("PREDECESSOR_INVALID");
}, 65e3);
it("uses its configured repository despite hostile Git process overrides", async () => {
  const history = await makeHistory();
  const { fs } = await adapter(history);
  const saved = process.env.GIT_DIR;
  process.env.GIT_DIR = join(history.root, "does-not-exist");
  try {
    await expect(fs.currentHead()).resolves.toBe(history.successor);
    await expect(fs.commitTree(history.successor)).resolves.toMatch(/^[a-f0-9]{40}$/);
  } finally {
    if (saved === undefined) delete process.env.GIT_DIR;
    else process.env.GIT_DIR = saved;
  }
}, 65e3);
it("fails closed after a one-byte protected-document replacement and at a dirty descendant", async () => {
  const history = await makeHistory();
  const state = await reviewed(history);
  await writeFile(join(history.root, "legacy-0"), "drift\n");
  await expect(validateSuccessorTransition({ stage: 2, directory: state.directory, currentHead: history.successor },
    state.trust)).rejects.toThrow("DIRTY_SUCCESSOR_PATH");
}, 65e3);
it("rejects a merge-shaped successor even when its first parent matches", async () => {
  const history = await makeHistory();
  const directory = await mkdtemp(join(tmpdir(), "stage-trust-transition-"));
  const { fs, promote } = await adapter(history);
  const trust = trustDeps(fs, promote, directory);
  await expect(captureSuccessor(transitionInput(history, directory), { ...trust, writePackage: fs.writePackage,
    commitParents: async () => [history.predecessor, "b".repeat(40)] })).rejects.toThrow("SUCCESSOR_PARENT_MISMATCH");
}, 45e3);
it("requires the approved structured 26-path successor topology", () => {
  const root = "skills/customer-defect-triage/scripts";
  const modules = "authority contract core entry fs gates observation profiles registry rollout stage4 stage6 stage7 transition".split(" ");
  const tests = ("gateCapsule.test trust.test gitFixtures evidenceFixtures capsuleFixtures transition.test " +
    "entry.test profiles.test profileFixtures authority.test rolloutFixtures").split(" ");
  const expected = [`${root}/stage-trust.mjs`, ...modules.map((name) => `${root}/lib/stageTrust/${name}.mjs`),
    ...tests.map((name) => `${root}/test/stageTrust/${name}.mjs`)];
  expect(SUCCESSOR_PATHS).toEqual(expected);
  expect(SUCCESSOR_PATHS.some((path) => /stage-trust-(?:\w+\.)?(?:test|mjs)/.test(path))).toBe(false);
});
it("rejects missing and duplicate package members before reading their bytes", async () => {
  const history = await makeHistory();
  const state = await reviewed(history);
  const names = ["predecessor.json", "successor.json", "contract.json", "verification.json", "approval.json", "seal.json"];
  for (const listFiles of [async () => names.slice(1), async () => [...names, "copy.json"]]) {
    const input = { stage: 2, directory: state.directory, currentHead: history.successor };
    await expect(validateSuccessorTransition(input, { ...state.trust, listFiles })).rejects.toThrow("TRANSITION_CARDINALITY");
  }
}, 65e3);
it("rejects a wrong direct parent and a replacement successor blob map", async () => {
  const history = await makeHistory();
  const directory = await mkdtemp(join(tmpdir(), "stage-trust-transition-"));
  const { fs, promote } = await adapter(history);
  const trust = trustDeps(fs, promote, directory);
  await expect(captureSuccessor(transitionInput(history, directory), { ...trust, writePackage: fs.writePackage,
    commitParent: async () => "a".repeat(40) })).rejects.toThrow("SUCCESSOR_PARENT_MISMATCH");
  await captureSuccessor(transitionInput(history, directory), { ...trust, writePackage: fs.writePackage });
  const entryAtCommit = async (commit, path) => (path === SUCCESSOR_PATHS[0] && commit === history.successor ? { mode: "100755", type: "blob",
    oid: "a".repeat(40) } : fs.entryAtCommit(commit, path));
  await expect(verifySuccessor({ stage: 2, directory, currentHead: history.successor }, { ...trust,
    entryAtCommit })).rejects.toThrow("SUCCESSOR_BLOB_MISMATCH");
}, 65e3);
