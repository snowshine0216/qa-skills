import { canonicalJson } from "../../canonical-json.mjs";
import { sha256 } from "../../sha256.mjs";

export const AMENDMENT_FILES = Object.freeze(["baseline.json", "successor.json", "contract.json", "verification.json", "approval.json", "seal.json"]);
const hash = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const parse = (value) => { try { return JSON.parse(value); } catch { throw new Error("AMENDMENT_V2_INVALID"); } };
const exact = (value, keys) => value && typeof value === "object" && !Array.isArray(value)
  && canonicalJson(Object.keys(value).sort()) === canonicalJson([...keys].sort());

export const validateSuccessorAmendment = ({ files, priorSealSha256 }) => {
  if (!hash(priorSealSha256) || !exact(files, AMENDMENT_FILES)) throw new Error("AMENDMENT_V2_INVALID");
  const [baseline, successor, contract, verification, approval, seal] = AMENDMENT_FILES.map((name) => parse(files[name]));
  if (!exact(baseline, ["schemaVersion", "commit", "tree", "priorAmendmentSealSha256", "protectedBlobs"])
    || baseline.schemaVersion !== "customer-defect-triage/stage-trust-amendment-baseline/v2"
    || baseline.priorAmendmentSealSha256 !== priorSealSha256
    || !exact(successor, ["schemaVersion", "parent", "commit", "tree", "protectedBlobs"])
    || successor.schemaVersion !== "customer-defect-triage/stage-trust-amendment-successor/v2"
    || !exact(contract, ["schemaVersion", "baselineProtectedPaths", "protectedPaths", "changedPaths", "realEvidenceVersion", "stage2Contract"])
    || contract.schemaVersion !== "customer-defect-triage/stage-trust-amendment-contract/v2"
    || !exact(verification, ["schemaVersion", "status", "baselineSha256", "successorSha256", "contractSha256"])
    || verification.status !== "green" || !exact(approval, ["schemaVersion", "approvedBy", "approvalScope", "baselineSha256", "successorSha256", "contractSha256", "verificationSha256"])
    || approval.approvalScope !== "trust-amendment" || !exact(seal, ["schemaVersion", "status", "baselineSha256", "successorSha256", "contractSha256", "verificationSha256", "approvalSha256"])
    || seal.status !== "green") throw new Error("AMENDMENT_V2_INVALID");
  const bound = [verification.baselineSha256 === sha256(files["baseline.json"]), verification.successorSha256 === sha256(files["successor.json"]),
    verification.contractSha256 === sha256(files["contract.json"]), approval.verificationSha256 === sha256(files["verification.json"]),
    seal.approvalSha256 === sha256(files["approval.json"]), successor.parent === baseline.commit];
  const protectedPaths = contract.protectedPaths;
  if (!Array.isArray(protectedPaths) || new Set(protectedPaths).size !== protectedPaths.length
    || canonicalJson([...protectedPaths].sort()) !== canonicalJson([...contract.changedPaths].sort())
    || canonicalJson(Object.keys(successor.protectedBlobs).sort()) !== canonicalJson([...protectedPaths].sort())) throw new Error("AMENDMENT_V2_INVALID");
  if (!bound.every(Boolean)) throw new Error("AMENDMENT_V2_INVALID");
  return Object.freeze({ baseline, successor, contract });
};

const documentText = (value) => canonicalJson(value);
const packageBytes = (documents) => Object.fromEntries(Object.entries(documents).map(([name, value]) => [name, documentText(value)]));
const protectedBlobs = async (commit, paths, entryAtCommit) => Object.fromEntries(await Promise.all(paths.map(async (path) => [path, await entryAtCommit(commit, path)])));
export const captureSuccessorAmendment = async ({ baselineCommit, successorCommit, priorSealSha256 }, deps) => {
  const changedPaths = await deps.changedPaths(successorCommit);
  if (!hash(priorSealSha256) || !Array.isArray(changedPaths) || !changedPaths.length || new Set(changedPaths).size !== changedPaths.length) throw new Error("AMENDMENT_V2_INVALID");
  const [baselineTree, successorTree] = await Promise.all([deps.commitTree(baselineCommit), deps.commitTree(successorCommit)]);
  const baseline = { schemaVersion: "customer-defect-triage/stage-trust-amendment-baseline/v2", commit: baselineCommit, tree: baselineTree,
    priorAmendmentSealSha256: priorSealSha256, protectedBlobs: await protectedBlobs(baselineCommit, changedPaths, deps.entryAtCommit) };
  const successor = { schemaVersion: "customer-defect-triage/stage-trust-amendment-successor/v2", parent: baselineCommit, commit: successorCommit,
    tree: successorTree, protectedBlobs: await protectedBlobs(successorCommit, changedPaths, deps.entryAtCommit) };
  const contract = { schemaVersion: "customer-defect-triage/stage-trust-amendment-contract/v2", baselineProtectedPaths: changedPaths,
    protectedPaths: changedPaths, changedPaths, realEvidenceVersion: "attempts/v2", stage2Contract: deps.stage2Contract };
  await deps.writePackage({ "baseline.json": baseline, "successor.json": successor, "contract.json": contract });
  return Object.freeze({ baseline, successor, contract });
};
export const verifySuccessorAmendment = async ({ priorSealSha256 }, deps) => {
  const files = await deps.readFiles(AMENDMENT_FILES.slice(0, 3));
  const verification = { schemaVersion: "customer-defect-triage/stage-trust-amendment-verification/v2", status: "green",
    baselineSha256: sha256(files["baseline.json"]), successorSha256: sha256(files["successor.json"]), contractSha256: sha256(files["contract.json"]) };
  await deps.writePackage({ "verification.json": verification }, AMENDMENT_FILES.slice(0, 3));
  return Object.freeze({ verification, priorSealSha256 });
};
export const reviewSuccessorAmendment = async ({ priorSealSha256, approvedBy }, deps) => {
  const files = await deps.readFiles(AMENDMENT_FILES.slice(0, 4));
  const approval = { schemaVersion: "customer-defect-triage/stage-trust-amendment-approval/v2", approvedBy, approvalScope: "trust-amendment",
    baselineSha256: sha256(files["baseline.json"]), successorSha256: sha256(files["successor.json"]), contractSha256: sha256(files["contract.json"]), verificationSha256: sha256(files["verification.json"]) };
  const seal = { schemaVersion: "customer-defect-triage/stage-trust-amendment-seal/v2", status: "green", baselineSha256: approval.baselineSha256,
    successorSha256: approval.successorSha256, contractSha256: approval.contractSha256, verificationSha256: approval.verificationSha256, approvalSha256: sha256(documentText(approval)) };
  const all = { ...files, "approval.json": documentText(approval), "seal.json": documentText(seal) };
  const validated = validateSuccessorAmendment({ files: all, priorSealSha256 });
  await deps.writePackage({ "approval.json": approval, "seal.json": seal }, AMENDMENT_FILES.slice(0, 4), true);
  return validated;
};
