import { canonicalJson } from "../canonical-json.mjs";
import { PRODUCTION_APPROVER, STAGE_2_TRANSITION_CONTRACT, SUCCESSOR_CHANGED_PATHS, SUCCESSOR_PATHS, TRANSITION_FILES, blob, blobMap, digest, gateRoot, hash, oid,
  registryRecord, text, transitionHashes, validateApproval, validateNames, validatePredecessor,
  validateStageContract, validateSuccessor, validateVerification } from "./contract.mjs";
import { documentRecords, fail, schemaRecords } from "./registry.mjs";
export { validStage6OperatorJoin } from "./stage6.mjs"; export { validStage4Cohesion } from "./stage4.mjs";
const equal = (left, right) => canonicalJson(left) === canonicalJson(right);
const sum = (bytes, deps) => (deps.hashText ?? digest)(bytes);
const manifestEntry = (line) => {
  const match = /^([a-f0-9]{64})  (\.\/(?:[^/\n]+\/)*[^/\n]+)$/.exec(line);
  return match?.[2].slice(2).split("/").every((part) => part !== "." && part !== "..") ? match : null;
};
export const validateRelocatedArtifactTree = async (root, expected, deps) => {
  const manifest = await deps.readStage1Source(root, `${root}/migration-manifest.sha256`);
  const rows = (manifest.endsWith("\n") ? manifest.slice(0, -1).split("\n") : []).map(manifestEntry);
  const invalid = sum(manifest, deps) !== expected.manifestSha256 || rows.length !== expected.count || rows.some((row) => !row)
    || new Set(rows.map((row) => row[2])).size !== rows.length;
  if (invalid) fail("RELOCATED_ARTIFACT_TREE_INVALID");
  const listed = rows.map((row) => row[2].slice(2)).sort();
  const postMigration = new Set(expected.postMigrationFiles ?? []);
  const tree = await deps.listBoundFiles(root), files = (value) => (value.files ?? value)
    .filter((path) => path !== "migration-manifest.sha256" && !postMigration.has(path)).sort();
  if (!equal(listed, files(tree))) fail("RELOCATED_ARTIFACT_TREE_INVALID");
  await Promise.all(rows.map(async ([, expectedHash, path]) => {
    if (sum(await deps.readStage1Source(root, `${root}/${path}`), deps) !== expectedHash) fail("RELOCATED_ARTIFACT_TREE_INVALID");
  }));
  const finalTree = await deps.listBoundFiles(root);
  if (tree.snapshot) await deps.validateBoundSnapshot(tree.snapshot);
  if (!equal(listed, files(finalTree))) fail("RELOCATED_ARTIFACT_TREE_INVALID");
  if (finalTree.snapshot) await deps.validateBoundSnapshot(finalTree.snapshot);
};
export const assertBoundHash = async (path, expected, deps, code) => sum(await deps.readBound(deps.safeRoot, path), deps) === expected ? undefined : fail(code);
export const validateStage5Anchor = async (anchor, predecessor, digestValue, deps) => {
  if ((await deps.commitParents(anchor)).length !== 1 || (await deps.commitParent(anchor)) !== predecessor.stage4Commit) fail("STAGE5_ENTRY_INVALID");
  const trailers = (await deps.commitMessage(anchor)).split("\n");
  const expected = [`Customer-Defect-Triage-Stage-4-Gate: ${predecessor.stage4Commit}`,
    `Customer-Defect-Triage-Stage-4-Preflight-SHA256: ${digestValue}`];
  if (expected.some((line) => trailers.filter((item) => item === line).length !== 1)) fail("STAGE5_ENTRY_INVALID");
};
const document = async (name, deps) => {
  const raw = await deps.readDocument(name), value = raw?.value ?? raw;
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("TRANSITION_DOCUMENT_INVALID");
  if (raw?.text && raw.text !== text(value)) fail("NONCANONICAL_TRANSITION_DOCUMENT");
  return { value, bytes: raw?.text ?? text(value) };
};
const exactMap = async (commit, map, deps, code) => {
  for (const [path, expected] of Object.entries(map)) {
    const actual = await deps.entryAtCommit(commit, path);
    if (!blob(actual) || actual.oid !== expected.oid || actual.mode !== expected.mode) fail(code);
  }
};
const protectedFiles = async (names, deps, directory, final) => {
  const info = deps.directoryMetadata && (await deps.directoryMetadata(directory));
  const wrongDirectory = info && (!info.isDirectory || info.isSymbolicLink || info.nlink < 2
    || (info.mode & 0o777) !== (final ? 0o500 : 0o700)
    || (typeof process.getuid === "function" && info.uid !== process.getuid()));
  if (wrongDirectory) fail("TRANSITION_DIRECTORY_UNPROTECTED");
  for (const name of names) {
    const file = deps.fileMetadata ? await deps.fileMetadata(name) : await deps.assertProtectedFile(directory, name);
    const wrongFile = !file || !file.isFile || file.isSymbolicLink || file.nlink !== 1
      || (file.mode & 0o777) !== 0o400
      || (typeof process.getuid === "function" && file.uid !== undefined && file.uid !== process.getuid());
    if (wrongFile) fail("TRANSITION_FILE_UNPROTECTED");
  }
};
const promotion = async (predecessor, deps) => {
  const result = await deps.validatePromotion(predecessor);
  if (!result?.closure || !hash(result.closureSha256) || !hash(result.sealSha256)) fail("PREDECESSOR_PROMOTION_MISMATCH");
  return result;
};
const validatePredecessorRoot = async (predecessor, deps) => {
  validatePredecessor(predecessor, Object.keys(predecessor.protectedBlobs ?? {}));
  const source = await promotion(predecessor, deps);
  if (source.closureSha256 !== predecessor.promotionClosureSha256
    || source.sealSha256 !== predecessor.promotionSealSha256
    || !equal(blobMap(source.closure.boundRepositoryBlobs), predecessor.protectedBlobs)) fail("PREDECESSOR_PROMOTION_MISMATCH");
  if (deps.approvedPredecessor && predecessor.commit !== deps.approvedPredecessor) fail("PREDECESSOR_PROMOTION_MISMATCH");
  if ((await deps.commitTree(predecessor.commit)) !== predecessor.tree) fail("PREDECESSOR_PROMOTION_MISMATCH");
  await exactMap(predecessor.commit, predecessor.protectedBlobs, deps, "PREDECESSOR_BLOB_MISMATCH");
};
const validateSuccessorAncestry = async (predecessor, successor, deps) => {
  const multipleParents = deps.commitParents && (await deps.commitParents(successor.commit)).length !== 1;
  if (successor.parent !== predecessor.commit || multipleParents
    || (await deps.commitParent(successor.commit)) !== predecessor.commit
    || (await deps.commitTree(successor.commit)) !== successor.tree) fail("SUCCESSOR_PARENT_MISMATCH");
};
const validateTransitionFacts = async ({ predecessor, successor, contract, currentHead }, deps) => {
  await validatePredecessorRoot(predecessor, deps);
  validateSuccessor(successor);
  validateStageContract(contract, STAGE_2_TRANSITION_CONTRACT);
  await validateSuccessorAncestry(predecessor, successor, deps);
  if (!equal([...(await deps.changedPaths(successor.commit))].sort(), [...SUCCESSOR_CHANGED_PATHS].sort())) fail("SUCCESSOR_PATH_MISMATCH");
  await exactMap(successor.commit, predecessor.protectedBlobs, deps, "PREDECESSOR_BLOB_MISMATCH");
  await exactMap(successor.commit, successor.protectedBlobs, deps, "SUCCESSOR_BLOB_MISMATCH");
  if (!(await deps.isFirstParentAncestor(successor.commit, currentHead))) fail("SUCCESSOR_NOT_FIRST_PARENT_ANCESTOR");
  await exactMap(currentHead, predecessor.protectedBlobs, deps, "PREDECESSOR_BLOB_MISMATCH");
  await exactMap(currentHead, successor.protectedBlobs, deps, "SUCCESSOR_BLOB_MISMATCH");
  await deps.verifyRepositoryFiles(currentHead, [...new Set([...SUCCESSOR_PATHS, ...Object.keys(predecessor.protectedBlobs)])]);
  if (await deps.worktreeStatus()) fail("DIRTY_SUCCESSOR_PATH");
};
const readTransition = async (directory, names, deps, final = false) => {
  if (deps.safeRoot) await deps.assertSafePath(deps.safeRoot, directory);
  validateNames(await deps.listFiles(), names, "TRANSITION_CARDINALITY");
  await protectedFiles(names, deps, directory, final);
  return Object.fromEntries(await Promise.all(names.map(async (name) => [name.replace(".json", ""), await document(name, deps)])));
};
export const buildClosureRegistry = async ({ root, stages, blobs, stage5Contract = null,
  boundDocuments = {}, stage1Gate = null, deps }) => {
  const blobIds = Object.keys(blobs).map((path) => `repository:${path}`);
  const documents = await documentRecords(root, stages, deps, blobIds, stage5Contract, boundDocuments);
  const evidence = stages.flatMap(([stage, capsule]) => Object.entries(capsule.verification.evidence)
    .flatMap(([id, value]) => value.artifacts.map(({ path, sha256 }, index) =>
      registryRecord(`stage-${stage}:evidence:${id}:${index}.json`, "evidence-artifact", path, { sha256 }))));
  const repository = Object.entries(blobs).map(([path, value]) =>
    registryRecord(`repository:${path}`, "repository-blob", path, { oid: value.oid, mode: value.mode }));
  const results = stages.map(([stage, capsule]) => registryRecord(`stage-${stage}:gate-result.json`, "gate-result",
    capsule.verification.gateResultPath, { sha256: capsule.verification.gateResultSha256 }));
  const sealPaths = [["stage-1:promotion-seal.json", `${gateRoot(root)}/stage-1/promotion/seal.json`],
    ["stage-2:successor-seal.json", `${gateRoot(root)}/stage-2/trust-transition/seal.json`],
    ["stage-2:amendment-seal.json", `${gateRoot(root)}/stage-2/trust-amendment/seal.json`]];
  const seals = await Promise.all(sealPaths.map(async ([id, path]) => registryRecord(id, "transition-seal", path, {
    sha256: deps.hashText(await deps.readBound(root, path)),
    references: id.startsWith("stage-1") && stage1Gate ? ["stage-1:gate-result.json"] : [],
  })));
  const immutable = stage5Contract
    ? [registryRecord("stage-5:immutable-contract.md", "immutable-contract", stage5Contract.path, stage5Contract)] : [];
  const stage1 = stage1Gate
    ? [registryRecord("stage-1:gate-result.json", "promotion-gate-result", stage1Gate.path, { sha256: stage1Gate.sha256 })] : [];
  const bindings = Object.entries(boundDocuments)
    .map(([path, value]) => registryRecord(`repository:${path}`, "immutable-contract", path, value));
  const records = await schemaRecords(root,
    [...documents, ...evidence, ...results, ...stage1, ...seals, ...repository, ...immutable, ...bindings], deps);
  return Object.freeze({ records, documents: stages.map(([, capsule]) => capsule), roots: ["stage-4:capsule:seal.json", "stage-2:amendment-seal.json"] });
};
export async function captureSuccessor(input, deps) {
  if (input.stage !== 2 || !oid(input.predecessorCommit) || !oid(input.successorCommit)
    || !input.outputDir || !input.predecessorSeal) fail("SUCCESSOR_INPUT_INVALID");
  if (deps.approvedPredecessor && input.predecessorCommit !== deps.approvedPredecessor) fail("SUCCESSOR_INPUT_INVALID");
  if ((await deps.commitParent(input.successorCommit)) !== input.predecessorCommit
    || (await deps.worktreeStatus())) fail("SUCCESSOR_PARENT_MISMATCH");
  const source = await promotion({ predecessorSeal: input.predecessorSeal, commit: input.predecessorCommit }, deps);
  const predecessor = {
    schemaVersion: "customer-defect-triage/stage-trust-predecessor/v1", commit: input.predecessorCommit,
    tree: await deps.commitTree(input.predecessorCommit), promotionSealSha256: source.sealSha256,
    promotionClosureSha256: source.closureSha256, protectedBlobs: blobMap(source.closure.boundRepositoryBlobs),
  };
  const protectedBlobs = Object.fromEntries(await Promise.all(SUCCESSOR_PATHS
    .map(async (path) => [path, await deps.entryAtCommit(input.successorCommit, path)])));
  const successor = { schemaVersion: "customer-defect-triage/stage-trust-successor/v1",
    parent: input.predecessorCommit, commit: input.successorCommit,
    tree: await deps.commitTree(input.successorCommit), protectedBlobs };
  await validateTransitionFacts({ predecessor, successor, contract: STAGE_2_TRANSITION_CONTRACT,
    currentHead: input.successorCommit }, deps);
  await deps.writePackage(input.outputDir,
    { "predecessor.json": predecessor, "successor.json": successor, "contract.json": STAGE_2_TRANSITION_CONTRACT }, [], false,
    input.successorCommit);
  return Object.freeze({ files: Object.freeze(["predecessor.json", "successor.json", "contract.json"]) });
}
export async function verifySuccessor(input, deps) {
  if (input.stage !== 2 || !oid(input.currentHead)) fail("SUCCESSOR_INPUT_INVALID");
  const docs = await readTransition(input.directory, TRANSITION_FILES.slice(0, 3), deps);
  await validateTransitionFacts({ predecessor: docs.predecessor.value, successor: docs.successor.value,
    contract: docs.contract.value, currentHead: input.currentHead }, deps);
  const verification = { schemaVersion: "customer-defect-triage/stage-trust-verification/v1",
    status: "green", ...transitionHashes(docs, deps) };
  await deps.writePackage(input.directory, { "verification.json": verification }, TRANSITION_FILES.slice(0, 3), false, input.currentHead);
  return Object.freeze({ verification });
}
export async function reviewSuccessor(input, deps) {
  if (input.stage !== 2 || !input.approvedBy || !oid(input.currentHead)) fail("SUCCESSOR_REVIEW_INPUT_INVALID");
  if (!(await (deps.approveSuccessor ?? ((approvedBy) => approvedBy === PRODUCTION_APPROVER))(input.approvedBy))) fail("SUCCESSOR_REVIEW_INPUT_INVALID");
  const docs = await readTransition(input.directory, TRANSITION_FILES.slice(0, 4), deps);
  await validateTransitionFacts({ predecessor: docs.predecessor.value, successor: docs.successor.value,
    contract: docs.contract.value, currentHead: input.currentHead }, deps);
  validateVerification(docs.verification.value, "customer-defect-triage/stage-trust-verification/v1",
    transitionHashes(docs, deps), "SUCCESSOR_VERIFICATION_INVALID");
  const review = transitionHashes(docs, deps, true);
  const approval = { schemaVersion: "customer-defect-triage/stage-trust-approval/v1",
    approvedBy: input.approvedBy, approvalScope: "successor-transition", ...review };
  const seal = { schemaVersion: "customer-defect-triage/stage-trust-seal/v1", status: "green",
    ...review, approvalSha256: sum(text(approval), deps) };
  await deps.writePackage(input.directory, { "approval.json": approval, "seal.json": seal }, TRANSITION_FILES.slice(0, 4), true, input.currentHead);
  return Object.freeze({ approval, seal });
}
export async function validateSuccessorTransition(input, deps) {
  if (input.stage !== 2 || !oid(input.currentHead)) fail("SUCCESSOR_INPUT_INVALID");
  const docs = await readTransition(input.directory, TRANSITION_FILES, deps, true);
  await validateTransitionFacts({ predecessor: docs.predecessor.value, successor: docs.successor.value,
    contract: docs.contract.value, currentHead: input.currentHead }, deps);
  const review = transitionHashes(docs, deps, true);
  validateVerification(docs.verification.value, "customer-defect-triage/stage-trust-verification/v1",
    transitionHashes(docs, deps), "UNSEALED_SUCCESSOR_CONTRACT");
  validateApproval(docs.approval.value, "customer-defect-triage/stage-trust-approval/v1",
    review, "successor-transition", "UNSEALED_SUCCESSOR_CONTRACT");
  if (docs.approval.value.approvedBy !== PRODUCTION_APPROVER) fail("UNSEALED_SUCCESSOR_CONTRACT");
  validateVerification(docs.seal.value, "customer-defect-triage/stage-trust-seal/v1",
    { ...review, approvalSha256: sum(docs.approval.bytes, deps) }, "UNSEALED_SUCCESSOR_CONTRACT");
  return Object.freeze({ predecessorCommit: docs.predecessor.value.commit,
    successorCommit: docs.successor.value.commit, successorTree: docs.successor.value.tree, contract: STAGE_2_TRANSITION_CONTRACT });
}
