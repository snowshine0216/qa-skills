import { canonicalJson } from "../canonical-json.mjs";
import { CAPSULE_FILES, PRODUCTION_APPROVER, STAGE_2_CONTRACT, STAGE_3_CONTRACT, digest, gateRoot, hash, oid, stageContract, text,
  validateApproval, validateCanonicalGateResult, validateNames, validateStageContract, validateVerification } from "./contract.mjs";
import { evidenceMap, fail, gateResultPath, validGateEvidence } from "./registry.mjs";
import { validateEvidenceProfiles } from "./rollout.mjs";
import { verifyBoundRealArtifacts } from "./stage6.mjs";
import { validRealApproval, validRealVerification } from "./stage6.mjs";
import { assertBoundHash } from "./transition.mjs";
export { validateEvidenceProfiles } from "./rollout.mjs";
const equal = (left, right) => canonicalJson(left) === canonicalJson(right);
const sum = (bytes, deps) => (deps.hashText ?? digest)(bytes);
const pathAt = (root, stage, path) => `${gateRoot(root)}/stage-${stage}/${path}`;
const realPath = (path, root) => ["real/E2/verification.json", "real/E2/approval.json"].includes(path?.replace(`${gateRoot(root)}/stage-2/`, ""));
const keys = (value, expected) => value && typeof value === "object" && !Array.isArray(value) && equal(Object.keys(value).sort(), [...expected].sort());
const parse = (bytes, code) => {
  try {
    return JSON.parse(bytes);
  } catch {
    fail(code);
  }
};
export const readLockedDocs = async (fs, root, directory, names, locked = false) => {
  await fs.assertSafePath(root, directory);
  validateNames(await fs.listFiles(directory), names, "GATE_CAPSULE_CARDINALITY");
  const info = await fs.directoryMetadata(directory);
  const validDirectory = info.isDirectory && !info.isSymbolicLink && info.nlink >= 2
    && (info.mode & 0o777) === (locked ? 0o500 : 0o700)
    && (typeof process.getuid !== "function" || info.uid === process.getuid());
  if (!validDirectory) fail("TRANSITION_DIRECTORY_UNPROTECTED");
  return Object.fromEntries(await Promise.all(names.map(async (name) => {
        const file = await fs.fileMetadata(directory, name);
        const raw = await fs.readDocument(directory, name);
        if (!file.isFile || file.isSymbolicLink || file.nlink !== 1 || (file.mode & 0o777) !== 0o400) fail("TRANSITION_FILE_UNPROTECTED");
        if ((typeof process.getuid === "function" && file.uid !== process.getuid()) || raw.text !== text(raw.value)) fail("TRANSITION_FILE_UNPROTECTED");
        return [name.replace(".json", ""), raw.value];
      })));
};
const readRealE2 = async (input, deps, evidence) => {
  const validPaths = deps.safeRoot && realPath(input.realEvidence, deps.safeRoot)
    && realPath(input.realApproval, deps.safeRoot) && input.realEvidence !== input.realApproval;
  if (!validPaths) fail("GATE_WRITE_INVALID");
  const [verificationBytes, approvalBytes] = await Promise.all([
    deps.readBound(deps.safeRoot, input.realEvidence), deps.readBound(deps.safeRoot, input.realApproval),
  ]);
  const verification = parse(verificationBytes, "REAL_E2_INVALID");
  const approval = parse(approvalBytes, "REAL_E2_INVALID");
  const verificationSha256 = sum(verificationBytes, deps);
  const approvalSha256 = sum(approvalBytes, deps);
  if (!validRealVerification(verification, input.candidateCommit, input.candidateTree)) fail("REAL_E2_INVALID");
  if (!validRealApproval(approval, verification, verificationSha256)) fail("REAL_E2_INVALID");
  if (evidence?.E2?.artifacts?.[0]?.sha256 !== verificationSha256 || evidence?.E2?.artifacts?.[1]?.sha256 !== approvalSha256) fail("REAL_E2_INVALID");
  await verifyBoundRealArtifacts(pathAt(deps.safeRoot, 2, "real/E2"), verification, deps);
  if (
    !(await deps.verifyRealAuthority?.({
      candidateCommit: input.candidateCommit,
      candidateTree: input.candidateTree,
      artifacts: {
        verification: { bytes: verificationBytes, sha256: verificationSha256 },
        approval: { bytes: approvalBytes, sha256: approvalSha256 },
      },
    }))
  )
    fail("REAL_E2_EXTERNAL_AUTHORITY_INVALID");
  return Object.freeze({ verificationSha256, approvalSha256 });
};
const gateVerification = (value, contract, next, root) => {
  const expected = [
    "schemaVersion", "status", "candidateCommit", "candidateTree", "gateResultPath", "gateResultSha256",
    "realEvidencePath", "realApprovalPath", "predecessorSealSha256", "successorSealSha256",
    "predecessorCapsuleSealSha256", "evidence", "nextContract",
  ];
  if (!keys(value, expected) || value.schemaVersion !== "customer-defect-triage/stage-gate-verification/v1") fail("GATE_VERIFICATION_INVALID");
  if (value.status !== "green" || !oid(value.candidateCommit) || !oid(value.candidateTree)) fail("GATE_VERIFICATION_INVALID");
  if (!hash(value.predecessorSealSha256) || !hash(value.successorSealSha256)) fail("GATE_VERIFICATION_INVALID");
  if (!validGateEvidence(value.evidence, contract, next, root) || !equal(value.nextContract, next)) fail("GATE_VERIFICATION_INVALID");
  if (value.gateResultPath !== gateResultPath(root, contract.stage) || !hash(value.gateResultSha256)) fail("GATE_VERIFICATION_INVALID");
  if (contract.stage === 2 && (!realPath(value.realEvidencePath, root) || !realPath(value.realApprovalPath, root))) fail("GATE_VERIFICATION_INVALID");
  if (contract.stage !== 2 && (value.realEvidencePath !== null || value.realApprovalPath !== null)) fail("GATE_VERIFICATION_INVALID");
  const validPredecessorSeal = contract.stage === 2
    ? value.predecessorCapsuleSealSha256 === null : hash(value.predecessorCapsuleSealSha256);
  if (!validPredecessorSeal) fail("GATE_VERIFICATION_INVALID");
};
const transitionSeal = async (input, deps) => {
  const path = pathAt(deps.safeRoot, 2, "trust-transition/seal.json");
  if (input.transitionSeal !== path) fail("GATE_SEAL_MISMATCH");
  await assertBoundHash(path, input.successorSealSha256, deps, "GATE_SEAL_MISMATCH");
};
const predecessorRoots = async (contract, verification, deps, expectedSeal) => {
  if (contract.stage === 2) return;
  const base = pathAt(deps.safeRoot, contract.stage - 1, "gate-capsule");
  const [priorBytes, sealBytes] = await Promise.all([
    deps.readBound(deps.safeRoot, `${base}/verification.json`), deps.readBound(deps.safeRoot, `${base}/seal.json`),
  ]);
  const prior = parse(priorBytes, "GATE_PREDECESSOR_ROOT_MISMATCH");
  const mismatched = sum(sealBytes, deps) !== verification.predecessorCapsuleSealSha256
    || (expectedSeal && expectedSeal !== verification.predecessorCapsuleSealSha256)
    || prior.predecessorSealSha256 !== verification.predecessorSealSha256
    || prior.successorSealSha256 !== verification.successorSealSha256;
  if (mismatched) fail("GATE_PREDECESSOR_ROOT_MISMATCH");
};
export const validateGateCapsule = async (
  capsule, deps, expectedContract = STAGE_2_CONTRACT, expectedNextContract = STAGE_3_CONTRACT,
  predecessorSealSha256 = null,
) => {
  validateNames(Object.keys(capsule ?? {}).map((key) => `${key}.json`), CAPSULE_FILES, "GATE_CAPSULE_CARDINALITY");
  validateStageContract(capsule.contract, expectedContract);
  const { verification, approval, seal } = capsule;
  gateVerification(verification, expectedContract, expectedNextContract, deps.safeRoot);
  await predecessorRoots(expectedContract, verification, deps, predecessorSealSha256);
  const gateResult = await deps.readBound(deps.safeRoot, verification.gateResultPath);
  const value = parse(gateResult, "GATE_RESULT_INVALID");
  const validResult = sum(gateResult, deps) === verification.gateResultSha256 && validateCanonicalGateResult(value, expectedContract)
    && value.candidateCommit === verification.candidateCommit
    && value.candidateTree === verification.candidateTree;
  if (!validResult) fail("GATE_RESULT_INVALID");
  await validateEvidenceProfiles(verification.evidence, expectedContract, deps, verification.candidateCommit, verification.candidateTree,
    verification.predecessorCapsuleSealSha256);
  if (expectedContract.stage === 2) await readRealE2({ ...verification,
    realEvidence: verification.realEvidencePath, realApproval: verification.realApprovalPath }, deps, verification.evidence);
  if (!(await deps.isFirstParentAncestor(verification.candidateCommit, deps.currentHead))) fail("GATE_CANDIDATE_NOT_FIRST_PARENT_ANCESTOR");
  if ((await deps.commitTree(verification.candidateCommit)) !== verification.candidateTree) fail("GATE_CANDIDATE_TREE_MISMATCH");
  const contractSha256 = sum(text(capsule.contract), deps);
  validateApproval(
    approval, "customer-defect-triage/stage-gate-approval/v1",
    { verificationSha256: sum(text(verification), deps), contractSha256 },
    `stage-${expectedContract.stage}-gate`, "GATE_APPROVAL_INVALID",
  );
  if (approval.approvedBy !== PRODUCTION_APPROVER) fail("GATE_APPROVAL_INVALID");
  validateVerification(
    seal,
    "customer-defect-triage/stage-gate-seal/v1",
    {
      verificationSha256: sum(text(verification), deps),
      approvalSha256: sum(text(approval), deps),
      contractSha256,
    },
    "GATE_SEAL_MISMATCH",
  );
  return Object.freeze({ candidateCommit: verification.candidateCommit, contract: expectedContract, nextContract: expectedNextContract });
};
const gateDocuments = (input, contract, nextContract, evidence, resultBytes, deps) => {
  const verification = {
    schemaVersion: "customer-defect-triage/stage-gate-verification/v1", status: "green",
    candidateCommit: input.candidateCommit, candidateTree: input.candidateTree,
    gateResultPath: input.gateResult ?? gateResultPath(deps.safeRoot, contract.stage),
    gateResultSha256: sum(resultBytes, deps),
    realEvidencePath: contract.stage === 2 ? input.realEvidence : null,
    realApprovalPath: contract.stage === 2 ? input.realApproval : null,
    predecessorSealSha256: input.predecessorSealSha256, successorSealSha256: input.successorSealSha256,
    predecessorCapsuleSealSha256: input.predecessorCapsuleSealSha256, evidence, nextContract,
  };
  const contractSha256 = sum(text(contract), deps);
  const approval = {
    schemaVersion: "customer-defect-triage/stage-gate-approval/v1", approvedBy: input.approvedBy,
    approvalScope: `stage-${contract.stage}-gate`, verificationSha256: sum(text(verification), deps), contractSha256,
  };
  const seal = {
    schemaVersion: "customer-defect-triage/stage-gate-seal/v1", status: "green",
    verificationSha256: sum(text(verification), deps), approvalSha256: sum(text(approval), deps), contractSha256,
  };
  return { verification, approval, seal };
};
export async function writeGate(input, deps) {
  const contract = input.contract ?? stageContract(input.stage);
  const nextContract = contract?.nextStage === null ? null : stageContract(contract?.nextStage);
  const validInput = contract && oid(input.candidateCommit) && oid(input.candidateTree)
    && input.directory && input.stage === contract.stage && (contract.stage === 2
      ? input.predecessorCapsuleSealSha256 === null : hash(input.predecessorCapsuleSealSha256));
  if (!validInput) fail("GATE_WRITE_INVALID");
  validateStageContract(contract, stageContract(input.stage));
  if (input.approvedBy !== PRODUCTION_APPROVER) fail("GATE_WRITE_INVALID");
  if (contract.nextStage !== null) validateStageContract(input.nextContract ?? nextContract, nextContract);
  const evidence = evidenceMap(input.evidence ?? []);
  if (!equal(Object.keys(evidence).sort(), [...contract.automated, ...contract.eyeball].sort())) fail("GATE_WRITE_INVALID");
  if (contract.stage === 2) {
    await readRealE2(input, deps, evidence);
    await transitionSeal(input, deps);
  }
  if (contract.stage !== 2 && (input.realEvidence || input.realApproval)) fail("GATE_WRITE_INVALID");
  if (deps.validateTransition) await deps.validateTransition();
  const resultPath = input.gateResult ?? gateResultPath(deps.safeRoot, contract.stage);
  const resultBytes = await deps.readBound(deps.safeRoot, resultPath);
  const result = parse(resultBytes, "GATE_RESULT_INVALID");
  const validResult = validateCanonicalGateResult(result, contract)
    && result.candidateCommit === input.candidateCommit && result.candidateTree === input.candidateTree;
  if (!validResult) fail("GATE_RESULT_INVALID");
  input = { ...input, gateResult: resultPath };
  const { verification, approval, seal } = gateDocuments(input, contract, nextContract, evidence, resultBytes, deps);
  await validateGateCapsule(
    { contract, verification, approval, seal }, { ...deps, currentHead: input.candidateCommit },
    stageContract(input.stage), nextContract,
  );
  await deps.writePackage(
    input.directory,
    { "contract.json": contract, "verification.json": verification, "approval.json": approval, "seal.json": seal },
    [],
    true,
  );
  return Object.freeze({ verification, approval, seal });
}
