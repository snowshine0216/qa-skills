import { digest, gateRoot, text } from "./contract.mjs";
import { canonicalJson } from "../canonical-json.mjs";
import { validEvidenceProfile, validStage1FactBinding } from "./profiles.mjs";
import { fail } from "./registry.mjs";
import { validStage4Artifacts, validStage4Cohesion } from "./stage4.mjs";
import { bodyFree, exactProjects, jiraTimestamp, rfc3339, same } from "./observation.mjs";
import { validStage6OperatorJoin, validStage6Playwright, verifyStage6CaptureHashes } from "./stage6.mjs";
import { validSanitizedObservationEvidence } from "../promptAuthority/sanitizedObservationEvidence.mjs";

export { validStage4Artifacts, validStage4Cohesion } from "./stage4.mjs";
export { validStage6OperatorJoin, validStage6Playwright, verifyStage6CaptureHashes } from "./stage6.mjs";
export { validateStage7Rollout } from "./stage7.mjs";

const sum = (bytes, deps) => (deps.hashText ?? digest)(bytes);
const POLICY_PATH = "skills/customer-defect-triage/config/comment-author-policy.json";
const capsulePath = (root, stage, name) => `${gateRoot(root)}/stage-${stage}/gate-capsule/${name}`;
const sealed = (verification, seal, bytes, schema, deps) => seal?.schemaVersion === schema && seal.status === "green"
  && seal.verificationSha256 === sum(text(verification), deps) && typeof bytes === "string";
const json = (bytes) => { try { return JSON.parse(bytes); } catch { return null; } };
const keys = (value, names) => value && typeof value === "object" && !Array.isArray(value)
  && same(Object.keys(value).sort(), [...names].sort());
const sourcePath = (root, issueKey) => `${gateRoot(root)}/stage-1/eyeball/E1/source-records/${issueKey}.json`;
const sourceSet = (sources) => digest(canonicalJson(sources.map(({ issueKey, sourceRecordSha256 }) => ({ issueKey, sourceRecordSha256 }))
  .sort((left, right) => left.issueKey.localeCompare(right.issueKey))));
const stage1Anchor = (value) => value && /^[a-f0-9]{64}$/.test(value.reconciliationSha256)
  && /^[a-f0-9]{64}$/.test(value.sourceSetSha256) && Number.isSafeInteger(value.sourceCount) && value.sourceCount > 0
  && rfc3339(value.cutoff);
const sourceRecord = (bytes, sha, deps) => {
  const value = json(bytes);
  const { checksum, ...unsigned } = value ?? {};
  return keys(value, "schemaVersion issueKey sourceRevision sourcePolicyVersion redactionProfileVersion fields comments changelog checksum".split(" "))
    && value.schemaVersion === "customer-defect-triage/source-record/v2" && checksum === digest(canonicalJson(unsigned))
    && sum(bytes, deps) === sha ? value : null;
};
const reconciliationRows = (value) => (value?.candidates ?? value?.records ?? []).map((row) => ({ issueKey: row.key ?? row.issueKey,
  commentCount: row.commentCount, sourceRevision: row.sourceRevision }));
const INVENTORY_COMMENT_FIELDS = "issueKey lifecycleGeneration commentId commentCreatedAt authorAccountId authorAccountType "
  .concat("sourceRevision sourcePolicyVersion redactionProfileVersion asOfCutoff").split(" ");
const inventoryComment = (value) => keys(value, INVENTORY_COMMENT_FIELDS)
  && typeof value.issueKey === "string" && value.lifecycleGeneration === 1
  && typeof value.commentId === "string" && rfc3339(value.commentCreatedAt) && rfc3339(value.asOfCutoff)
  && [value.authorAccountId, value.authorAccountType].every((item) => item === null || typeof item === "string")
  && jiraTimestamp(value.sourceRevision)
  && ["sourcePolicyVersion", "redactionProfileVersion"].every((key) => typeof value[key] === "string" && value[key].length > 0)
  && bodyFree(value);
const sourceEntry = (value) => keys(value, "issueKey commentCount sourceRecordSha256 sourceRevisionSha256".split(" "))
  && typeof value.issueKey === "string" && Number.isSafeInteger(value.commentCount) && value.commentCount >= 0
  && /^[a-f0-9]{64}$/.test(value.sourceRecordSha256) && /^[a-f0-9]{64}$/.test(value.sourceRevisionSha256);
const identity = (value) => `${value.issueKey}:${value.lifecycleGeneration}:${value.commentId}`;
const inventoryMatch = (comment, source) => comment.issueKey === source.issueKey && comment.sourceRevision === source.sourceRevision
  && Date.parse(comment.commentCreatedAt) === Date.parse(source.comments?.find(({ id }) => id === comment.commentId)?.created)
  && comment.authorAccountId === source.comments?.find(({ id }) => id === comment.commentId)?.author?.accountId
  && comment.authorAccountType === source.comments?.find(({ id }) => id === comment.commentId)?.author?.accountType
  && comment.sourcePolicyVersion === source.sourcePolicyVersion && comment.redactionProfileVersion === source.redactionProfileVersion;
export const validFullCommentInventory = async (bytes, root, deps, commit, tree) => {
  const inventory = json(bytes);
  const manifestPath = `${gateRoot(root)}/stage-1/eyeball/E1/reconciliation.json`;
  const anchor = deps.approvedStage1E1;
  if (!keys(inventory, "schemaVersion candidateCommit candidateTree stage1ReconciliationSha256 projects issueCount commentCount sources comments".split(" "))
    || inventory.schemaVersion !== "customer-defect-triage/full-comment-inventory/v1" || inventory.candidateCommit !== commit
    || inventory.candidateTree !== tree || !Array.isArray(inventory.sources) || !Array.isArray(inventory.comments)
    || !stage1Anchor(anchor) || inventory.stage1ReconciliationSha256 !== anchor.reconciliationSha256
    || inventory.issueCount !== anchor.sourceCount || inventory.sources.length !== anchor.sourceCount || sourceSet(inventory.sources) !== anchor.sourceSetSha256
    || !exactProjects(inventory.projects ?? []) || !inventory.sources.every(sourceEntry) || !inventory.comments.every(inventoryComment)
    || !inventory.comments.every((comment) => comment.asOfCutoff === anchor.cutoff)) return false;
  try {
    const read = deps.readStage1Source ?? deps.readBound;
    const manifestBytes = await read(root, manifestPath);
    const rows = reconciliationRows(json(manifestBytes));
    if (sum(manifestBytes, deps) !== anchor.reconciliationSha256 || rows.length !== anchor.sourceCount
      || !same(rows.map(({ issueKey }) => issueKey).sort(), inventory.sources.map(({ issueKey }) => issueKey).sort())) return false;
    const sources = await Promise.all(inventory.sources.map(async (entry) => ({ entry,
      source: sourceRecord(await read(root, sourcePath(root, entry.issueKey)), entry.sourceRecordSha256, deps) })));
    const expected = sources.flatMap(({ source }) => source?.comments?.map((comment) => ({ source, comment })) ?? []);
    return sources.every(({ entry, source }) => source && entry.commentCount === source.comments.length
      && entry.sourceRevisionSha256 === digest(source.sourceRevision) && rows.some((row) => row.issueKey === entry.issueKey
        && row.commentCount === entry.commentCount && row.sourceRevision === source.sourceRevision))
      && inventory.commentCount === expected.length && inventory.comments.length === expected.length
      && new Set(inventory.comments.map(identity)).size === expected.length
      && expected.every(({ source, comment }) => inventory.comments.some((item) => item.commentId === comment.id && inventoryMatch(item, source)));
  } catch { return false; }
};
const validPromptAuthority = async (bytes, root, deps, commit, tree) => {
  try {
    const artifact = json(bytes[3]);
    const [reconciliationBytes, sourceBytes, policyBytes, entry] = await Promise.all([
      (deps.readStage1Source ?? deps.readBound)(root, `${gateRoot(root)}/stage-1/eyeball/E1/reconciliation.json`),
      (deps.readStage1Source ?? deps.readBound)(root, sourcePath(root, "BCDA-10700")),
      deps.readRepositoryBound(POLICY_PATH), deps.entryAtCommit(commit, POLICY_PATH),
    ]);
    const input = { reconciliationBytes, sourceBytes, policyBytes, policyPath: POLICY_PATH, cutoff: artifact?.cutoff,
      candidateCommit: commit, candidateTree: tree, authorPolicyGitBlob: entry?.oid, a2Facts: json(bytes[1]), a2Inventory: json(bytes[2]),
      sourceAnchors: { reconciliationSha256: deps.approvedStage1E1.reconciliationSha256,
        sourceSha256: deps.approvedStage1SourceRecordSha256 } };
    return Boolean(entry?.oid) && validSanitizedObservationEvidence(artifact, input);
  } catch { return false; }
};
const stage2Facts = async (deps, expectedStage3SealSha256) => {
  try {
    const root = deps.safeRoot;
    const factPath = `${gateRoot(root)}/stage-2/attempts/v6/automated/A2/comment-author-facts.json`;
    const inventoryPath = `${gateRoot(root)}/stage-2/attempts/v6/automated/A2/full-comment-inventory.json`;
    const paths = [factPath, inventoryPath, capsulePath(root, 2, "verification.json"), capsulePath(root, 2, "seal.json"),
      capsulePath(root, 3, "verification.json"), capsulePath(root, 3, "seal.json")];
    const [bytes, inventoryBytes, stage2VerificationBytes, stage2SealBytes, stage3VerificationBytes, stage3SealBytes] = await Promise.all(
      paths.map((path) => deps.readBound(root, path)),
    );
    const stage2Verification = JSON.parse(stage2VerificationBytes);
    const stage2Seal = JSON.parse(stage2SealBytes);
    const stage3Verification = JSON.parse(stage3VerificationBytes);
    const stage3Seal = JSON.parse(stage3SealBytes);
    const [fact, inventory] = stage2Verification.evidence?.A2?.artifacts?.slice(1, 3) ?? [];
    const valid = fact?.path === factPath && fact.sha256 === sum(bytes, deps)
      && inventory?.path === inventoryPath && inventory.sha256 === sum(inventoryBytes, deps)
      && sealed(stage2Verification, stage2Seal, stage2SealBytes, "customer-defect-triage/stage-gate-seal/v1", deps)
      && stage3Verification.predecessorCapsuleSealSha256 === sum(stage2SealBytes, deps)
      && sum(stage3SealBytes, deps) === expectedStage3SealSha256
      && sealed(stage3Verification, stage3Seal, stage3SealBytes, "customer-defect-triage/stage-gate-seal/v1", deps);
    return valid ? Object.freeze({ facts: { bytes, sha256: fact.sha256 }, inventory: { bytes: inventoryBytes, sha256: inventory.sha256 } }) : null;
  } catch {
    return null;
  }
};
const evidenceBytes = (group, deps) => Promise.all(group.artifacts.map(({ path }) => path.startsWith(
  "output/playwright/customer-defect-triage/",
) ? deps.readRepositoryBound(path) : deps.readBound(deps.safeRoot, path)));
const verifyStage6BrowserEvidence = async (evidence, deps, candidateCommit, candidateTree) => {
  const [playwrightBytes, accessibilityManifestBytes] = evidence;
  if (!(await verifyStage6CaptureHashes(accessibilityManifestBytes, deps))) return "EVIDENCE_PROFILE_INVALID";
  const manifest = JSON.parse(accessibilityManifestBytes);
  const verified = await deps.verifyBrowserAuthority?.({
    candidateCommit,
    candidateTree,
    artifacts: {
      playwright: { bytes: playwrightBytes, sha256: sum(playwrightBytes, deps) },
      accessibilityManifest: { bytes: accessibilityManifestBytes, sha256: sum(accessibilityManifestBytes, deps) },
    },
    captureHashes: manifest.captures,
  });
  return verified ? null : "BROWSER_AUTHORITY_INVALID";
};
const verifyJenkinsAuthority = async (evidence, deps, candidateCommit, candidateTree) => {
  const [manifestBytes, receiptBytes, policyBytes] = evidence.slice(-3);
  const verified = await deps.verifyJenkinsAuthority?.({
    candidateCommit,
    candidateTree,
    artifacts: {
      manifest: { bytes: manifestBytes, sha256: sum(manifestBytes, deps) },
      receipt: { bytes: receiptBytes, sha256: sum(receiptBytes, deps) },
      policy: { bytes: policyBytes, sha256: sum(policyBytes, deps) },
    },
  });
  if (!verified) fail("JENKINS_AUTHORITY_INVALID");
};
export const validateEvidenceProfiles = async (evidence, contract, deps, candidateCommit, candidateTree, expectedStage3SealSha256 = null) => {
  const groups = {};
  for (const [id, spec] of Object.entries(contract.evidence)) {
    const group = evidence?.[id];
    if (!group || group.profile !== spec.profile) fail("EVIDENCE_PROFILE_INVALID");
    const bytes = await evidenceBytes(group, deps);
    const valid = bytes.every((value, index) => sum(value, deps) === group.artifacts[index].sha256
      && validEvidenceProfile(group.profile, value, candidateCommit, candidateTree, index, bytes, deps.repositoryRoot));
    if (!valid) fail("EVIDENCE_PROFILE_INVALID");
    if (group.profile === "stage2-a2-tests-and-body-free-facts" && (!(await validStage1FactBinding(bytes[1], deps.safeRoot, deps))
      || !(await validFullCommentInventory(bytes[2], deps.safeRoot, deps, candidateCommit, candidateTree))
      || !(await validPromptAuthority(bytes, deps.safeRoot, deps, candidateCommit, candidateTree)))) fail("EVIDENCE_PROFILE_INVALID");
    groups[id] = bytes;
  }
  if (contract.stage === 4) {
    const boundStage2 = await stage2Facts(deps, expectedStage3SealSha256);
    if (!boundStage2 || !validStage4Cohesion(groups)
      || !validStage4Artifacts(groups, { ...deps, boundStage2Facts: boundStage2.facts,
        boundStage2Inventory: boundStage2.inventory }, candidateCommit, candidateTree)) {
      fail("STAGE4_EVIDENCE_COHERENCE_INVALID");
    }
  }
  if (contract.stage === 6 && groups.A5) {
    const code = await verifyStage6BrowserEvidence(groups.A5, deps, candidateCommit, candidateTree);
    if (code) fail(code);
  }
  if (contract.stage === 6 && groups.A3 && groups.E2
    && !(await validStage6OperatorJoin(groups, deps))) fail("EVIDENCE_PROFILE_INVALID");
  if (contract.stage === 7) await verifyJenkinsAuthority(groups.E1, deps, candidateCommit, candidateTree);
  return Object.freeze(groups);
};
