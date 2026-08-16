import { externalAuthority } from "../authority.mjs";
import { createStage5Deps, createTransitionDeps, requireCapsuleChain } from "../core.mjs";
import { loadStage2V8Authority } from "../amendment/loader.mjs";

export const createStageTrustContexts = ({ fs, currentHead, directory, paths, approvedPredecessor, approvedStage1E1, productionPromotion }) => {
  const transitionDeps = createTransitionDeps({ fs, paths, directory, approvedPredecessor,
    validatePromotion: (input) => productionPromotion(input, paths, fs) });
  const entryContext = { root: paths.root, transitionDirectory: paths.transition, capsuleDirectory: paths.capsule,
    predecessorPath: paths.stage5Predecessor, productionPromotion: (input) => productionPromotion({ ...input, commit: approvedPredecessor }, paths, fs) };
  let stage5Fs;
  const loadAmendmentAuthority = (commit) => loadStage2V8Authority({ fs, paths, currentHead: commit, transitionDeps });
  const gateContext = {
    fs,
    paths,
    transitionDeps,
    entryContext,
    approvedStage1E1,
    loadAmendmentAuthority,
    loadRateAuthority: async (commit) => {
      const authority = await loadAmendmentAuthority(commit);
      return { value: authority.rateAuthority, blob: authority.authority.rateAuthority.blob };
    },
    verifyRealAuthority: externalAuthority("real-e2"),
    verifyJenkinsAuthority: externalAuthority("jenkins"),
    verifyBrowserAuthority: externalAuthority("stage6-browser"),
    get stage5Fs() { return stage5Fs; },
  };
  stage5Fs = createStage5Deps({ fs, paths, currentHead, transitionDeps,
    requireCapsuleChain: (stage) => requireCapsuleChain(stage, fs, currentHead, gateContext) });
  return { transitionDeps, entryContext, gateContext, stage5Fs };
};
