import { canonicalJson } from "../../canonical-json.mjs";
import { sha256 } from "../../sha256.mjs";
import { validateSuccessorTransition } from "../transition.mjs";
import { historicalTransitionDeps, validateExistingAmendment } from "./integration.mjs";
import { validSanitizedObservationEvidence } from "../../promptAuthority/sanitizedObservationEvidence.mjs";
import { createV2VersionBundle } from "../../realEvidence/v2/bundle.mjs";

const RATE_PATH = "skills/customer-defect-triage/config/real-evidence/rate-authority-v2.json";
const POLICY_PATH = "skills/customer-defect-triage/config/comment-author-policy.json";
const evidencePaths = (version) => {
  const root = `gates/stage-2/attempts/${version}/automated/A2`;
  return Object.freeze({ prompt: `${root}/sanitized-observation-evidence.json`, facts: `${root}/comment-author-facts.json`, inventory: `${root}/full-comment-inventory.json` });
};
const STAGE1 = "gates/stage-1/eyeball/E1";
const bundleFor = (commit) => createV2VersionBundle({ codeRevision: commit });

const historicalAuthorityFs = (fs) => ({ ...fs, worktreeStatus: async () => "", verifyRepositoryFiles: async () => undefined });

export const loadStage2AmendmentAuthority = async ({ fs, paths, currentHead, authorityHead = currentHead, transitionDeps, version = "v2" }) => {
  const evidence = evidencePaths(version);
  const old = (head) => validateSuccessorTransition({ stage: 2, directory: paths.transition, currentHead: head }, historicalTransitionDeps(transitionDeps));
  const amendment = await validateExistingAmendment({ fs: historicalAuthorityFs(fs), paths, transitionDeps,
    currentHead: authorityHead, validateOldTransition: old });
  if (!amendment) throw new Error("REAL_E2_AMENDMENT_AUTHORITY_REQUIRED");
  const [seal, prompt, facts, inventory, reconciliation, source, policy, rate, tree, entry, policyEntry] = await Promise.all([
    fs.readBound(paths.root, `${paths.amendment}/seal.json`), fs.readBound(paths.root, `${paths.root}/output/customer-defect-triage/${evidence.prompt}`),
    fs.readBound(paths.root, `${paths.root}/output/customer-defect-triage/${evidence.facts}`),
    fs.readBound(paths.root, `${paths.root}/output/customer-defect-triage/${evidence.inventory}`),
    fs.readStage1Source(paths.root, `${paths.root}/output/customer-defect-triage/${STAGE1}/reconciliation.json`),
    fs.readStage1Source(paths.root, `${paths.root}/output/customer-defect-triage/${STAGE1}/source-records/BCDA-10700.json`),
    fs.readRepositoryBound(POLICY_PATH), fs.readRepositoryBound(RATE_PATH), fs.commitTree(currentHead), fs.entryAtCommit(currentHead, RATE_PATH),
    fs.entryAtCommit(currentHead, POLICY_PATH),
  ]);
  const artifact = JSON.parse(prompt), promptInput = { reconciliationBytes: reconciliation, sourceBytes: source, policyBytes: policy,
    policyPath: POLICY_PATH, cutoff: artifact.cutoff, candidateCommit: currentHead, candidateTree: tree, authorPolicyGitBlob: policyEntry?.oid,
    a2Facts: JSON.parse(facts), a2Inventory: JSON.parse(inventory) };
  if (!policyEntry?.oid || !validSanitizedObservationEvidence(artifact, promptInput)) throw new Error("REAL_E2_AMENDMENT_AUTHORITY_REQUIRED");
  if (!entry?.oid) throw new Error("REAL_E2_RATE_AUTHORITY_MISSING");
  const versionBundle = bundleFor(currentHead), rateAuthority = JSON.parse(rate);
  const descriptor = { schemaVersion: `customer-defect-triage/stage-2-amendment-authority/${version}`, rateAuthority, authority: {
    amendment: { version: "stage-2-trust-amendment/v1", seal: { path: "gates/stage-2/trust-amendment/seal.json", sha256: sha256(seal) },
      successorCommit: amendment.successorCommit, successorTree: amendment.successorTree }, candidateCommit: currentHead, candidateTree: tree,
    a2PromptArtifact: { path: evidence.prompt, sha256: sha256(prompt) }, versionBundle: { id: versionBundle.id, sha256: versionBundle.sha256 },
    rateAuthority: { path: RATE_PATH, blob: entry.oid, sha256: sha256(canonicalJson(rateAuthority)) },
  }, protectedPaths: Object.freeze(Object.keys(amendment.protectedBlobs).sort()) };
  return Object.freeze(descriptor);
};
