import { canonicalJson } from "../../canonical-json.mjs";
import { sha256 } from "../../sha256.mjs";
import { PRODUCTION_APPROVER, stage2ContractVariant, text } from "../contract.mjs";
import { amendmentVariant } from "./variant.mjs";

export const AMENDMENT_FILES = Object.freeze(["baseline.json", "successor.json", "contract.json", "verification.json", "approval.json", "seal.json"]);
export const ABSENT_BLOB = Object.freeze({ absent: true });
const hash = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const parse = (value, variant) => { try { return JSON.parse(value); } catch { throw new Error(variant.error); } };
const exact = (value, keys) => value && typeof value === "object" && !Array.isArray(value)
  && canonicalJson(Object.keys(value).sort()) === canonicalJson([...keys].sort());

const distinctPaths = (value) => Array.isArray(value) && value.length > 0
  && value.every((path) => typeof path === "string" && path && !path.startsWith("/") && !path.includes(".."))
  && new Set(value).size === value.length;
const samePaths = (left, right) => distinctPaths(left) && distinctPaths(right)
  && canonicalJson([...left].sort()) === canonicalJson([...right].sort());
const validBlob = (value) => value && exact(value, ["oid", "mode", "type"])
  && /^[a-f0-9]{40}$/.test(value.oid) && /^100(?:644|755)$/.test(value.mode) && value.type === "blob";
const absentBlob = (value) => exact(value, ["absent"]) && value.absent === true;
const exactBlobMap = (value, paths) => value && typeof value === "object" && !Array.isArray(value)
  && samePaths(Object.keys(value), paths) && Object.values(value).every((blob) => validBlob(blob) || absentBlob(blob));
const captureDocuments = (files, priorSealSha256, variant) => {
  if (!hash(priorSealSha256) || !exact(files, AMENDMENT_FILES.slice(0, 3))) throw new Error(variant.error);
  const [baseline, successor, contract] = AMENDMENT_FILES.slice(0, 3).map((name) => parse(files[name], variant));
  const valid = exact(baseline, ["schemaVersion", "commit", "tree", "priorAmendmentSealSha256", "protectedBlobs"])
    && baseline.schemaVersion === variant.schemas.baseline
    && /^[a-f0-9]{40}$/.test(baseline.commit) && /^[a-f0-9]{40}$/.test(baseline.tree)
    && baseline.priorAmendmentSealSha256 === priorSealSha256
    && exact(successor, ["schemaVersion", "parent", "commit", "tree", "protectedBlobs"])
    && successor.schemaVersion === variant.schemas.successor
    && successor.parent === baseline.commit && /^[a-f0-9]{40}$/.test(successor.commit) && /^[a-f0-9]{40}$/.test(successor.tree)
    && exact(contract, ["schemaVersion", "baselineProtectedPaths", "protectedPaths", "changedPaths", "realEvidenceVersion", "stage2Contract"])
    && contract.schemaVersion === variant.schemas.contract && contract.realEvidenceVersion === variant.evidence
    && canonicalJson(contract.stage2Contract) === canonicalJson(stage2ContractVariant(variant.version))
    && samePaths(contract.baselineProtectedPaths, contract.protectedPaths) && distinctPaths(contract.changedPaths)
    && contract.changedPaths.every((path) => contract.protectedPaths.includes(path))
    && exactBlobMap(baseline.protectedBlobs, contract.baselineProtectedPaths) && exactBlobMap(successor.protectedBlobs, contract.protectedPaths);
  if (!valid) throw new Error(variant.error);
  return { baseline, successor, contract };
};

export const validateSuccessorAmendment = ({ files, priorSealSha256, version = "v2" }) => {
  const variant = amendmentVariant(version);
  if (!hash(priorSealSha256) || !exact(files, AMENDMENT_FILES)) throw new Error(variant.error);
  const { baseline, successor, contract } = captureDocuments(Object.fromEntries(AMENDMENT_FILES.slice(0, 3).map((name) => [name, files[name]])), priorSealSha256, variant);
  const [verification, approval, seal] = AMENDMENT_FILES.slice(3).map((name) => parse(files[name], variant));
  if (!exact(verification, ["schemaVersion", "status", "baselineSha256", "successorSha256", "contractSha256"])
    || verification.schemaVersion !== variant.schemas.verification
    || verification.status !== "green" || !exact(approval, ["schemaVersion", "approvedBy", "approvalScope", "baselineSha256", "successorSha256", "contractSha256", "verificationSha256"])
    || approval.schemaVersion !== variant.schemas.approval || approval.approvedBy !== PRODUCTION_APPROVER
    || approval.approvalScope !== "trust-amendment" || !exact(seal, ["schemaVersion", "status", "baselineSha256", "successorSha256", "contractSha256", "verificationSha256", "approvalSha256"])
    || seal.schemaVersion !== variant.schemas.seal
    || seal.status !== "green") throw new Error(variant.error);
  const bound = [verification.baselineSha256 === sha256(files["baseline.json"]), verification.successorSha256 === sha256(files["successor.json"]),
    verification.contractSha256 === sha256(files["contract.json"]), approval.verificationSha256 === sha256(files["verification.json"]),
    approval.baselineSha256 === verification.baselineSha256, approval.successorSha256 === verification.successorSha256,
    approval.contractSha256 === verification.contractSha256, seal.approvalSha256 === sha256(version === "v2" ? canonicalJson(approval) : files["approval.json"]),
    seal.baselineSha256 === verification.baselineSha256, seal.successorSha256 === verification.successorSha256,
    seal.contractSha256 === verification.contractSha256, seal.verificationSha256 === approval.verificationSha256, successor.parent === baseline.commit];
  if (!bound.every(Boolean)) throw new Error(variant.error);
  return Object.freeze({ baseline, successor, contract });
};

const sameEntry = (left, right) => left?.oid === right?.oid && left?.mode === right?.mode && left?.type === right?.type;
const matchesProtectedEntry = (expected, actual) => absentBlob(expected) ? actual === null : sameEntry(actual, expected);
const exactCommitMap = async (commit, map, deps) => {
  const entries = await Promise.all(Object.entries(map).map(async ([path, expected]) => [expected, await deps.entryAtCommit(commit, path)]));
  return entries.every(([expected, actual]) => matchesProtectedEntry(expected, actual));
};

const compareHeadMap = (variant, currentHead, successorCommit) => variant.version !== "v8" || currentHead === successorCommit;
const validateRepositoryValue = async (value, currentHead, deps, variant) => {
  const { baseline, successor, contract } = value;
  const checkHead = compareHeadMap(variant, currentHead, successor.commit);
  if (deps.verifyRepositoryMap && checkHead) await deps.verifyRepositoryMap(currentHead, successor.protectedBlobs);
  const preservesPriorSurface = (deps.requiredProtectedPaths ?? []).every((path) => contract.protectedPaths.includes(path));
  const valid = /^[a-f0-9]{40}$/.test(currentHead)
    && (await deps.commitTree(baseline.commit)) === baseline.tree
    && (await deps.commitTree(successor.commit)) === successor.tree
    && await deps.isFirstParentAncestor(baseline.commit, successor.commit)
    && await deps.isFirstParentAncestor(successor.commit, currentHead)
    && samePaths(await deps.changedPathsRange(baseline.commit, successor.commit), contract.changedPaths)
    && preservesPriorSurface
    && await exactCommitMap(baseline.commit, baseline.protectedBlobs, deps)
    && await exactCommitMap(successor.commit, successor.protectedBlobs, deps)
    && (!checkHead || await exactCommitMap(currentHead, successor.protectedBlobs, deps));
  if (!valid) throw new Error(variant.error);
  return Object.freeze(value);
};

export const validateSuccessorCaptureRepository = async ({ files, priorSealSha256, currentHead, version = "v2" }, deps) => {
  const variant = amendmentVariant(version);
  return validateRepositoryValue(captureDocuments(files, priorSealSha256, variant), currentHead, deps, variant);
};

export const validateSuccessorRepositoryAuthority = async ({ files, priorSealSha256, currentHead, version = "v2" }, deps) => {
  const variant = amendmentVariant(version);
  return validateRepositoryValue(validateSuccessorAmendment({ files, priorSealSha256, version }), currentHead, deps, variant);
};

export const readLockedSuccessorPackage = async ({ fs, root, directory, version = "v2" }) => {
  const variant = amendmentVariant(version);
  try {
    await fs.assertSafePath(root, directory);
    const metadata = await fs.directoryMetadata(directory), files = await fs.listFiles(directory);
    const validDirectory = metadata.isDirectory && !metadata.isSymbolicLink && (metadata.mode & 0o777) === 0o500
      && (typeof process.getuid !== "function" || metadata.uid === process.getuid());
    if (!validDirectory || !samePaths(files, AMENDMENT_FILES)) throw new Error(variant.error);
    const bytes = await Promise.all(AMENDMENT_FILES.map(async (name) => {
      const info = await fs.fileMetadata(directory, name);
      if (!info.isFile || info.isSymbolicLink || info.nlink !== 1 || (info.mode & 0o777) !== 0o400
        || (typeof process.getuid === "function" && info.uid !== process.getuid())) throw new Error(variant.error);
      const value = await fs.readBound(root, `${directory}/${name}`);
      if (text(parse(value, variant)) !== value) throw new Error(variant.error);
      return [name, value];
    }));
    return Object.freeze(Object.fromEntries(bytes));
  } catch (error) { throw new Error(error.message === variant.error ? variant.error : variant.error); }
};

const documentText = text;
const approvalHash = (bytes, approval, version) => sha256(version === "v2" ? canonicalJson(approval) : bytes);
const protectedBlobs = async (commit, paths, entryAtCommit) => Object.fromEntries(await Promise.all(paths.map(async (path) => {
  const blob = await entryAtCommit(commit, path);
  return [path, blob ?? ABSENT_BLOB];
})));
export const captureSuccessorAmendment = async ({ baselineCommit, successorCommit, priorSealSha256, version = "v2" }, deps) => {
  const variant = amendmentVariant(version);
  if (!/^[a-f0-9]{40}$/.test(baselineCommit) || !/^[a-f0-9]{40}$/.test(successorCommit) || !hash(priorSealSha256)
    || canonicalJson(deps.stage2Contract) !== canonicalJson(stage2ContractVariant(version))) throw new Error(variant.error);
  const [changed, baselineTree, successorTree, ancestor] = await Promise.all([deps.changedPathsRange(baselineCommit, successorCommit),
    deps.commitTree(baselineCommit), deps.commitTree(successorCommit), deps.isFirstParentAncestor(baselineCommit, successorCommit)]);
  const changedPaths = [...changed].sort();
  if (!ancestor || !Array.isArray(changedPaths) || !changedPaths.length || new Set(changedPaths).size !== changedPaths.length
    || !/^[a-f0-9]{40}$/.test(baselineTree) || !/^[a-f0-9]{40}$/.test(successorTree)) throw new Error(variant.error);
  const resolved = typeof deps.protectedPaths === "function" ? await deps.protectedPaths(changedPaths) : deps.protectedPaths ?? changedPaths;
  const protectedPaths = [...new Set(resolved)].sort();
  if (!distinctPaths(protectedPaths) || !changedPaths.every((path) => protectedPaths.includes(path))) throw new Error(variant.error);
  const baseline = { schemaVersion: variant.schemas.baseline, commit: baselineCommit, tree: baselineTree,
    priorAmendmentSealSha256: priorSealSha256, protectedBlobs: await protectedBlobs(baselineCommit, protectedPaths, deps.entryAtCommit) };
  const successor = { schemaVersion: variant.schemas.successor, parent: baselineCommit, commit: successorCommit,
    tree: successorTree, protectedBlobs: await protectedBlobs(successorCommit, protectedPaths, deps.entryAtCommit) };
  const contract = { schemaVersion: variant.schemas.contract, baselineProtectedPaths: protectedPaths,
    protectedPaths, changedPaths, realEvidenceVersion: variant.evidence, stage2Contract: stage2ContractVariant(version) };
  await validateSuccessorCaptureRepository({ files: { "baseline.json": text(baseline), "successor.json": text(successor),
    "contract.json": text(contract) }, priorSealSha256, currentHead: successorCommit, version }, deps);
  await deps.writePackage({ "baseline.json": baseline, "successor.json": successor, "contract.json": contract });
  return Object.freeze({ baseline, successor, contract });
};
export const verifySuccessorAmendment = async ({ priorSealSha256, currentHead, version = "v2" }, deps) => {
  const variant = amendmentVariant(version);
  const files = await deps.readFiles(AMENDMENT_FILES.slice(0, 3));
  await validateSuccessorCaptureRepository({ files, priorSealSha256, currentHead, version }, deps);
  const verification = { schemaVersion: variant.schemas.verification, status: "green",
    baselineSha256: sha256(files["baseline.json"]), successorSha256: sha256(files["successor.json"]), contractSha256: sha256(files["contract.json"]) };
  await deps.writePackage({ "verification.json": verification }, AMENDMENT_FILES.slice(0, 3));
  return Object.freeze({ verification, priorSealSha256 });
};
export const reviewSuccessorAmendment = async ({ priorSealSha256, currentHead, approvedBy, version = "v2" }, deps) => {
  const variant = amendmentVariant(version);
  if (approvedBy !== PRODUCTION_APPROVER) throw new Error(variant.error);
  const files = await deps.readFiles(AMENDMENT_FILES.slice(0, 4));
  const approval = { schemaVersion: variant.schemas.approval, approvedBy, approvalScope: "trust-amendment",
    baselineSha256: sha256(files["baseline.json"]), successorSha256: sha256(files["successor.json"]), contractSha256: sha256(files["contract.json"]), verificationSha256: sha256(files["verification.json"]) };
  const seal = { schemaVersion: variant.schemas.seal, status: "green", baselineSha256: approval.baselineSha256,
    successorSha256: approval.successorSha256, contractSha256: approval.contractSha256, verificationSha256: approval.verificationSha256, approvalSha256: approvalHash(documentText(approval), approval, version) };
  const all = { ...files, "approval.json": documentText(approval), "seal.json": documentText(seal) };
  const validated = await validateSuccessorRepositoryAuthority({ files: all, priorSealSha256, currentHead, version }, deps);
  await deps.writePackage({ "approval.json": approval, "seal.json": seal }, AMENDMENT_FILES.slice(0, 4), true);
  return validated;
};
