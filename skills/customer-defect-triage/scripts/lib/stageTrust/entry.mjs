import { basename, dirname, join } from "node:path";
import { buildClosureRegistry, validateStage5Anchor } from "./transition.mjs";
import { readLockedDocs } from "./gates.mjs";
import { CAPSULE_FILES, PRODUCTION_APPROVER, STAGE5_BOUND_DOCS, STAGE5_CONTRACT_PATH,
  SUCCESSOR_PATHS, hash, oid, stageContract, text, validateBlobMap } from "./contract.mjs";
import { entryAtProtectedBlob } from "./commands/entryAtProtectedBlob.mjs";
import { validateReferenceRegistry } from "./registry.mjs";
import { contractDocuments, hasExactKeys, sameCanonical, stage4GateHash, stage5EntryProfile } from "./authority.mjs";
import { rfc3339 } from "./observation.mjs";
export { stage5EntryProfile } from "./authority.mjs";
const fail = (code) => {
  throw new Error(code);
};
const same = sameCanonical;
const hasKeys = hasExactKeys;
const lockedDocs = (fs, root, directory, required) => readLockedDocs(fs, root, directory, required, true);
const selectedDocuments = async (fs, root, directory, required) => Object.fromEntries(
  await Promise.all(required.map(async (name) => [name.replace(".json", ""),
    JSON.parse(await fs.readBound(root, join(directory, name)))])),
);
const lockedDocument = async (fs, root, path) => {
  await lockedDocs(fs, root, dirname(path), [basename(path)]);
  return fs.readDocument(dirname(path), basename(path));
};
const protectedBlobs = async (commit, fs) => Object.fromEntries(await Promise.all(
  SUCCESSOR_PATHS.map(async (path) => [path, await fs.entryAtCommit(commit, path)]),
));
const allProtectedBlobs = async (commit, fs, context) => ({
  ...(await selectedDocuments(fs, context.root, context.transitionDirectory, ["predecessor.json"])).predecessor.protectedBlobs,
  ...(await protectedBlobs(commit, fs)),
});
const repositoryDocument = async (commit, path, fs) => ({
  path,
  ...(await fs.entryAtCommit(commit, path)),
  sha256: fs.hashText(await fs.textAtCommit(commit, path)),
});
const stage5Contract = (commit, fs) => repositoryDocument(commit, STAGE5_CONTRACT_PATH, fs);
const boundDocuments = async (commit, fs) => Object.fromEntries(await Promise.all(
  STAGE5_BOUND_DOCS.map(async (path) => [path, await repositoryDocument(commit, path, fs)]),
));
const stage1Gate = async (commit, context) => {
  const source = await context.productionPromotion({ commit });
  return { path: join(context.root, "output/customer-defect-triage/gates/stage-1/gate-result.json"), sha256: source.closure.gateDocumentSha256 };
};
const closureRegistry = async (fs, commit, context) => {
  const stages = await Promise.all([2, 3, 4].map(async (stage) => [stage, await lockedDocs(fs, context.root, context.capsuleDirectory(stage), CAPSULE_FILES)]));
  return buildClosureRegistry({
    root: context.root,
    stages,
    blobs: await allProtectedBlobs(commit, fs, context),
    stage5Contract: await stage5Contract(commit, fs),
    boundDocuments: await boundDocuments(commit, fs),
    stage1Gate: await stage1Gate(commit, context),
    deps: fs,
  });
};
const exactBlobs = async (commit, blobs, fs, context) => {
  const expected = await allProtectedBlobs(commit, fs, context);
  validateBlobMap(blobs, Object.keys(expected), "STAGE5_ENTRY_INVALID");
  if (!same(expected, blobs)) fail("STAGE5_ENTRY_INVALID");
};
export const exactSuccessorBlobs = async (commit, blobs, fs) => {
  const expected = await protectedBlobs(commit, fs);
  const successors = Object.fromEntries(SUCCESSOR_PATHS.map((path) => [path, blobs[path]]));
  if (!same(expected, successors)) fail("STAGE5_ENTRY_INVALID");
};
const exactContract = async (commit, locked, fs) => {
  if (!same(await stage5Contract(commit, fs), locked)) fail("STAGE5_ENTRY_INVALID");
};
const exactBoundDocuments = async (commit, locked, fs) => {
  if (!same(await boundDocuments(commit, fs), locked)) fail("STAGE5_ENTRY_INVALID");
};
const validGate = (gate, index) => hasKeys(gate,
  ["approvedBy", "commit", "decision", "evidenceIds", "predecessorStage", "stage"])
  && gate.stage === index + 2 && gate.predecessorStage === index + 1 && oid(gate.commit)
  && gate.decision === "green" && Boolean(gate.approvedBy)
  && same(gate.evidenceIds, [...stageContract(gate.stage).automated, ...stageContract(gate.stage).eyeball]);
const validPredecessor = async (document, fs, context) => {
  const expected = ["schemaVersion", "stage4Commit", "stage4Tree", "capsuleChain", "referenceRegistry",
    "protectedBlobs", "boundDocuments", "stage5Contract", "stage5EntryProfile", "gates", "evidenceClosure", "repositoryContracts"];
  const chain = await fs.validateCapsuleChain();
  if (!hasKeys(document, expected) || document.schemaVersion !== "customer-defect-triage/stage-5-predecessor/v1") fail("STAGE5_ENTRY_INVALID");
  if (!oid(document.stage4Commit) || !oid(document.stage4Tree) || !same(document.capsuleChain, chain)) fail("STAGE5_ENTRY_INVALID");
  if ((await fs.commitTree(document.stage4Commit)) !== document.stage4Tree) fail("STAGE5_ENTRY_INVALID");
  await exactBlobs(document.stage4Commit, document.protectedBlobs, fs, context);
  await exactBoundDocuments(document.stage4Commit, document.boundDocuments, fs);
  await exactContract(document.stage4Commit, document.stage5Contract, fs);
  if (!same(document.stage5EntryProfile, stage5EntryProfile(context.predecessorPath))) fail("STAGE5_ENTRY_INVALID");
  if (!hash(stage4GateHash(document)) || !same(document.evidenceClosure, document.referenceRegistry)) fail("STAGE5_ENTRY_INVALID");
  if (!same(document.repositoryContracts, contractDocuments(document.stage5Contract, document.boundDocuments))) fail("STAGE5_ENTRY_INVALID");
  const gatesValid = Array.isArray(document.gates) && document.gates.length === 3 && document.gates.every(validGate);
  if (!gatesValid) fail("STAGE5_ENTRY_INVALID");
  const closure = await closureRegistry(fs, document.stage4Commit, context);
  await validateReferenceRegistry(document.referenceRegistry, closure.records, { ...fs, commit: document.stage4Commit,
    safeRoot: context.root, boundDocuments: closure.documents, rootIds: closure.roots,
    entryAtCommit: entryAtProtectedBlob(document.protectedBlobs, fs.entryAtCommit) });
  return document;
};
const predecessorGates = async (fs, context) =>
  Promise.all(
    [2, 3, 4].map(async (stage) => {
      const capsule = await lockedDocs(fs, context.root, context.capsuleDirectory(stage), CAPSULE_FILES);
      return { stage, commit: capsule.verification.candidateCommit, decision: "green",
        approvedBy: capsule.approval.approvedBy,
        evidenceIds: [...stageContract(stage).automated, ...stageContract(stage).eyeball], predecessorStage: stage - 1 };
    }),
  );
export const recordPredecessor = async (values, fs, currentHead, context) => {
  if (Number(values["--stage"]) !== 4 || !values["--output"]) fail("STAGE4_PREDECESSOR_INVALID");
  if (await fs.worktreeStatus()) fail("DIRTY_BOUND_PATH");
  const commit = currentHead ?? (await fs.currentHead());
  if (commit !== (await fs.stage4CandidateCommit())) fail("STAGE4_PREDECESSOR_INVALID");
  const closure = await closureRegistry(fs, commit, context);
  const contract = await stage5Contract(commit, fs);
  const bindings = await boundDocuments(commit, fs);
  const document = {
    schemaVersion: "customer-defect-triage/stage-5-predecessor/v1",
    stage4Commit: commit,
    stage4Tree: await fs.commitTree(commit),
    capsuleChain: await fs.validateCapsuleChain(),
    referenceRegistry: closure.records,
    protectedBlobs: await allProtectedBlobs(commit, fs, context),
    boundDocuments: bindings,
    stage5Contract: contract,
    stage5EntryProfile: stage5EntryProfile(context.predecessorPath),
    gates: await predecessorGates(fs, context),
    evidenceClosure: closure.records,
    repositoryContracts: contractDocuments(contract, bindings),
  };
  await fs.writePackage(dirname(values["--output"]), { [basename(values["--output"])]: document }, [], true);
  return document;
};
const sealPayload = async (values, predecessor, predecessorText, anchor, fs) => {
  const predecessorSha256 = fs.hashText(predecessorText);
  const stage4GateTrailer = `Customer-Defect-Triage-Stage-4-Gate: ${predecessor.stage4Commit}`;
  const stage4PreflightTrailer = `Customer-Defect-Triage-Stage-4-Preflight-SHA256: ${predecessorSha256}`;
  return {
    schemaVersion: "customer-defect-triage/stage-entry-seal/v1",
    approvedBy: values["--approved-by"],
    approvedAt: new Date().toISOString(),
    stage4Commit: predecessor.stage4Commit,
    stage4GateResultSha256: stage4GateHash(predecessor),
    predecessorPath: values["--predecessor-file"],
    anchorCommit: anchor,
    anchorTree: await fs.commitTree(anchor),
    predecessorSha256,
    stage4GateTrailer,
    stage4PreflightTrailer,
    capsuleChain: predecessor.capsuleChain,
  };
};
export const sealEntry = async (values, fs, currentHead, context) => {
  const anchor = values["--anchor-commit"] === "HEAD" ? currentHead : values["--anchor-commit"];
  if (Number(values["--stage"]) !== 5 || !oid(anchor) || !values["--approved-by"] || !values["--seal-dir"]) fail("STAGE5_ENTRY_INVALID");
  if (!(await (fs.approveStage5Entry ?? ((approvedBy) => approvedBy === PRODUCTION_APPROVER))(values["--approved-by"]))) fail("STAGE5_ENTRY_INVALID");
  if (await fs.worktreeStatus()) fail("DIRTY_BOUND_PATH");
  const raw = await lockedDocument(fs, context.root, values["--predecessor-file"]);
  const predecessor = await validPredecessor(raw.value, fs, context);
  if (anchor !== currentHead) fail("STAGE5_ENTRY_INVALID");
  const unsigned = await sealPayload(values, predecessor, raw.text, anchor, fs);
  await validateStage5Anchor(anchor, predecessor, unsigned.predecessorSha256, fs);
  const seal = { ...unsigned, contentHash: fs.hashText(text(unsigned)) };
  await fs.writePackage(values["--seal-dir"], { [`${seal.contentHash}.json`]: seal }, [], true);
  return seal;
};
export const validateStage5Seal = async (seal, name, predecessor, predecessorText, values, currentHead, fs) => {
  const unsigned = Object.fromEntries(Object.entries(seal ?? {}).filter(([key]) => key !== "contentHash"));
  const expected = ["schemaVersion", "approvedBy", "approvedAt", "stage4Commit", "stage4GateResultSha256",
    "predecessorPath", "anchorCommit", "anchorTree", "predecessorSha256", "stage4GateTrailer", "stage4PreflightTrailer", "capsuleChain", "contentHash"];
  if (!hasKeys(seal, expected) || seal.approvedBy !== PRODUCTION_APPROVER || name !== `${seal.contentHash}.json`) fail("STAGE5_ENTRY_INVALID");
  if (!hash(seal.contentHash) || seal.contentHash !== fs.hashText(text(unsigned))) fail("STAGE5_ENTRY_INVALID");
  if (seal.schemaVersion !== "customer-defect-triage/stage-entry-seal/v1") fail("STAGE5_ENTRY_INVALID");
  if (!rfc3339(seal.approvedAt) || !/\.\d{3}Z$/.test(seal.approvedAt)) fail("STAGE5_ENTRY_INVALID");
  if (seal.stage4Commit !== predecessor.stage4Commit || seal.stage4GateResultSha256 !== stage4GateHash(predecessor)) fail("STAGE5_ENTRY_INVALID");
  if (seal.predecessorPath !== values["--predecessor-file"] || seal.predecessorSha256 !== fs.hashText(predecessorText)) fail("STAGE5_ENTRY_INVALID");
  if (seal.stage4GateTrailer !== `Customer-Defect-Triage-Stage-4-Gate: ${predecessor.stage4Commit}`) fail("STAGE5_ENTRY_INVALID");
  if (seal.stage4PreflightTrailer !== `Customer-Defect-Triage-Stage-4-Preflight-SHA256: ${fs.hashText(predecessorText)}`) fail("STAGE5_ENTRY_INVALID");
  if (!same(seal.capsuleChain, predecessor.capsuleChain) || !oid(seal.anchorCommit) || !oid(seal.anchorTree)) fail("STAGE5_ENTRY_INVALID");
  const validAnchor = (await fs.commitTree(seal.anchorCommit)) === seal.anchorTree
    && await fs.isFirstParentAncestor(seal.anchorCommit, currentHead);
  if (!validAnchor) fail("STAGE5_ENTRY_INVALID");
};
export const requireStage5Entry = async (values, fs, currentHead, context) => {
  if (!values["--predecessor-file"] || !values["--entry-seal-dir"]) fail("STAGE5_ENTRY_PROFILE_REQUIRED");
  if (await fs.worktreeStatus()) fail("DIRTY_BOUND_PATH");
  const predecessorRaw = await lockedDocument(fs, context.root, values["--predecessor-file"]);
  const predecessor = await validPredecessor(predecessorRaw.value, fs, context);
  const files = await fs.listFiles(values["--entry-seal-dir"]);
  if (files.length !== 1 || !files[0].endsWith(".json")) fail("STAGE5_ENTRY_INVALID");
  const raw = await lockedDocument(fs, context.root, join(values["--entry-seal-dir"], files[0]));
  await validateStage5Seal(raw.value, files[0], predecessor, predecessorRaw.text, values, currentHead, fs);
  await validateStage5Anchor(raw.value.anchorCommit, predecessor, raw.value.predecessorSha256, fs);
  await exactSuccessorBlobs(predecessor.stage4Commit, predecessor.protectedBlobs, fs);
  await exactBoundDocuments(currentHead, predecessor.boundDocuments, fs);
  await exactContract(currentHead, predecessor.stage5Contract, fs);
  return Object.freeze({ anchorCommit: raw.value.anchorCommit, stage4Commit: predecessor.stage4Commit });
};
