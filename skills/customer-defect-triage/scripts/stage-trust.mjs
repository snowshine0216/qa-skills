import { dirname, join } from "node:path";
import { sha256 } from "./lib/sha256.mjs";
import { parseStageTrustArgs, routeStageTrustVerb, requireStageGate, stageTrustPaths, writeStageGate, validateStage7Options } from "./lib/stageTrust/core.mjs";
import { CAPSULE_FILES, STAGE_2_CONTRACT, STAGE_2_CONTRACT_V2, STAGE_2_CONTRACT_V3, STAGE_2_CONTRACT_V4, TRANSITION_FILES, stage2ContractVariant } from "./lib/stageTrust/contract.mjs";
import { createStageTrustFs } from "./lib/stageTrust/fs.mjs";
import { requireStage5Entry, recordPredecessor, sealEntry } from "./lib/stageTrust/entry.mjs";
import { REAL_ARTIFACT_NAMES, fail } from "./lib/stageTrust/registry.mjs";
import { captureSuccessor, reviewSuccessor, validateSuccessorTransition, verifySuccessor } from "./lib/stageTrust/transition.mjs";
import { historicalTransitionDeps, runAmendmentCommand, validateExistingAmendment } from "./lib/stageTrust/amendment/integration.mjs";
import { captureSuccessorAmendment, reviewSuccessorAmendment, verifySuccessorAmendment } from "./lib/stageTrust/amendment/successor.mjs";
import { completeSealedProtectedPaths, STAGE2_ACTIVE_RUNTIME_ROOTS } from "./lib/stageTrust/amendment/protectedSurface.mjs";
import { loadStage2V5Authority } from "./lib/stageTrust/amendment/loader.mjs";
import { createStageTrustContexts } from "./lib/stageTrust/commands/context.mjs";
import { validateStage2RelocatedStorage } from "./lib/realEvidence/adapters/governedStorage.mjs";
import { CANONICAL_REPOSITORY_ROOT } from "./lib/runtime/canonicalRoot.mjs"; export { CANONICAL_REPOSITORY_ROOT };
const APPROVED_PREDECESSOR = "a6bd5b384612764636a973c64f3ed6ed453068e3";
const LEGACY_STAGE1_ROOT = "/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-1";
export const STAGE2_POST_MIGRATION_FILES = Object.freeze([
  "gate-result.json", ...TRANSITION_FILES.map((name) => `trust-transition/${name}`), ...["baseline.json", "successor.json", "contract.json", "verification.json", "approval.json", "seal.json"].map((name) => `trust-amendment/${name}`), ...CAPSULE_FILES.map((name) => `gate-capsule/${name}`),
  ...["baseline.json", "successor.json", "contract.json", "verification.json", "approval.json", "seal.json"].map((name) => `trust-amendments/v2/${name}`),
  ...["baseline.json", "successor.json", "contract.json", "verification.json", "approval.json", "seal.json"].map((name) => `trust-amendments/v3/${name}`),
  ...["baseline.json", "successor.json", "contract.json", "verification.json", "approval.json", "seal.json"].map((name) => `trust-amendments/v4/${name}`),
  ...["baseline.json", "successor.json", "contract.json", "verification.json", "approval.json", "seal.json"].map((name) => `trust-amendments/v5/${name}`),
  ...Object.entries(STAGE_2_CONTRACT.evidence).filter(([id]) => id !== "E2")
    .flatMap(([, { paths }]) => paths.filter((path) => !path.startsWith("@repository/"))),
  ...Object.values(STAGE_2_CONTRACT_V2.evidence).flatMap(({ paths }) => paths.filter((path) => !path.startsWith("@repository/"))),
  ...Object.values(STAGE_2_CONTRACT_V3.evidence).flatMap(({ paths }) => paths.filter((path) => !path.startsWith("@repository/"))),
  ...Object.values(STAGE_2_CONTRACT_V4.evidence).flatMap(({ paths }) => paths.filter((path) => !path.startsWith("@repository/"))),
  ...REAL_ARTIFACT_NAMES.map((name) => `real/E2/${name}`),
  ...REAL_ARTIFACT_NAMES.map((name) => `attempts/v3/real/E2/${name}`),
  ...REAL_ARTIFACT_NAMES.map((name) => `attempts/v4/real/E2/${name}`),
  ...REAL_ARTIFACT_NAMES.map((name) => `attempts/v5/real/E2/${name}`),
  ...["trace.json", "cost.json", "journal.json"].map((name) => `real/durable-records/attempt-126541196ef1e4f9/${name}`),
  ...["automated/A1/vitest.json", "automated/A2/vitest.json", "automated/A2/comment-author-facts.json", "automated/A2/full-comment-inventory.json", "automated/A2/sanitized-observation-evidence.json", "automated/A3/vitest.json", "automated/A4/evaluation.json", "automated/A5/result.json", "eyeball/E1/chronological-evidence.md", "eyeball/E1/comment-author-provenance.md"],
].map((path) => `gates/stage-2/${path}`));
const MIGRATION = Object.freeze({ manifestSha256: "fc1789f767023f54027cca1e56f54bf8aea46009fafba076d38b125bd74c8c4e", count: 140,
  closureSha256: "c789aa53f72e1983a2493c4de4ec5f4ce6846a996e4afe4ee9d5b0f05a60eb84",
  sealSha256: "8e76f4cde18ed8d7a41fa83d23182c2e4e113d9f5b98498722b2849bc6da0f9a" });
const APPROVED_STAGE1_E1 = Object.freeze({ acceptanceSourceRecordSha256: "49768d58dd926f9f2dfa3115c0c13a05db6c8817ce29402128a8549c21dc2283",
  reconciliationSha256: "86bc7c5b561f85a8eeb2f42bfadbfd04c8af55c6d54643d313c91397adb7534d",
  sourceSetSha256: "40345dbc06ad5f84c3949d9a3ecbf91ba960b346ae2be9d0065cbb89d1d3cf6c", sourceCount: 33,
  cutoff: "2026-08-10T01:33:05.412Z" });
export const stageTrustRoot = () => CANONICAL_REPOSITORY_ROOT; export const runtimeFs = () => createStageTrustFs(process.cwd()); export { validateStage7Options };
const entriesMatch = async (commit, records, fs) => Promise.all(Object.entries(records).map(async ([path, expected]) => {
  const actual = await fs.entryAtCommit(commit, path);
  return actual?.oid === expected.oid && actual.mode === expected.mode && actual.type === "blob";
}));
export const historicalChain = async (closure, fs) => {
  const records = closure.closeoutChain;
  if (!Array.isArray(records) || records.length !== 2) return false;
  return (await Promise.all(records.map(async (record, index) => {
    const previous = index ? records[index - 1].commit : closure.squashCommit;
    return record.parent === previous && (await fs.commitParent(record.commit)) === previous
      && JSON.stringify((await fs.changedPaths(record.commit)).sort()) === JSON.stringify([...record.changedPaths].sort())
      && (await entriesMatch(record.commit, record.blobs, fs)).every(Boolean);
  }))).every(Boolean);
};
const promotionDocuments = async (directory, fs, root) => Promise.all(["closure.json", "verification.json", "approval.json", "seal.json"]
  .map((name) => fs.readStage1Source(root, join(directory, name))));
export const productionPromotion = async ({ predecessorSeal, commit }, paths, fs) => {
  const directory = dirname(paths.stage1PromotionSeal);
  const wrongSeal = predecessorSeal && !fs.canonicalDirectory(predecessorSeal, paths.stage1PromotionSeal);
  if (commit !== APPROVED_PREDECESSOR || wrongSeal) fail("PREDECESSOR_PROMOTION_MISMATCH");
  await validateStage2RelocatedStorage(join(paths.root, "output/customer-defect-triage"), paths.root, fs, MIGRATION, STAGE2_POST_MIGRATION_FILES);
  const [closureText, verificationText, approvalText, sealText] = await promotionDocuments(directory, fs, paths.root);
  const [closure, verification, approval, seal] = [closureText, verificationText, approvalText, sealText].map(JSON.parse);
  const closureSha256 = sha256(closureText), verificationSha256 = sha256(verificationText), approvalSha256 = sha256(approvalText);
  const joined = closureSha256 === MIGRATION.closureSha256 && sha256(sealText) === MIGRATION.sealSha256
    && closure.gateRoot === LEGACY_STAGE1_ROOT && seal.closureSha256 === closureSha256 && seal.verificationSha256 === verificationSha256
    && seal.approvalSha256 === approvalSha256 && approval.closureSha256 === closureSha256 && approval.verificationSha256 === verificationSha256
    && verification.closureSha256 === closureSha256 && verification.status === "green" && seal.approvedBy === approval.approvedBy;
  if (!joined || !await historicalChain(closure, fs) || (await fs.commitTree(closure.gateCommit)) !== closure.gateTree
    || (await fs.commitTree(closure.squashCommit)) !== closure.squashTree || closure.gateTree !== closure.squashTree
    || (await fs.commitTree(closure.bootstrapCommit)) !== closure.bootstrapTree || !(await fs.isFirstParentAncestor(closure.bootstrapCommit, commit))
    || !(await entriesMatch(commit, closure.boundRepositoryBlobs, fs)).every(Boolean)) fail("PREDECESSOR_PROMOTION_MISMATCH");
  return { closure, closureSha256, sealSha256: sha256(sealText) };
};
const validateTransitionDirectory = async (directory, fs, paths) => {
  if (!fs.canonicalDirectory(directory, paths.transition)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  await fs.assertSafePath(paths.root, directory);
}; const runCapture = ({ values, fs, paths, transitionDeps }) => {
  if (!fs.canonicalDirectory(values["--output-dir"], paths.transition)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  if (!fs.canonicalDirectory(values["--predecessor-seal"], paths.stage1PromotionSeal)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  return captureSuccessor(
    {
      stage: Number(values["--stage"]),
      predecessorSeal: values["--predecessor-seal"],
      predecessorCommit: values["--predecessor-head"],
      successorCommit: values["--successor-commit"],
      outputDir: values["--output-dir"],
    },
    transitionDeps,
  );
}; const runTransition = async ({ verb, values, fs, currentHead, directory, paths, transitionDeps }) => {
  if (verb === "capture-successor") return runCapture({ values, fs, paths, transitionDeps });
  if (verb === "require-entry") {
    const amendment = await validateExistingAmendment({ fs, paths, transitionDeps, currentHead,
      validateOldTransition: (head) => validateSuccessorTransition({ stage: 2, directory: paths.transition, currentHead: head }, historicalTransitionDeps(transitionDeps)) });
    if (amendment) return amendment;
  }
  await validateTransitionDirectory(directory, fs, paths);
  if (verb === "verify-successor")
    return verifySuccessor(
      {
        stage: Number(values["--stage"]),
        directory,
        currentHead: values["--current-head"] ?? currentHead,
      },
      transitionDeps,
    );
  if (verb === "review-successor")
    return reviewSuccessor(
      {
        stage: Number(values["--stage"]),
        directory,
        currentHead,
        approvedBy: values["--approved-by"],
      },
      transitionDeps,
    );
  return validateSuccessorTransition({ stage: 2, directory, currentHead }, transitionDeps);
}; const runAmendment = async ({ verb, values, fs, currentHead, paths, transitionDeps }) => {
  const validateOldTransition = (head) => validateSuccessorTransition({ stage: 2, directory: paths.transition, currentHead: head }, historicalTransitionDeps(transitionDeps));
  return runAmendmentCommand({ verb, values, fs, currentHead, paths, transitionDeps, validateOldTransition, fail });
}; const runVersionedAmendment = async ({ verb, values, fs, currentHead, paths, version }) => {
  const directoryPath = paths[`amendmentV${version.slice(-1)}`];
  const priorPath = version === "v5" ? paths.amendmentV4 : version === "v4" ? paths.amendmentV3 : version === "v3" ? paths.amendmentV2 : paths.amendment;
  const directory = values["--amendment-dir"] ?? values["--output-dir"];
  if (!fs.canonicalDirectory(directory, directoryPath)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  const priorSealSha256 = sha256(await fs.readBound(paths.root, `${priorPath}/seal.json`));
  const protectedPaths = version === "v5" ? async (changedPaths) => {
    const priorContracts = [paths.amendment, paths.amendmentV2, paths.amendmentV3, paths.amendmentV4];
    const readContract = async (path) => {
      try { return JSON.parse(await fs.readBound(paths.root, `${path}/contract.json`)); } catch { fail("AMENDMENT_V5_INVALID"); }
    };
    return completeSealedProtectedPaths({ changedPaths, priorContracts, readContract, roots: STAGE2_ACTIVE_RUNTIME_ROOTS,
      readModule: (path) => fs.textAtCommit(currentHead, path) });
  } : undefined;
  const deps = { changedPathsRange: fs.changedPathsRange, commitTree: fs.commitTree, isFirstParentAncestor: fs.isFirstParentAncestor,
    entryAtCommit: fs.entryAtCommit, verifyRepositoryMap: fs.verifyRepositoryMap, stage2Contract: stage2ContractVariant(version), protectedPaths,
    readFiles: async (names) => Object.fromEntries(await Promise.all(names.map(async (name) => [name, await fs.readBound(paths.root, `${directoryPath}/${name}`)]))),
    writePackage: (documents, prior = [], final = false) => fs.writePackage(directoryPath, documents, prior, final, paths.root, currentHead) };
  if (verb === `capture-amendment-${version}`) return captureSuccessorAmendment({ baselineCommit: values["--baseline-commit"], successorCommit: values["--successor-commit"], priorSealSha256, version }, deps);
  if (verb === `verify-amendment-${version}`) return verifySuccessorAmendment({ priorSealSha256, currentHead, version }, deps);
  return reviewSuccessorAmendment({ priorSealSha256, currentHead, approvedBy: values["--approved-by"], version }, deps);
}; const requireEntryPath = async (values, fs, paths) => {
  if (!fs.canonicalDirectory(values["--predecessor-file"], paths.stage5Predecessor)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  if (!fs.canonicalDirectory(values["--entry-seal-dir"], paths.stage5SealDirectory)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  await fs.assertSafePath(paths.root, values["--predecessor-file"]);
  await fs.assertSafePath(paths.root, values["--entry-seal-dir"]);
}; const runEntry = async ({ verb, values, fs, currentHead, paths, stage5Fs, entryContext }) => {
  if (verb === "record-predecessor") {
    if (!fs.canonicalDirectory(values["--output"], paths.stage5Predecessor)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
    return recordPredecessor(values, stage5Fs, currentHead, entryContext);
  }
  if (verb === "seal-entry") {
    if (!fs.canonicalDirectory(values["--predecessor-file"], paths.stage5Predecessor)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
    if (!fs.canonicalDirectory(values["--seal-dir"], paths.stage5SealDirectory)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
    await fs.assertSafePath(paths.root, values["--predecessor-file"]);
    return sealEntry(values, stage5Fs, currentHead, entryContext);
  }
  if (Number(values["--stage"]) !== 5) fail("UNSUPPORTED_STAGE_TRUST_PROFILE");
  await requireEntryPath(values, fs, paths);
  return requireStage5Entry(values, stage5Fs, currentHead, entryContext);
};
const runGate = async ({ verb, values, fs, currentHead, gateContext }) => {
  const stage = Number(values["--stage"]);
  if (verb === "write-gate") {
    validateStage7Options(stage, values, gateContext.paths.root);
    return writeStageGate(values, fs, currentHead, gateContext);
  }
  return requireStageGate(values, fs, currentHead, gateContext);
};
export const stage2AmendmentAuthority = async () => {
  const fs = runtimeFs(), currentHead = await fs.currentHead(), paths = stageTrustPaths(stageTrustRoot());
  const { transitionDeps } = createStageTrustContexts({ fs, currentHead, directory: paths.transition, paths,
    approvedPredecessor: APPROVED_PREDECESSOR, approvedStage1E1: APPROVED_STAGE1_E1, productionPromotion });
  return loadStage2V5Authority({ fs, paths, currentHead, transitionDeps });
};
export async function runStageTrust(args) {
  const { verb, values } = parseStageTrustArgs(args);
  const fs = runtimeFs(), currentHead = await fs.currentHead(), paths = stageTrustPaths(stageTrustRoot());
  const directory = values["--transition-dir"] ?? paths.transition;
  const context = createStageTrustContexts({ fs, currentHead, directory, paths,
    approvedPredecessor: APPROVED_PREDECESSOR, approvedStage1E1: APPROVED_STAGE1_E1, productionPromotion });
  const route = routeStageTrustVerb(verb, Number(values["--stage"]));
  const input = { verb, values, fs, currentHead, directory, paths, ...context };
  if (route === "transition" || route === "transition-entry") return runTransition(input);
  if (route === "amendment") return runAmendment(input);
  if (route === "amendment-v2") return runVersionedAmendment({ ...input, version: "v2" });
  if (route === "amendment-v3") return runVersionedAmendment({ ...input, version: "v3" });
  if (route === "amendment-v4") return runVersionedAmendment({ ...input, version: "v4" });
  if (route === "amendment-v5") return runVersionedAmendment({ ...input, version: "v5" });
  if (route === "entry") return runEntry(input);
  return runGate(input);
}
if (process.argv[1] && process.argv[1].endsWith("/stage-trust.mjs"))
  runStageTrust(process.argv.slice(2))
    .then((value) => process.stdout.write(`${JSON.stringify(value)}\n`))
    .catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 3; });
