import { PRODUCTION_APPROVER, STAGE_2_CONTRACT_V1, text, validateBlobMap } from "../contract.mjs";
import { validateApproval, validateVerification } from "../authority.mjs";

const fail = (code) => { throw new Error(code); };
const oid = (value) => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
const hash = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const exactKeys = (value, expected) => value && typeof value === "object" && !Array.isArray(value)
  && Object.keys(value).length === expected.length && expected.every((key) => Object.hasOwn(value, key));
const schema = (name) => `customer-defect-triage/stage-trust-amendment-${name}/v1`;
export const AMENDMENT_CAPTURE_FILES = Object.freeze(["baseline.json", "successor.json", "contract.json"]);
export const AMENDMENT_FILES = Object.freeze([...AMENDMENT_CAPTURE_FILES, "verification.json", "approval.json", "seal.json"]);

const hashes = (docs, deps, verification = false) => ({
  baselineSha256: deps.hashText(docs.baseline.text),
  successorSha256: deps.hashText(docs.successor.text),
  contractSha256: deps.hashText(docs.contract.text),
  ...(verification ? { verificationSha256: deps.hashText(docs.verification.text) } : {}),
});
const sameDirectory = (deps) => deps.oldTransitionDirectory === deps.amendmentDirectory;
const samePaths = (left, right) => Array.isArray(left) && Array.isArray(right)
  && JSON.stringify([...left].sort()) === JSON.stringify([...right].sort()) && new Set(left).size === left.length;
const validContract = (value, baselinePaths, paths, changedPaths) => Object.keys(value ?? {}).length === 6
  && value?.schemaVersion === schema("contract")
  && Array.isArray(value.baselineProtectedPaths) && JSON.stringify(value.baselineProtectedPaths) === JSON.stringify(baselinePaths)
  && Array.isArray(value.protectedPaths) && JSON.stringify(value.protectedPaths) === JSON.stringify(paths)
  && samePaths(value.changedPaths, changedPaths) && value.realEvidenceVersion === "v2"
  && text(value.stage2Contract) === text(STAGE_2_CONTRACT_V1);
const validTopologyDocuments = (baseline, successor) => exactKeys(baseline,
  ["schemaVersion", "commit", "tree", "oldTransitionSealSha256", "oldTransitionSuccessor", "protectedBlobs"])
  && exactKeys(successor, ["schemaVersion", "parent", "commit", "tree", "protectedBlobs"])
  && oid(baseline.commit) && oid(baseline.tree) && hash(baseline.oldTransitionSealSha256)
  && oid(baseline.oldTransitionSuccessor) && oid(successor.parent) && oid(successor.commit) && oid(successor.tree);
const assertDirectories = (deps) => {
  if (!deps.oldTransitionDirectory || !deps.amendmentDirectory || sameDirectory(deps)) fail("AMENDMENT_DIRECTORY_REUSED");
};
const assertImmutableDirectories = async (deps) => {
  if (!deps.assertImmutableDirectory) return;
  await deps.assertImmutableDirectory(deps.oldTransitionDirectory);
  await deps.assertImmutableDirectory(deps.amendmentDirectory);
};
const assertLineage = async (baseline, successor, deps, currentHead) => {
  const multipleParents = deps.commitParents && (await deps.commitParents(successor.commit)).length !== 1;
  if (!oid(baseline.commit) || baseline.commit !== deps.approvedBaseline || !oid(successor.commit) || multipleParents
    || successor.parent !== baseline.commit || (await deps.commitParent(successor.commit)) !== baseline.commit) fail("AMENDMENT_PARENT_MISMATCH");
  if (baseline.tree !== await deps.commitTree(baseline.commit) || successor.tree !== await deps.commitTree(successor.commit)) fail("AMENDMENT_TREE_MISMATCH");
  if (!(await deps.isFirstParentAncestor(successor.commit, currentHead))) fail("AMENDMENT_NOT_FIRST_PARENT_ANCESTOR");
  if (await deps.worktreeStatus()) fail("AMENDMENT_WORKTREE_DIRTY");
  if (!samePaths(await deps.changedPaths(successor.commit), deps.changedPathsExpected)) fail("AMENDMENT_CHANGED_PATHS_MISMATCH");
};
const assertMaps = async (baseline, successor, baselinePaths, paths, deps) => {
  validateBlobMap(baseline.protectedBlobs, baselinePaths, "AMENDMENT_BLOB_MAP_INVALID");
  validateBlobMap(successor.protectedBlobs, paths, "AMENDMENT_BLOB_MAP_INVALID");
  for (const path of baselinePaths) {
    const before = await deps.entryAtCommit(baseline.commit, path);
    if (!before || before.oid !== baseline.protectedBlobs[path].oid || before.mode !== baseline.protectedBlobs[path].mode) fail("AMENDMENT_BLOB_MISMATCH");
  }
  for (const path of paths) {
    const after = await deps.entryAtCommit(successor.commit, path);
    if (!after || after.oid !== successor.protectedBlobs[path].oid || after.mode !== successor.protectedBlobs[path].mode) fail("AMENDMENT_BLOB_MISMATCH");
  }
};
const assertDescendantMap = async (successor, currentHead, paths, deps) => {
  for (const path of paths) {
    const current = await deps.entryAtCommit(currentHead, path), expected = successor.protectedBlobs[path];
    if (!current || current.oid !== expected.oid || current.mode !== expected.mode) fail("AMENDMENT_BLOB_MISMATCH");
  }
  await deps.verifyRepositoryFiles(currentHead, paths);
};
const documents = async (deps, names) => Object.fromEntries(await Promise.all(names.map(async (name) => {
  const raw = await deps.readDocument(name), value = raw?.value ?? raw, bytes = raw?.text ?? text(value);
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("AMENDMENT_DOCUMENT_INVALID");
  if (raw?.text && raw.text !== text(value)) fail("AMENDMENT_DOCUMENT_NONCANONICAL");
  return [name.replace(".json", ""), { value, text: bytes }];
})));
const amendmentResult = (baseline, successor, contract) => Object.freeze({
  version: contract.realEvidenceVersion, baselineCommit: baseline.commit, successorCommit: successor.commit,
  successorTree: successor.tree, protectedBlobs: Object.freeze({ ...successor.protectedBlobs }),
});

export async function captureAmendment(input, deps) {
  assertDirectories(deps);
  if (input.stage !== 2 || input.baselineCommit !== deps.approvedBaseline || !oid(input.successorCommit)
    || (await deps.worktreeStatus())) fail("AMENDMENT_CAPTURE_INVALID");
  if ((await deps.commitParent(input.successorCommit)) !== input.baselineCommit) fail("AMENDMENT_PARENT_MISMATCH");
  const old = await deps.validateOldTransition(input.baselineCommit);
  const oldTransitionSealSha256 = deps.hashText(await deps.readOldSeal());
  if (!old?.successorCommit || !hash(oldTransitionSealSha256)) fail("OLD_TRANSITION_SEAL_MISMATCH");
  const protectedBlobs = async (commit, paths) => Object.fromEntries(await Promise.all(paths.map(async (path) => [path, await deps.entryAtCommit(commit, path)])));
  const baseline = { schemaVersion: schema("baseline"), commit: input.baselineCommit, tree: await deps.commitTree(input.baselineCommit),
    oldTransitionSealSha256, oldTransitionSuccessor: old.successorCommit, protectedBlobs: await protectedBlobs(input.baselineCommit, deps.baselineProtectedPaths) };
  const successor = { schemaVersion: schema("successor"), parent: input.baselineCommit, commit: input.successorCommit,
    tree: await deps.commitTree(input.successorCommit), protectedBlobs: await protectedBlobs(input.successorCommit, deps.protectedPaths) };
  const contract = { schemaVersion: schema("contract"), baselineProtectedPaths: deps.baselineProtectedPaths,
    protectedPaths: deps.protectedPaths, changedPaths: deps.changedPathsExpected, realEvidenceVersion: "v2", stage2Contract: STAGE_2_CONTRACT_V1 };
  await assertLineage(baseline, successor, deps, input.successorCommit);
  await assertMaps(baseline, successor, deps.baselineProtectedPaths, deps.protectedPaths, deps);
  await assertDescendantMap(successor, input.successorCommit, deps.protectedPaths, deps);
  await deps.writePackage(deps.amendmentDirectory, { "baseline.json": baseline, "successor.json": successor, "contract.json": contract });
  return amendmentResult(baseline, successor, contract);
}

export async function verifyAmendment(input, deps) {
  const docs = await documents(deps, AMENDMENT_CAPTURE_FILES);
  const result = await validateCapture(input, docs, deps);
  const verification = { schemaVersion: schema("verification"), status: "green", ...hashes(docs, deps) };
  await deps.writePackage(deps.amendmentDirectory, { "verification.json": verification }, AMENDMENT_CAPTURE_FILES);
  return result;
}

export async function reviewAmendment(input, deps) {
  if (input.approvedBy !== PRODUCTION_APPROVER) fail("AMENDMENT_REVIEW_INVALID");
  const docs = await documents(deps, [...AMENDMENT_CAPTURE_FILES, "verification.json"]);
  await validateCapture(input, docs, deps);
  validateVerification(docs.verification.value, schema("verification"), hashes(docs, deps), "AMENDMENT_VERIFICATION_INVALID");
  const approval = { schemaVersion: schema("approval"), approvedBy: input.approvedBy, approvalScope: "trust-amendment", ...hashes(docs, deps, true) };
  const seal = { schemaVersion: schema("seal"), status: "green", ...hashes(docs, deps, true), approvalSha256: deps.hashText(text(approval)) };
  await deps.writePackage(deps.amendmentDirectory, { "approval.json": approval, "seal.json": seal }, [...AMENDMENT_CAPTURE_FILES, "verification.json"], true);
  return amendmentResult(docs.baseline.value, docs.successor.value, docs.contract.value);
}

export async function validateAmendment(input, deps) {
  assertDirectories(deps);
  if (input.stage !== 2 || !oid(input.currentHead)) fail("AMENDMENT_INPUT_INVALID");
  await assertImmutableDirectories(deps);
  const names = await deps.listFiles();
  if (!Array.isArray(names) || JSON.stringify([...names].sort()) !== JSON.stringify([...AMENDMENT_FILES].sort())) fail("AMENDMENT_CARDINALITY");
  const docs = await documents(deps, AMENDMENT_FILES);
  await validateCapture(input, docs, deps);
  validateVerification(docs.verification.value, schema("verification"), hashes(docs, deps), "AMENDMENT_VERIFICATION_INVALID");
  validateApproval(docs.approval.value, schema("approval"), hashes(docs, deps, true), "trust-amendment", "AMENDMENT_APPROVAL_INVALID");
  if (docs.approval.value.approvedBy !== PRODUCTION_APPROVER) fail("AMENDMENT_APPROVAL_INVALID");
  validateVerification(docs.seal.value, schema("seal"), { ...hashes(docs, deps, true), approvalSha256: deps.hashText(docs.approval.text) }, "AMENDMENT_SEAL_INVALID");
  return amendmentResult(docs.baseline.value, docs.successor.value, docs.contract.value);
}

async function validateCapture(input, docs, deps) {
  if (input.stage !== 2 || !oid(input.currentHead)) fail("AMENDMENT_INPUT_INVALID");
  if (!validTopologyDocuments(docs.baseline.value, docs.successor.value)
    || docs.baseline.value.schemaVersion !== schema("baseline") || docs.successor.value.schemaVersion !== schema("successor")
    || !validContract(docs.contract.value, deps.baselineProtectedPaths, deps.protectedPaths,
      deps.changedPathsExpected)) fail("AMENDMENT_DOCUMENT_INVALID");
  const oldHash = deps.hashText(await deps.readOldSeal());
  if (docs.baseline.value.oldTransitionSealSha256 !== oldHash || !hash(oldHash)) fail("OLD_TRANSITION_SEAL_MISMATCH");
  const old = await deps.validateOldTransition(docs.baseline.value.commit);
  if (old?.successorCommit !== docs.baseline.value.oldTransitionSuccessor) fail("OLD_TRANSITION_SEAL_MISMATCH");
  await assertLineage(docs.baseline.value, docs.successor.value, deps, input.currentHead);
  await assertMaps(docs.baseline.value, docs.successor.value, deps.baselineProtectedPaths, deps.protectedPaths, deps);
  await assertDescendantMap(docs.successor.value, input.currentHead, deps.protectedPaths, deps);
  return amendmentResult(docs.baseline.value, docs.successor.value, docs.contract.value);
}
