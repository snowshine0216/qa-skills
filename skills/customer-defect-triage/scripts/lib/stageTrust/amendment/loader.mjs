import { sha256 } from "../../sha256.mjs";
import { loadStage2AmendmentAuthority } from "./authority.mjs";
import { readLockedSuccessorPackage, validateSuccessorRepositoryAuthority } from "./successor.mjs";
import { amendmentVariant } from "./variant.mjs";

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
  } } });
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

const v3EvidenceSource = (evidence, prior) => Object.freeze({ ...evidence, authority: {
  ...evidence.authority, amendment: prior.authority.amendment,
} });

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

export const loadStage2V3Authority = async ({ fs, paths, currentHead, transitionDeps }, overrides = {}) => {
  const prior = await (overrides.loadPrior ?? loadStage2V2Authority)({ fs, paths, currentHead, transitionDeps });
  const v2Seal = await fs.readBound(paths.root, `${paths.amendmentV2}/seal.json`);
  if (prior?.authority?.amendment?.version !== "stage-2-trust-amendment/v2") throw new Error("REAL_E2_AMENDMENT_AUTHORITY_REQUIRED");
  const files = await readLockedSuccessorPackage({ fs, root: paths.root, directory: paths.amendmentV3, version: "v3" });
  const baseline = JSON.parse(files["baseline.json"]);
  if (baseline?.commit !== prior.authority.amendment.successorCommit || baseline?.tree !== prior.authority.amendment.successorTree)
    throw new Error("REAL_E2_AMENDMENT_AUTHORITY_REQUIRED");
  const authorityHead = await v1AuthorityHead(fs, paths);
  const evidence = await (overrides.loadEvidence ?? loadStage2AmendmentAuthority)({ fs, paths, currentHead, authorityHead, transitionDeps, version: "v3" });
  return enrichStage2Authority({ prior: v3EvidenceSource(evidence, prior), files, priorSealSha256: sha256(v2Seal), currentHead, version: "v3" }, activeSuccessorDeps(fs));
};
