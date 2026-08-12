import { canonicalJson } from "../canonical-json.mjs";
import { validSanitizedObservationEvidence } from "../promptAuthority/sanitizedObservationEvidence.mjs";
import { sha256 } from "../sha256.mjs";
import { currentCommit, gitBlob, gitText, gitTree } from "./git.mjs";
import { factsRelative, SOURCE_RELATIVE } from "./constants.mjs";
import { roots, safeStage1Read } from "./io.mjs";

const POLICY_PATH = "skills/customer-defect-triage/config/comment-author-policy.json";
const a2 = (version) => `gates/stage-2/attempts/${version}/automated/A2`;
const sourcePath = (root, issueKey) => `${root}/gates/stage-1/eyeball/E1/source-records/${issueKey}.json`;
const parse = (bytes, code) => { try { return JSON.parse(bytes); } catch { throw new Error(code); } };
const checkedRecord = (bytes, row) => {
  const record = parse(bytes, "REAL_E2_SOURCE_MISMATCH"), { checksum, ...unsigned } = record;
  if (record.issueKey !== row.issueKey || record.sourceRevision !== row.sourceRevision || checksum !== sha256(canonicalJson(unsigned))) throw new Error("REAL_E2_SOURCE_MISMATCH");
  return record;
};
const sourceRow = (reconciliation) => {
  const rows = reconciliation.records?.filter(({ issueKey }) => issueKey === "BCDA-10700") ?? [];
  if (rows.length !== 1) throw new Error("REAL_E2_SOURCE_MISMATCH");
  return rows[0];
};

export const loadObservationSource = async (sourceManifest, overrides = {}) => {
  const { root } = roots(overrides), read = overrides.safeStage1Read ?? safeStage1Read;
  const version = overrides.attemptVersion ?? "v2", directory = a2(version);
  if (sourceManifest !== `${root}/${SOURCE_RELATIVE}`) throw new Error("REAL_E2_CANONICAL_PATH_REQUIRED");
  const reconciliationBytes = await read(sourceManifest, overrides), reconciliation = parse(reconciliationBytes, "REAL_E2_SOURCE_MISMATCH");
  const row = sourceRow(reconciliation), recordBytes = await read(sourcePath(root, row.issueKey), overrides), record = checkedRecord(recordBytes, row);
  const [factsBytes, inventoryBytes, artifactBytes, commit] = await Promise.all([
    read(`${root}/${factsRelative(version)}`, overrides), read(`${root}/${directory}/full-comment-inventory.json`, overrides), read(`${root}/${directory}/sanitized-observation-evidence.json`, overrides), currentCommit(overrides),
  ]);
  const [facts, inventory, artifact, policyBytes, policyBlob, tree] = await Promise.all([
    parse(factsBytes, "REAL_E2_SOURCE_EVIDENCE_MISSING"), parse(inventoryBytes, "REAL_E2_SOURCE_EVIDENCE_MISSING"), parse(artifactBytes, "REAL_E2_SOURCE_EVIDENCE_MISSING"),
    gitText(commit, POLICY_PATH, overrides), gitBlob(commit, POLICY_PATH, overrides), gitTree(commit, overrides),
  ]);
  const input = { reconciliationBytes, sourceBytes: recordBytes, policyBytes, policyPath: POLICY_PATH, cutoff: artifact.cutoff,
    candidateCommit: commit, candidateTree: tree, authorPolicyGitBlob: policyBlob, a2Facts: facts, a2Inventory: inventory };
  if (!validSanitizedObservationEvidence(artifact, input)) throw new Error("REAL_E2_SOURCE_EVIDENCE_MISSING");
  return { reconciliationBytes, recordBytes, factsBytes, inventoryBytes, artifactBytes, record, row, facts, inventory, artifact,
    input: artifact.promptInput, promptHash: artifact.promptHash, recordFile: sourcePath(root, row.issueKey) };
};
