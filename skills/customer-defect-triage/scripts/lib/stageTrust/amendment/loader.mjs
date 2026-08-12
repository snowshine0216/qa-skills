import { sha256 } from "../../sha256.mjs";
import { loadStage2AmendmentAuthority } from "./authority.mjs";
import { readLockedSuccessorPackage, validateSuccessorRepositoryAuthority } from "./successor.mjs";

const successorDeps = (fs) => ({
  commitTree: fs.commitTree,
  isFirstParentAncestor: fs.isFirstParentAncestor,
  changedPathsRange: fs.changedPathsRange,
  entryAtCommit: fs.entryAtCommit,
  verifyRepositoryFiles: fs.verifyRepositoryFiles,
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

export const loadStage2V2Authority = async ({ fs, paths, currentHead, transitionDeps }) => {
  const priorSeal = await fs.readBound(paths.root, `${paths.amendment}/seal.json`);
  const files = await readLockedSuccessorPackage({ fs, root: paths.root, directory: paths.amendmentV2 });
  const prior = await loadStage2AmendmentAuthority({ fs, paths, currentHead, transitionDeps });
  return enrichStage2V2Authority({ prior, files, priorSealSha256: sha256(priorSeal), currentHead }, successorDeps(fs));
};
