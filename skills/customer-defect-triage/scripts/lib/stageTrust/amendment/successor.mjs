import { canonicalJson } from "../../canonical-json.mjs";
import { sha256 } from "../../sha256.mjs";
import { PRODUCTION_APPROVER } from "../contract.mjs";

export const AMENDMENT_FILES = Object.freeze(["baseline.json", "successor.json", "contract.json", "verification.json", "approval.json", "seal.json"]);
export const ABSENT_BASELINE_BLOB = Object.freeze({ absent: true });
const hash = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const parse = (value) => { try { return JSON.parse(value); } catch { throw new Error("AMENDMENT_V2_INVALID"); } };
const exact = (value, keys) => value && typeof value === "object" && !Array.isArray(value)
  && canonicalJson(Object.keys(value).sort()) === canonicalJson([...keys].sort());

const distinctPaths = (value) => Array.isArray(value) && value.length > 0
  && value.every((path) => typeof path === "string" && path && !path.startsWith("/") && !path.includes(".."))
  && new Set(value).size === value.length;
const samePaths = (left, right) => distinctPaths(left) && distinctPaths(right)
  && canonicalJson([...left].sort()) === canonicalJson([...right].sort());
const validBlob = (value) => value && exact(value, ["oid", "mode", "type"])
  && /^[a-f0-9]{40}$/.test(value.oid) && /^100(?:644|755)$/.test(value.mode) && value.type === "blob";
const absentBaselineBlob = (value) => exact(value, ["absent"]) && value.absent === true;
const exactBlobMap = (value, paths, baseline = false) => value && typeof value === "object" && !Array.isArray(value)
  && samePaths(Object.keys(value), paths) && Object.values(value).every((blob) => validBlob(blob) || baseline && absentBaselineBlob(blob));
const captureDocuments = (files, priorSealSha256) => {
  if (!hash(priorSealSha256) || !exact(files, AMENDMENT_FILES.slice(0, 3))) throw new Error("AMENDMENT_V2_INVALID");
  const [baseline, successor, contract] = AMENDMENT_FILES.slice(0, 3).map((name) => parse(files[name]));
  const valid = exact(baseline, ["schemaVersion", "commit", "tree", "priorAmendmentSealSha256", "protectedBlobs"])
    && baseline.schemaVersion === "customer-defect-triage/stage-trust-amendment-baseline/v2"
    && /^[a-f0-9]{40}$/.test(baseline.commit) && /^[a-f0-9]{40}$/.test(baseline.tree)
    && baseline.priorAmendmentSealSha256 === priorSealSha256
    && exact(successor, ["schemaVersion", "parent", "commit", "tree", "protectedBlobs"])
    && successor.schemaVersion === "customer-defect-triage/stage-trust-amendment-successor/v2"
    && successor.parent === baseline.commit && /^[a-f0-9]{40}$/.test(successor.commit) && /^[a-f0-9]{40}$/.test(successor.tree)
    && exact(contract, ["schemaVersion", "baselineProtectedPaths", "protectedPaths", "changedPaths", "realEvidenceVersion", "stage2Contract"])
    && contract.schemaVersion === "customer-defect-triage/stage-trust-amendment-contract/v2" && contract.realEvidenceVersion === "attempts/v2"
    && samePaths(contract.baselineProtectedPaths, contract.protectedPaths) && samePaths(contract.protectedPaths, contract.changedPaths)
    && exactBlobMap(baseline.protectedBlobs, contract.baselineProtectedPaths, true) && exactBlobMap(successor.protectedBlobs, contract.protectedPaths);
  if (!valid) throw new Error("AMENDMENT_V2_INVALID");
  return { baseline, successor, contract };
};

export const validateSuccessorAmendment = ({ files, priorSealSha256 }) => {
  if (!hash(priorSealSha256) || !exact(files, AMENDMENT_FILES)) throw new Error("AMENDMENT_V2_INVALID");
  const { baseline, successor, contract } = captureDocuments(Object.fromEntries(AMENDMENT_FILES.slice(0, 3).map((name) => [name, files[name]])), priorSealSha256);
  const [verification, approval, seal] = AMENDMENT_FILES.slice(3).map((name) => parse(files[name]));
  if (!exact(verification, ["schemaVersion", "status", "baselineSha256", "successorSha256", "contractSha256"])
    || verification.schemaVersion !== "customer-defect-triage/stage-trust-amendment-verification/v2"
    || verification.status !== "green" || !exact(approval, ["schemaVersion", "approvedBy", "approvalScope", "baselineSha256", "successorSha256", "contractSha256", "verificationSha256"])
    || approval.schemaVersion !== "customer-defect-triage/stage-trust-amendment-approval/v2" || approval.approvedBy !== PRODUCTION_APPROVER
    || approval.approvalScope !== "trust-amendment" || !exact(seal, ["schemaVersion", "status", "baselineSha256", "successorSha256", "contractSha256", "verificationSha256", "approvalSha256"])
    || seal.schemaVersion !== "customer-defect-triage/stage-trust-amendment-seal/v2"
    || seal.status !== "green") throw new Error("AMENDMENT_V2_INVALID");
  const bound = [verification.baselineSha256 === sha256(files["baseline.json"]), verification.successorSha256 === sha256(files["successor.json"]),
    verification.contractSha256 === sha256(files["contract.json"]), approval.verificationSha256 === sha256(files["verification.json"]),
    approval.baselineSha256 === verification.baselineSha256, approval.successorSha256 === verification.successorSha256,
    approval.contractSha256 === verification.contractSha256, seal.approvalSha256 === sha256(files["approval.json"]),
    seal.baselineSha256 === verification.baselineSha256, seal.successorSha256 === verification.successorSha256,
    seal.contractSha256 === verification.contractSha256, seal.verificationSha256 === approval.verificationSha256, successor.parent === baseline.commit];
  if (!bound.every(Boolean)) throw new Error("AMENDMENT_V2_INVALID");
  return Object.freeze({ baseline, successor, contract });
};

const sameEntry = (left, right) => left?.oid === right?.oid && left?.mode === right?.mode && left?.type === right?.type;
const matchesProtectedEntry = (expected, actual) => absentBaselineBlob(expected) ? actual === null : sameEntry(actual, expected);
const exactCommitMap = async (commit, map, deps) => {
  const entries = await Promise.all(Object.entries(map).map(async ([path, expected]) => [expected, await deps.entryAtCommit(commit, path)]));
  return entries.every(([expected, actual]) => matchesProtectedEntry(expected, actual));
};

const validateRepositoryValue = async (value, currentHead, deps) => {
  const { baseline, successor, contract } = value;
  const protectedPaths = Object.keys(successor.protectedBlobs);
  if (deps.verifyRepositoryFiles) await deps.verifyRepositoryFiles(currentHead, protectedPaths);
  const valid = /^[a-f0-9]{40}$/.test(currentHead)
    && (await deps.commitTree(baseline.commit)) === baseline.tree
    && (await deps.commitTree(successor.commit)) === successor.tree
    && await deps.isFirstParentAncestor(baseline.commit, successor.commit)
    && await deps.isFirstParentAncestor(successor.commit, currentHead)
    && samePaths(await deps.changedPathsRange(baseline.commit, successor.commit), contract.changedPaths)
    && await exactCommitMap(baseline.commit, baseline.protectedBlobs, deps)
    && await exactCommitMap(successor.commit, successor.protectedBlobs, deps)
    && await exactCommitMap(currentHead, successor.protectedBlobs, deps);
  if (!valid) throw new Error("AMENDMENT_V2_INVALID");
  return Object.freeze(value);
};

export const validateSuccessorCaptureRepository = async ({ files, priorSealSha256, currentHead }, deps) =>
  validateRepositoryValue(captureDocuments(files, priorSealSha256), currentHead, deps);

export const validateSuccessorRepositoryAuthority = async ({ files, priorSealSha256, currentHead }, deps) =>
  validateRepositoryValue(validateSuccessorAmendment({ files, priorSealSha256 }), currentHead, deps);

export const readLockedSuccessorPackage = async ({ fs, root, directory }) => {
  await fs.assertSafePath(root, directory);
  const metadata = await fs.directoryMetadata(directory);
  const files = await fs.listFiles(directory);
  const validDirectory = metadata.isDirectory && !metadata.isSymbolicLink && (metadata.mode & 0o777) === 0o500
    && (typeof process.getuid !== "function" || metadata.uid === process.getuid());
  if (!validDirectory || !samePaths(files, AMENDMENT_FILES)) throw new Error("AMENDMENT_V2_INVALID");
  const bytes = await Promise.all(AMENDMENT_FILES.map(async (name) => {
    const info = await fs.fileMetadata(directory, name);
    if (!info.isFile || info.isSymbolicLink || info.nlink !== 1 || (info.mode & 0o777) !== 0o400
      || (typeof process.getuid === "function" && info.uid !== process.getuid())) throw new Error("AMENDMENT_V2_INVALID");
    return [name, await fs.readBound(root, `${directory}/${name}`)];
  }));
  return Object.freeze(Object.fromEntries(bytes));
};

const documentText = (value) => canonicalJson(value);
const packageBytes = (documents) => Object.fromEntries(Object.entries(documents).map(([name, value]) => [name, documentText(value)]));
const protectedBlobs = async (commit, paths, entryAtCommit, absent = false) => Object.fromEntries(await Promise.all(paths.map(async (path) => {
  const blob = await entryAtCommit(commit, path);
  if (!blob && !absent) throw new Error("AMENDMENT_V2_INVALID");
  return [path, blob ?? ABSENT_BASELINE_BLOB];
})));
export const captureSuccessorAmendment = async ({ baselineCommit, successorCommit, priorSealSha256 }, deps) => {
  const changedPaths = [...await deps.changedPathsRange(baselineCommit, successorCommit)].sort();
  if (!hash(priorSealSha256) || !Array.isArray(changedPaths) || !changedPaths.length || new Set(changedPaths).size !== changedPaths.length) throw new Error("AMENDMENT_V2_INVALID");
  const [baselineTree, successorTree] = await Promise.all([deps.commitTree(baselineCommit), deps.commitTree(successorCommit)]);
  const baseline = { schemaVersion: "customer-defect-triage/stage-trust-amendment-baseline/v2", commit: baselineCommit, tree: baselineTree,
    priorAmendmentSealSha256: priorSealSha256, protectedBlobs: await protectedBlobs(baselineCommit, changedPaths, deps.entryAtCommit, true) };
  const successor = { schemaVersion: "customer-defect-triage/stage-trust-amendment-successor/v2", parent: baselineCommit, commit: successorCommit,
    tree: successorTree, protectedBlobs: await protectedBlobs(successorCommit, changedPaths, deps.entryAtCommit) };
  const contract = { schemaVersion: "customer-defect-triage/stage-trust-amendment-contract/v2", baselineProtectedPaths: changedPaths,
    protectedPaths: changedPaths, changedPaths, realEvidenceVersion: "attempts/v2", stage2Contract: deps.stage2Contract };
  await deps.writePackage({ "baseline.json": baseline, "successor.json": successor, "contract.json": contract });
  return Object.freeze({ baseline, successor, contract });
};
export const verifySuccessorAmendment = async ({ priorSealSha256, currentHead }, deps) => {
  const files = await deps.readFiles(AMENDMENT_FILES.slice(0, 3));
  await validateSuccessorCaptureRepository({ files, priorSealSha256, currentHead }, deps);
  const verification = { schemaVersion: "customer-defect-triage/stage-trust-amendment-verification/v2", status: "green",
    baselineSha256: sha256(files["baseline.json"]), successorSha256: sha256(files["successor.json"]), contractSha256: sha256(files["contract.json"]) };
  await deps.writePackage({ "verification.json": verification }, AMENDMENT_FILES.slice(0, 3));
  return Object.freeze({ verification, priorSealSha256 });
};
export const reviewSuccessorAmendment = async ({ priorSealSha256, currentHead, approvedBy }, deps) => {
  if (approvedBy !== PRODUCTION_APPROVER) throw new Error("AMENDMENT_V2_INVALID");
  const files = await deps.readFiles(AMENDMENT_FILES.slice(0, 4));
  const approval = { schemaVersion: "customer-defect-triage/stage-trust-amendment-approval/v2", approvedBy, approvalScope: "trust-amendment",
    baselineSha256: sha256(files["baseline.json"]), successorSha256: sha256(files["successor.json"]), contractSha256: sha256(files["contract.json"]), verificationSha256: sha256(files["verification.json"]) };
  const seal = { schemaVersion: "customer-defect-triage/stage-trust-amendment-seal/v2", status: "green", baselineSha256: approval.baselineSha256,
    successorSha256: approval.successorSha256, contractSha256: approval.contractSha256, verificationSha256: approval.verificationSha256, approvalSha256: sha256(documentText(approval)) };
  const all = { ...files, "approval.json": documentText(approval), "seal.json": documentText(seal) };
  const validated = await validateSuccessorRepositoryAuthority({ files: all, priorSealSha256, currentHead }, deps);
  await deps.writePackage({ "approval.json": approval, "seal.json": seal }, AMENDMENT_FILES.slice(0, 4), true);
  return validated;
};
