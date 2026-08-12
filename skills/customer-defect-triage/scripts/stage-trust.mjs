import { dirname, join } from "node:path";
import { STAGE1_PROMOTION, validateStage1Promotion } from "./lib/stage-promotion.mjs";
import { validateStage1Evidence } from "./lib/stage1-evidence.mjs";
import { sha256 } from "./lib/sha256.mjs";
import {
  createStage5Deps, createTransitionDeps, parseStageTrustArgs, routeStageTrustVerb,
  requireCapsuleChain, requireStageGate, stageTrustPaths, writeStageGate, validateStage7Options,
} from "./lib/stageTrust/core.mjs";
import { externalAuthority } from "./lib/stageTrust/authority.mjs";
import { createStageTrustFs, runTrustedGit } from "./lib/stageTrust/fs.mjs";
import { requireStage5Entry, recordPredecessor, sealEntry } from "./lib/stageTrust/entry.mjs";
import { fail } from "./lib/stageTrust/registry.mjs";
import { captureSuccessor, reviewSuccessor, validateSuccessorTransition, verifySuccessor } from "./lib/stageTrust/transition.mjs";

const APPROVED_PREDECESSOR = "e37e62f3bbe4528a1c49a541ded1baef38929e81";
const APPROVED_STAGE1_E1 = Object.freeze({ acceptanceSourceRecordSha256: "49768d58dd926f9f2dfa3115c0c13a05db6c8817ce29402128a8549c21dc2283",
  reconciliationSha256: "86bc7c5b561f85a8eeb2f42bfadbfd04c8af55c6d54643d313c91397adb7534d",
  sourceSetSha256: "40345dbc06ad5f84c3949d9a3ecbf91ba960b346ae2be9d0065cbb89d1d3cf6c", sourceCount: 33,
  cutoff: "2026-08-10T01:33:05.412Z" });
const root = () => process.env.QA_SKILLS_HOME || `${process.env.HOME}/.qa-skills`;
const legacyPromotionDeps = (repository) => {
  const run = (args) => runTrustedGit(repository, args);
  const lines = (value) => value ? value.split("\n").filter(Boolean) : [];
  const parent = async (commit) => run(["rev-parse", `${commit}^`]);
  const candidateCommitAuthoredAt = async (commit) => run(["show", "-s", "--format=%aI", commit]);
  return { commitTree: async (commit) => run(["rev-parse", `${commit}^{tree}`]), commitParent: parent,
    changedPaths: async (commit) => lines(run(["diff-tree", "--no-commit-id", "--name-only", "-r", `${commit}^`, commit])),
    entryAtCommit: async (commit, path) => {
      const output = run(["ls-tree", commit, "--", path]);
      const match = /^(\d+) (\w+) ([a-f0-9]{40})\t/.exec(output);
      return match ? { mode: match[1], type: match[2], oid: match[3] } : null;
    },
    isFirstParentAncestor: async (ancestor, head) => lines(run(["rev-list", "--first-parent", head])).includes(ancestor),
    closeoutCommits: async (squash, head) => lines(run(["rev-list", "--reverse", "--first-parent", `${squash}..${head}`])),
    currentHead: async () => run(["rev-parse", "HEAD"]), worktreeStatus: async () => run(["status", "--porcelain"]),
    validateEvidence: (gateRoot, commit) => validateStage1Evidence(gateRoot, commit, { candidateCommitAuthoredAt }), };
};
export { validateStage7Options };

const productionPromotion = async ({ predecessorSeal, commit }, paths) => {
  const seal = predecessorSeal ?? paths.stage1PromotionSeal;
  const directory = dirname(seal);
  const result = await validateStage1Promotion(
    {
      closureFile: join(directory, "closure.json"), verificationFile: join(directory, "verification.json"),
      approvalFile: join(directory, "approval.json"), sealFile: seal, sealDir: directory, currentHead: commit,
    },
    {
      testStage1Contract: { ...STAGE1_PROMOTION, gateRoot: join(paths.root, "output/customer-defect-triage/gates/stage-1") },
      testPromotionContract: { root: paths.root, directory },
      ...legacyPromotionDeps(process.cwd()),
    },
  );
  const fs = createStageTrustFs();
  const closureText = await fs.readBound(paths.root, join(directory, "closure.json"));
  const sealText = await fs.readBound(paths.root, seal);
  return {
    ...result,
    closure: JSON.parse(closureText),
    closureSha256: result.closureSha256,
    sealSha256: sha256(sealText),
  };
};

const validateTransitionDirectory = async (directory, fs, paths) => {
  if (!fs.canonicalDirectory(directory, paths.transition)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  await fs.assertSafePath(paths.root, directory);
};
const runCapture = ({ values, fs, paths, transitionDeps }) => {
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
};
const runTransition = async ({ verb, values, fs, currentHead, directory, paths, transitionDeps }) => {
  if (verb === "capture-successor") return runCapture({ values, fs, paths, transitionDeps });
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
};

const requireEntryPath = async (values, fs, paths) => {
  if (!fs.canonicalDirectory(values["--predecessor-file"], paths.stage5Predecessor)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  if (!fs.canonicalDirectory(values["--entry-seal-dir"], paths.stage5SealDirectory)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  await fs.assertSafePath(paths.root, values["--predecessor-file"]);
  await fs.assertSafePath(paths.root, values["--entry-seal-dir"]);
};
const runEntry = async ({ verb, values, fs, currentHead, paths, stage5Fs, entryContext }) => {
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
const stageContexts = ({ fs, currentHead, directory, paths }) => {
  const transitionDeps = createTransitionDeps({
    fs,
    paths,
    directory,
    approvedPredecessor: APPROVED_PREDECESSOR,
    validatePromotion: (input) => productionPromotion(input, paths),
  });
  const entryContext = {
    root: paths.root,
    transitionDirectory: paths.transition,
    capsuleDirectory: paths.capsule,
    predecessorPath: paths.stage5Predecessor,
    productionPromotion: (input) => productionPromotion(input, paths),
  };
  let stage5Fs;
  const gateContext = {
    paths,
    transitionDeps,
    entryContext,
    approvedStage1E1: APPROVED_STAGE1_E1,
    verifyRealAuthority: externalAuthority("real-e2"),
    verifyJenkinsAuthority: externalAuthority("jenkins"),
    verifyBrowserAuthority: externalAuthority("stage6-browser"),
    get stage5Fs() {
      return stage5Fs;
    },
  };
  stage5Fs = createStage5Deps({
    fs,
    paths,
    currentHead,
    transitionDeps,
    requireCapsuleChain: (stage) => requireCapsuleChain(stage, fs, currentHead, gateContext),
  });
  return { transitionDeps, entryContext, gateContext, stage5Fs };
};

export async function runStageTrust(args) {
  const { verb, values } = parseStageTrustArgs(args);
  const fs = createStageTrustFs();
  const currentHead = await fs.currentHead();
  const paths = stageTrustPaths(root());
  const directory = values["--transition-dir"] ?? paths.transition;
  const context = stageContexts({ fs, currentHead, directory, paths });
  const route = routeStageTrustVerb(verb, Number(values["--stage"]));
  const input = { verb, values, fs, currentHead, directory, paths, ...context };
  if (route === "transition" || route === "transition-entry") return runTransition(input);
  if (route === "entry") return runEntry(input);
  return runGate(input);
}

if (process.argv[1] && process.argv[1].endsWith("/stage-trust.mjs"))
  runStageTrust(process.argv.slice(2))
    .then((value) => process.stdout.write(`${JSON.stringify(value)}\n`))
    .catch((error) => {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 3;
    });
