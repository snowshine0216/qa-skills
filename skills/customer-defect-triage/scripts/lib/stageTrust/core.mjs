import { join } from "node:path";
import { CAPSULE_FILES, gateRoot, parseClosedOptions, stageContract, text } from "./contract.mjs";
import { readLockedDocs, validateGateCapsule, writeGate } from "./gates.mjs";
import { requireStage5Entry } from "./entry.mjs";
import { validateSuccessorTransition } from "./transition.mjs";
import { historicalTransitionDeps, validateExistingAmendment } from "./amendment/integration.mjs";
import { STAGE7_ROLLOUT_OPTION_KEYS, STAGE7_ROLLOUT_PATHS } from "./authority.mjs";
export const stageTrustOptions = Object.freeze({
  "capture-successor": ["--stage", "--predecessor-seal", "--predecessor-head", "--successor-commit", "--output-dir"],
  "verify-successor": ["--stage", "--transition-dir", "--current-head"],
  "review-successor": ["--stage", "--transition-dir", "--approved-by"],
  "capture-amendment": ["--stage", "--baseline-commit", "--successor-commit", "--output-dir"],
  "verify-amendment": ["--stage", "--amendment-dir", "--current-head"],
  "review-amendment": ["--stage", "--amendment-dir", "--approved-by"],
  "capture-amendment-v2": ["--stage", "--baseline-commit", "--successor-commit", "--output-dir"], "verify-amendment-v2": ["--stage", "--amendment-dir"],
  "review-amendment-v2": ["--stage", "--amendment-dir", "--approved-by"], "capture-amendment-v3": ["--stage", "--baseline-commit", "--successor-commit", "--output-dir"],
  "verify-amendment-v3": ["--stage", "--amendment-dir"], "review-amendment-v3": ["--stage", "--amendment-dir", "--approved-by"],
  "require-entry": ["--stage", "--predecessor-file", "--entry-seal-dir"],
  "write-gate": ["--stage", "--automated", "--eyeball", "--real-evidence", "--real-approval",
    "--transition-seal", "--approved-by", ...STAGE7_ROLLOUT_OPTION_KEYS],
  "require-gate": ["--stage"],
  "record-predecessor": ["--stage", "--output"],
  "seal-entry": ["--stage", "--predecessor-file", "--anchor-commit", "--approved-by", "--seal-dir"],
});
const fail = (code) => { throw new Error(code); };
const gatePath = (root, stage, path = "") => join(root, "output/customer-defect-triage/gates", `stage-${stage}`, path);
const contractEvidence = async (stage, values, fs, root) => {
  const contract = stageContract(stage);
  const csv = (value) => value?.split(",").filter(Boolean) ?? [];
  const automated = values["--automated"] ? csv(values["--automated"]) : contract?.automated;
  const eyeball = values["--eyeball"] ? csv(values["--eyeball"]) : contract?.eyeball;
  const matchingEvidence = contract
    && JSON.stringify(automated) === JSON.stringify(contract.automated)
    && JSON.stringify(eyeball) === JSON.stringify(contract.eyeball);
  if (!matchingEvidence) fail("GATE_WRITE_INVALID");
  return Promise.all(
    Object.entries(contract.evidence).map(async ([id, spec]) => ({
      id,
      profile: spec.profile,
      artifacts: await Promise.all(
        spec.paths.map(async (path) => {
          const absolute = path.startsWith("@repository/") ? path.slice("@repository/".length) : `${gateRoot(root)}/stage-${stage}/${path}`;
          const bytes = path.startsWith("@repository/") ? await fs.readRepositoryBound(absolute) : await fs.readBound(root, absolute);
          return { path: absolute, sha256: fs.hashText(bytes) };
        }),
      ),
    })),
  );
};
export const parseStageTrustArgs = (args) => parseClosedOptions(args, stageTrustOptions); export const stageTrustPaths = (root) => Object.freeze({
    root,
    transition: gatePath(root, 2, "trust-transition"),
    amendment: gatePath(root, 2, "trust-amendment"),
    amendmentV2: gatePath(root, 2, "trust-amendments/v2"), amendmentV3: gatePath(root, 2, "trust-amendments/v3"),
    capsule: (stage) => gatePath(root, stage, "gate-capsule"),
    stage5Predecessor: gatePath(root, 5, "preflight/stage-4-predecessor.json"),
    stage5SealDirectory: join(root, "output/customer-defect-triage/gates/promotion-seals/stage-5"),
    stage1PromotionSeal: gatePath(root, 1, "promotion/seal.json"),
});
export const routeStageTrustVerb = (verb, stage) => {
  if (["capture-successor", "verify-successor", "review-successor"].includes(verb)) return "transition";
  if (["capture-amendment", "verify-amendment", "review-amendment"].includes(verb)) return "amendment";
  if (["capture-amendment-v2", "verify-amendment-v2", "review-amendment-v2"].includes(verb)) return "amendment-v2"; if (["capture-amendment-v3", "verify-amendment-v3", "review-amendment-v3"].includes(verb)) return "amendment-v3";
  if (["record-predecessor", "seal-entry"].includes(verb)) return "entry";
  if (verb === "require-entry") return stage === 2 ? "transition-entry" : "entry";
  if (["write-gate", "require-gate"].includes(verb)) return "gate";
  fail("UNSUPPORTED_STAGE_TRUST_PROFILE");
};
export const validateStage7Options = (stage, values, root) => {
  if (stage !== 7) return;
  const activeRoot = root ?? values["--shadow-scope"]?.split("/output/customer-defect-triage/gates/stage-7/")[0];
  if (!activeRoot) fail("GATE_WRITE_INVALID");
  const gate = gatePath(activeRoot, 7);
  const valid = STAGE7_ROLLOUT_OPTION_KEYS.every((key, index) =>
    values[key] === join(gate, STAGE7_ROLLOUT_PATHS[index]));
  if (!valid) fail("GATE_WRITE_INVALID");
};
export const createTransitionDeps = ({ fs, paths, directory, validatePromotion, approvedPredecessor }) => ({
  ...fs,
  safeRoot: paths.root,
  approvedPredecessor,
  validatePromotion,
  listFiles: () => fs.listFiles(directory),
  readDocument: (name) => fs.readDocument(directory, name),
  fileMetadata: (name) => fs.fileMetadata(directory, name),
  directoryMetadata: () => fs.directoryMetadata(directory),
  writePackage: (path, documents, prior = [], final = false, selectedCommit) =>
    fs.writePackage(path, documents, prior, final, paths.root, selectedCommit),
});
export const createStage5Deps = ({ fs, paths, requireCapsuleChain, currentHead, transitionDeps }) => ({
  ...fs,
  writePackage: (path, documents, prior = [], final = false) =>
    fs.writePackage(path, documents, prior, final, paths.root, currentHead),
  validateCapsuleChain: async () => (await requireCapsuleChain(4, fs, currentHead, transitionDeps)).chain,
  stage4CandidateCommit: async () => (await requireCapsuleChain(4, fs, currentHead, transitionDeps)).candidateCommit,
});
const selectedDocs = async (fs, root, directory, names) => Object.fromEntries(await Promise.all(
  names.map(async (name) => [
    name.replace(".json", ""), JSON.parse(await fs.readBound(root, `${directory}/${name}`)),
  ]),
));
const capsuleContext = (fs, head, context) => ({
  ...fs,
  writePackage: (path, documents, prior = [], final = false) =>
    fs.writePackage(path, documents, prior, final, context.paths.root, head),
  safeRoot: context.paths.root,
  currentHead: head,
  approvedStage1SourceRecordSha256: context.approvedStage1E1.acceptanceSourceRecordSha256, approvedStage1E1: context.approvedStage1E1,
  verifyRealAuthority: context.verifyRealAuthority,
  loadAmendmentAuthority: context.loadAmendmentAuthority,
  loadRateAuthority: context.loadRateAuthority,
  verifyJenkinsAuthority: context.verifyJenkinsAuthority,
  verifyBrowserAuthority: context.verifyBrowserAuthority,
});
const capsuleNext = (contract) => (contract.nextStage === null ? null : stageContract(contract.nextStage));
const capsuleDirectory = (stage, context) => context.paths.capsule(stage);
const stageEntry = (stage, fs, head, context) =>
  stage < 5
    ? null
    : requireStage5Entry(
        {
          "--predecessor-file": context.paths.stage5Predecessor,
          "--entry-seal-dir": context.paths.stage5SealDirectory,
        },
        context.stage5Fs,
        head,
        context.entryContext,
      );
const transitionDocs = (fs, context) => selectedDocs(fs, context.paths.root, context.paths.transition, ["predecessor.json", "seal.json"]);
const amendmentTransition = (head, context) => validateExistingAmendment({ fs: context.fs, paths: context.paths, transitionDeps: context.transitionDeps, currentHead: head,
  validateOldTransition: (commit) => validateSuccessorTransition({ stage: 2, directory: context.paths.transition, currentHead: commit }, historicalTransitionDeps(context.transitionDeps)) });
const stageTransition = (stage, predecessor, head, context) => stage === 2
  ? () => amendmentTransition(head, context)
  : () => predecessor;
const stage2Capsule = async (capsule, fs, context) => {
  const transition = await selectedDocs(fs, context.paths.root, context.paths.transition, ["predecessor.json", "seal.json"]);
  const seal = await fs.readDocument(context.paths.transition, "seal.json");
  const validPredecessor = capsule.verification.predecessorSealSha256
    === transition.predecessor.promotionSealSha256;
  const validSuccessor = capsule.verification.successorSealSha256 === fs.hashText(seal.text);
  const amendment = await amendmentTransition(capsule.verification.candidateCommit, context);
  const authority = await context.loadAmendmentAuthority(capsule.verification.candidateCommit);
  if (!validPredecessor || !validSuccessor || !amendment || !authority?.authority
    || capsule.verification.amendmentSealSha256 !== authority.authority.amendment.seal.sha256) throw new Error("GATE_SEAL_MISMATCH");
};
export const requireCapsuleChain = async (stage, fs, head, context) => {
  if (!Number.isInteger(stage) || stage < 2 || stage > 7) throw new Error("UNSUPPORTED_STAGE_TRUST_PROFILE");
  const predecessor = stage === 2 ? null : await requireCapsuleChain(stage - 1, fs, head, context);
  const contract = stageContract(stage);
  if (!contract) throw new Error("UNSUPPORTED_STAGE_TRUST_PROFILE");
  if (stage === 2) await amendmentTransition(head, context);
  const directory = capsuleDirectory(stage, context);
  await fs.assertSafePath(context.paths.root, directory);
  const capsule = await readLockedDocs(fs, context.paths.root, directory, CAPSULE_FILES, true);
  if (predecessor && text(predecessor.nextContract) !== text(contract)) throw new Error("INVALID_STAGE_CONTRACT");
  const predecessorSealSha256 = predecessor?.sealSha256 ?? null;
  const validated = await validateGateCapsule(capsule, capsuleContext(fs, head, context), contract, capsuleNext(contract), predecessorSealSha256);
  if ((await fs.commitTree(capsule.verification.candidateCommit)) !== capsule.verification.candidateTree) throw new Error("GATE_CANDIDATE_TREE_MISMATCH");
  if (stage === 2) await stage2Capsule(capsule, fs, context);
  const chain = Object.freeze({ ...(predecessor?.chain ?? {}), [stage]: fs.hashText(text(capsule.seal)) });
  return Object.freeze({ ...validated, chain, sealSha256: fs.hashText(text(capsule.seal)) }); };
export const writeStageGate = async (values, fs, head, context) => {
  const stage = Number(values["--stage"]);
  if (!Number.isInteger(stage) || stage < 2 || stage > 7) throw new Error("GATE_WRITE_INVALID");
  await stageEntry(stage, fs, head, context);
  const predecessor = stage === 2 ? null : await requireCapsuleChain(stage - 1, fs, head, context);
  const contract = stageContract(stage);
  const validDirectory = fs.canonicalDirectory(
    capsuleDirectory(stage, context), context.paths.capsule(stage),
  );
  if (!contract || contract.stage !== stage || !validDirectory) throw new Error("GATE_WRITE_INVALID");
  if (predecessor && text(predecessor.nextContract) !== text(contract)) throw new Error("INVALID_STAGE_CONTRACT");
  if (stage === 2 && !fs.canonicalDirectory(values["--transition-seal"], `${context.paths.transition}/seal.json`)) throw new Error("GATE_SEAL_MISMATCH");
  const transition = await transitionDocs(fs, context);
  const authority = stage === 2 ? await context.loadAmendmentAuthority(head) : null;
  const input = {
    stage,
    contract,
    nextContract: capsuleNext(contract),
    approvedBy: values["--approved-by"],
    candidateCommit: head,
    candidateTree: await fs.commitTree(head),
    realEvidence: values["--real-evidence"],
    realApproval: values["--real-approval"],
    transitionSeal: values["--transition-seal"],
    predecessorSealSha256: transition.predecessor.promotionSealSha256,
    successorSealSha256: fs.hashText(await fs.readBound(context.paths.root, `${context.paths.transition}/seal.json`)),
    ...(stage === 2 ? { amendmentSealSha256: authority?.authority?.amendment?.seal?.sha256 } : {}),
    predecessorCapsuleSealSha256: predecessor?.sealSha256 ?? null,
    evidence: await contractEvidence(stage, values, fs, context.paths.root),
    directory: capsuleDirectory(stage, context),
  };
  const deps = { ...capsuleContext(fs, head, context), validateTransition: stageTransition(stage, predecessor, head, context) };
  return writeGate(input, deps);
}; export const requireStageGate = async (values, fs, head, context) => {
  const stage = Number(values["--stage"]);
  if (!Number.isInteger(stage) || stage < 2 || stage > 7) throw new Error("UNSUPPORTED_STAGE_TRUST_PROFILE");
  await stageEntry(stage, fs, head, context);
  return requireCapsuleChain(stage, fs, head, context);
};
