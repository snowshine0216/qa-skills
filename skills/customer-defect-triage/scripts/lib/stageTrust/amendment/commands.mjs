import { sha256 } from "../../sha256.mjs";
import { stage2ContractVariant } from "../contract.mjs";
import { captureSuccessorAmendment, reviewSuccessorAmendment, verifySuccessorAmendment } from "./successor.mjs";
import { completeProtectedPaths, STAGE2_ACTIVE_RUNTIME_ROOTS } from "./protectedSurface.mjs";
import { loadStage2V4Authority, loadStage2V5Authority, loadStage2V6Authority, loadStage2V7Authority } from "./loader.mjs";
import { AMENDMENT_SURFACE_VERSIONS } from "./variant.mjs";

const predecessorPath = (paths, version) => ({ v3: paths.amendmentV2, v4: paths.amendmentV3, v5: paths.amendmentV4, v6: paths.amendmentV5, v7: paths.amendmentV6, v8: paths.amendmentV7 })[version] ?? paths.amendment;
const priorLoader = { v5: loadStage2V4Authority, v6: loadStage2V5Authority, v7: loadStage2V6Authority, v8: loadStage2V7Authority };
const protectedPaths = async (version, fs, paths, currentHead, transitionDeps, changedPaths) => {
  if (!AMENDMENT_SURFACE_VERSIONS.includes(version)) return undefined;
  const prior = await priorLoader[version]({ fs, paths, currentHead, transitionDeps }, { active: false });
  return completeProtectedPaths({ changedPaths, priorProtectedPaths: prior.protectedPaths, roots: STAGE2_ACTIVE_RUNTIME_ROOTS,
    readModule: (path) => fs.textAtCommit(currentHead, path) });
};
const commandDeps = (fs, paths, currentHead, directoryPath, version, transitionDeps) => ({
  changedPathsRange: fs.changedPathsRange, commitTree: fs.commitTree, isFirstParentAncestor: fs.isFirstParentAncestor,
  entryAtCommit: fs.entryAtCommit, verifyRepositoryMap: fs.verifyRepositoryMap, stage2Contract: stage2ContractVariant(version),
  ...(AMENDMENT_SURFACE_VERSIONS.includes(version) ? { protectedPaths: (changedPaths) => protectedPaths(version, fs, paths, currentHead, transitionDeps, changedPaths) } : {}),
  readFiles: async (names) => Object.fromEntries(await Promise.all(names.map(async (name) => [name, await fs.readBound(paths.root, `${directoryPath}/${name}`)]))),
  writePackage: (documents, prior = [], final = false) => fs.writePackage(directoryPath, documents, prior, final, paths.root, currentHead),
});

export const runVersionedAmendment = async ({ verb, values, fs, currentHead, paths, transitionDeps, version }) => {
  const directoryPath = paths[`amendmentV${version.slice(-1)}`];
  const directory = values["--amendment-dir"] ?? values["--output-dir"];
  if (!fs.canonicalDirectory(directory, directoryPath)) throw new Error("PATH_OUTSIDE_ALLOWED_ROOT");
  const priorSealSha256 = sha256(await fs.readBound(paths.root, `${predecessorPath(paths, version)}/seal.json`));
  const deps = commandDeps(fs, paths, currentHead, directoryPath, version, transitionDeps);
  if (verb === `capture-amendment-${version}`) return captureSuccessorAmendment({ baselineCommit: values["--baseline-commit"], successorCommit: values["--successor-commit"], priorSealSha256, version }, deps);
  if (verb === `verify-amendment-${version}`) return verifySuccessorAmendment({ priorSealSha256, currentHead, version }, deps);
  return reviewSuccessorAmendment({ priorSealSha256, currentHead, approvedBy: values["--approved-by"], version }, deps);
};
