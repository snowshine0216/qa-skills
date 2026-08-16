import { sha256 } from "../../sha256.mjs";
import { loadStage2AmendmentAuthority } from "./authority.mjs";
import { readLockedSuccessorPackage, validateSuccessorRepositoryAuthority } from "./successor.mjs";
import { AMENDMENT_SURFACE_VERSIONS, amendmentVariant } from "./variant.mjs";

const historicalSuccessorDeps = (fs) => ({
  commitTree: fs.commitTree,
  isFirstParentAncestor: fs.isFirstParentAncestor,
  changedPathsRange: fs.changedPathsRange,
  entryAtCommit: fs.entryAtCommit,
});

const activeSuccessorDeps = (fs) => ({
  ...historicalSuccessorDeps(fs),
  verifyRepositoryMap: fs.verifyRepositoryMap,
});

export const enrichStage2Authority = async ({ prior, files, priorSealSha256, currentHead, version = "v2" }, deps) => {
  const variant = amendmentVariant(version);
  const successor = await validateSuccessorRepositoryAuthority({ files, priorSealSha256, currentHead, version }, deps);
  return Object.freeze({ ...prior, authority: { ...prior.authority, amendment: { ...prior.authority.amendment,
    version: `stage-2-trust-amendment/${version}`,
    seal: { path: `${variant.directory}/seal.json`, sha256: sha256(files["seal.json"]) },
    successorCommit: successor.successor.commit,
    successorTree: successor.successor.tree,
  } }, protectedPaths: Object.freeze([...new Set([...prior.protectedPaths ?? [], ...successor.contract.protectedPaths])].sort()) });
};
export const enrichStage2V2Authority = (input, deps) => enrichStage2Authority({ ...input, version: "v2" }, deps);

const v1AuthorityHead = async (fs, paths) => {
  const raw = await fs.readDocument(paths.amendment, "successor.json");
  const commit = raw?.value?.commit;
  if (!/^[a-f0-9]{40}$/.test(commit ?? "")) throw new Error("REAL_E2_AMENDMENT_AUTHORITY_REQUIRED");
  return commit;
};

const successorCommit = (files, version) => {
  const commit = JSON.parse(files["successor.json"])?.commit;
  if (!/^[a-f0-9]{40}$/.test(commit ?? "")) throw new Error(amendmentVariant(version).error);
  return commit;
};

const successorEvidenceSource = (evidence, prior) => Object.freeze({ ...evidence, protectedPaths: Object.freeze([...new Set([
  ...evidence.protectedPaths ?? [],
  ...prior.protectedPaths ?? [],
])].sort()), authority: { ...evidence.authority, amendment: prior.authority.amendment } });
const atSuccessorHead = async (currentHead, successor, isFirstParentAncestor) =>
  currentHead === successor || await isFirstParentAncestor(successor, currentHead);

export const loadStage2V2Authority = async ({ fs, paths, currentHead, transitionDeps }, overrides = {}) => {
  const priorSeal = await fs.readBound(paths.root, `${paths.amendment}/seal.json`);
  const files = await readLockedSuccessorPackage({ fs, root: paths.root, directory: paths.amendmentV2, version: "v2" });
  const authorityHead = await v1AuthorityHead(fs, paths);
  const v2Head = successorCommit(files, "v2");
  const loadPrior = overrides.loadPrior ?? loadStage2AmendmentAuthority;
  const prior = await loadPrior({ fs, paths, currentHead: v2Head, authorityHead, transitionDeps, version: "v2" });
  if (prior?.authority?.amendment?.successorCommit !== authorityHead)
    throw new Error("REAL_E2_AMENDMENT_AUTHORITY_REQUIRED");
  return enrichStage2Authority({ prior, files, priorSealSha256: sha256(priorSeal), currentHead: v2Head, version: "v2" }, historicalSuccessorDeps(fs));
};

const loadSuccessorAuthority = async ({ fs, paths, currentHead, transitionDeps, version, predecessor, predecessorLoader }, overrides) => {
  const prior = await (overrides.loadPrior ?? predecessorLoader)({ fs, paths, currentHead, transitionDeps });
  const priorSeal = await fs.readBound(paths.root, `${paths[predecessor]}/seal.json`);
  if (prior?.authority?.amendment?.version !== `stage-2-trust-amendment/${predecessor.slice(-2).toLowerCase()}`) throw new Error("REAL_E2_AMENDMENT_AUTHORITY_REQUIRED");
  const files = await readLockedSuccessorPackage({ fs, root: paths.root, directory: paths[`amendmentV${version.slice(-1)}`], version });
  const baseline = JSON.parse(files["baseline.json"]);
  if (baseline?.commit !== prior.authority.amendment.successorCommit || baseline?.tree !== prior.authority.amendment.successorTree)
    throw new Error("REAL_E2_AMENDMENT_AUTHORITY_REQUIRED");
  if (version === "v8" && !await atSuccessorHead(currentHead, successorCommit(files, version), fs.isFirstParentAncestor)) return prior;
  const evidenceVersion = amendmentVariant(version).evidence.slice("attempts/".length);
  const evidenceHead = version === "v8" ? prior.authority.amendment.successorCommit
    : overrides.active === false ? successorCommit(files, version) : currentHead;
  const repositoryHead = version === "v8" ? currentHead : evidenceHead;
  const authorityHead = await v1AuthorityHead(fs, paths);
  const evidence = await (overrides.loadEvidence ?? loadStage2AmendmentAuthority)({ fs, paths, currentHead: evidenceHead, authorityHead, transitionDeps, version: evidenceVersion });
  const deps = overrides.active === false ? historicalSuccessorDeps(fs) : activeSuccessorDeps(fs);
  return enrichStage2Authority({ prior: successorEvidenceSource(evidence, prior), files, priorSealSha256: sha256(priorSeal), currentHead: repositoryHead, version }, {
    ...deps, ...(AMENDMENT_SURFACE_VERSIONS.includes(version) ? { requiredProtectedPaths: prior.protectedPaths } : {}),
  });
};

export const loadStage2V3Authority = (input, overrides = {}) => loadSuccessorAuthority({ ...input, version: "v3", predecessor: "amendmentV2", predecessorLoader: loadStage2V2Authority }, overrides);
export const loadStage2V4Authority = (input, overrides = {}) => loadSuccessorAuthority({ ...input, version: "v4", predecessor: "amendmentV3", predecessorLoader: (value) => loadStage2V3Authority(value, { active: false }) }, overrides);
export const loadStage2V5Authority = (input, overrides = {}) => loadSuccessorAuthority({ ...input, version: "v5", predecessor: "amendmentV4", predecessorLoader: (value) => loadStage2V4Authority(value, { active: false }) }, overrides);
export const loadStage2V6Authority = (input, overrides = {}) => loadSuccessorAuthority({ ...input, version: "v6", predecessor: "amendmentV5", predecessorLoader: (value) => loadStage2V5Authority(value, { active: false }) }, overrides);
export const loadStage2V7Authority = (input, overrides = {}) => loadSuccessorAuthority({ ...input, version: "v7", predecessor: "amendmentV6", predecessorLoader: (value) => loadStage2V6Authority(value, { active: false }) }, overrides);
export const loadStage2V8Authority = (input, overrides = {}) => loadSuccessorAuthority({ ...input, version: "v8", predecessor: "amendmentV7", predecessorLoader: (value) => loadStage2V7Authority(value, { active: false }) }, overrides);
