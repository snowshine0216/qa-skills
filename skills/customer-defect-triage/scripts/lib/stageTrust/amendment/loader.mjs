import { sha256 } from "../../sha256.mjs";
import { loadStage2AmendmentAuthority } from "./authority.mjs";
import { readLockedSuccessorPackage, validateSuccessorRepositoryAuthority } from "./successor.mjs";

const successorDeps = (fs) => ({
  commitTree: fs.commitTree,
  isFirstParentAncestor: fs.isFirstParentAncestor,
  changedPathsRange: fs.changedPathsRange,
  entryAtCommit: fs.entryAtCommit,
  verifyRepositoryMap: fs.verifyRepositoryMap,
});

export const enrichStage2V2Authority = async ({ prior, files, priorSealSha256, currentHead }, deps) => {
  const successor = await validateSuccessorRepositoryAuthority({ files, priorSealSha256, currentHead }, deps);
  return Object.freeze({ ...prior, authority: { ...prior.authority, amendment: { ...prior.authority.amendment,
    version: "stage-2-trust-amendment/v2",
    seal: { path: "gates/stage-2/trust-amendments/v2/seal.json", sha256: sha256(files["seal.json"]) },
    successorCommit: successor.successor.commit,
    successorTree: successor.successor.tree,
  } } });
};

const v1AuthorityHead = async (fs, paths) => {
  const raw = await fs.readDocument(paths.amendment, "successor.json");
  const commit = raw?.value?.commit;
  if (!/^[a-f0-9]{40}$/.test(commit ?? "")) throw new Error("REAL_E2_AMENDMENT_AUTHORITY_REQUIRED");
  return commit;
};

export const loadStage2V2Authority = async ({ fs, paths, currentHead, transitionDeps }, overrides = {}) => {
  const priorSeal = await fs.readBound(paths.root, `${paths.amendment}/seal.json`);
  const files = await readLockedSuccessorPackage({ fs, root: paths.root, directory: paths.amendmentV2 });
  const authorityHead = await v1AuthorityHead(fs, paths);
  const loadPrior = overrides.loadPrior ?? loadStage2AmendmentAuthority;
  const prior = await loadPrior({ fs, paths, currentHead, authorityHead, transitionDeps });
  if (prior?.authority?.amendment?.successorCommit !== authorityHead)
    throw new Error("REAL_E2_AMENDMENT_AUTHORITY_REQUIRED");
  return enrichStage2V2Authority({ prior, files, priorSealSha256: sha256(priorSeal), currentHead }, successorDeps(fs));
};
