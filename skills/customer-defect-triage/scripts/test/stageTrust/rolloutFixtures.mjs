import { oid, tree } from "./profileFixtures.mjs";
import { canonicalJson } from "../../lib/canonical-json.mjs";
import { sha256 } from "../../lib/sha256.mjs";
import { factArtifact, fullInventoryArtifact, rebindStage4 } from "./evidenceFixtures.mjs";
export { rebindStage4 };

const BASE = Object.freeze({ candidateCommit: "b".repeat(40), candidateTree: "c".repeat(40), versionBundleSha256: "a".repeat(64) });
const raw = (value = {}) => JSON.stringify({ ...BASE, ...value });
const jenkins = (runId) => ({ jenkinsAuthority: "jenkins-controller-api/v1", jenkinsControllerUrl: "https://jenkins.example.invalid",
  jenkinsJobFullName: "customer-defect-triage/rollout",
  jenkinsBuildNumber: runId === "shadow-scheduled-run" ? 101 : runId === "canary-scheduled-run" ? 102 : 103,
  jenkinsBuildUrl: `https://jenkins.example.invalid/job/customer-defect-triage/job/rollout/${runId}` });
const run = (runId, startedAt, endedAt) => ({ manifest: { runId, trigger: "jenkins", sourceKind: "real_scheduled_rollout", scheduledAt: startedAt,
  jenkinsQueueId: `${runId}-queue`, ...jenkins(runId), ...BASE }, receipt: { runId, sourceKind: "real_scheduled_rollout", status: "completed",
  startedAt, endedAt, manifestSha256: null, ...jenkins(runId), completeness: { complete: true }, redaction: { profileVersion: "redaction-v1",
  passed: true }, quarantine: { required: false, findingCount: 0 } } });
const bind = ({ manifest, receipt }) => {
  receipt.manifestSha256 = sha256(canonicalJson(manifest));
};
const scheduled = ({ manifest, receipt }) => ({ runId: manifest.runId, manifestSha256: sha256(canonicalJson(manifest)),
  receiptSha256: sha256(canonicalJson(receipt)) });
const phase = (name, startAt, endAt, scheduledRuns, priorApprovals = [], priorEvidence = [], deliveryArtifactSha256s = []) => {
  const scope = raw({ schemaVersion: "customer-defect-triage/real-rollout-scope/v1", phase: name, cohortIds: name === "shadow" ? ["fixture-a",
    "fixture-b"] : ["fixture-a"], sourceKind: "real_scheduled_rollout", scheduledRuns,
    mode: name === "shadow" ? "observe-only" : "mutation-and-delivery", sourcePolicyVersion: "v1", rosterPolicyVersion: "v1",
    operatorPolicyVersion: "v1", provider: "codex", model: "gpt-5.6-terra", projectKeys: ["BCDA", "BCED", "BCFR", "BCIN", "BCVE"], issueKeys: ["BCDA-10700"] });
  const window = raw({ schemaVersion: "customer-defect-triage/real-rollout-window/v1", phase: name, scopeSha256: sha256(scope), startAt, endAt });
  const evidence = raw({ schemaVersion: "customer-defect-triage/real-rollout-evidence/v1", phase: name, scopeSha256: sha256(scope),
    windowSha256: sha256(window), sourceKind: "real_scheduled_rollout", scheduledRuns, priorApprovalSha256s: priorApprovals,
    ...(name === "canary" ? { rereadConfirmedMutationCount: 1, legacyNotifierOverlapCount: 0, deliveryArtifactSha256s } : {}) });
  const approval = raw({ schemaVersion: "customer-defect-triage/real-rollout-approval/v1", phase: name, evidenceSha256: sha256(evidence),
    approvedBy: "xuyin", approvalScope: `real-rollout-${name}`, priorApprovalSha256s: priorApprovals, priorEvidenceSha256s: priorEvidence });
  return [scope, window, evidence, approval];
};
const receipt = (delivery, duplicateReceiptIds, deliveryKind) => {
  const receiptId = duplicateReceiptIds ? "duplicate-receipt" : `${deliveryKind}-receipt`;
  const deliveryRecord = { schemaVersion: "customer-defect-triage/channel-delivery-evidence/v1", deliveryKind, receiptId, delivered: true,
    payloadSha256: sha256(delivery) };
  const deliverySha256 = sha256(canonicalJson(deliveryRecord));
  const inclusionRecord = { schemaVersion: "customer-defect-triage/channel-inclusion-evidence/v1", deliveryKind, receiptId, included: true, deliverySha256 };
  const document = raw({ schemaVersion: "customer-defect-triage/real-rollout-delivery-receipt/v1", phase: "canary", deliveryKind,
    deliveryReceipt: true, receiptId, deliverySha256, payloadSha256: sha256(delivery), inclusionSha256: sha256(canonicalJson(inclusionRecord)),
    legacyNotifierOverlapCount: 0 });
  return { document, deliveryRecord, inclusionRecord };
};
const rolloutParts = (duplicateReceiptIds) => {
  const shadowRun = run("shadow-scheduled-run", "2026-08-10T00:00:00Z", "2026-08-10T01:00:00Z");
  const canaryRun = run("canary-scheduled-run", "2026-08-10T02:00:00Z", "2026-08-10T03:00:00Z");
  bind(shadowRun);
  bind(canaryRun);
  const shadow = phase("shadow", "2026-08-10T00:00:00Z", "2026-08-10T01:00:00Z", [scheduled(shadowRun)]);
  const delivery = [`candidateCommit: ${BASE.candidateCommit}`, `candidateTree: ${BASE.candidateTree}`, "status: green",
    "# Canary Delivery Payloads", "## Teams hourly", "## Teams daily", "## Feishu daily"].join("\n");
  const records = ["teams-hourly", "teams-daily", "feishu-daily"].map((kind) => receipt(delivery, duplicateReceiptIds, kind));
  const inclusion = raw({ schemaVersion: "customer-defect-triage/inclusion-reconciliation/v1", phase: "canary",
    deliveryReceiptSha256s: records.map(({ document }) => sha256(document)),
    inclusionSha256s: records.map(({ inclusionRecord }) => sha256(canonicalJson(inclusionRecord))) });
  const artifacts = [...records.map(({ document }) => document), delivery, inclusion];
  const canary = phase("canary", "2026-08-10T02:00:00Z", "2026-08-10T03:00:00Z", [scheduled(canaryRun)], [sha256(shadow[3])], [sha256(shadow[2])],
    artifacts.map(sha256));
  return { artifacts, canary, records, shadow, shadowRun, canaryRun };
};
const finalParts = ({ artifacts, canary, records, shadow, shadowRun, canaryRun }) => {
  const closure = { unsafeMutationCount: 0, replayMismatchCount: 0, legacyNotifierOverlapCount: 0 };
  const rollback = raw({ schemaVersion: "customer-defect-triage/real-rollback-rehearsal-receipt/v1", phase: "rollback-rehearsal",
    canaryEvidenceSha256: sha256(canary[2]), status: "green", journalsPreserved: true, outboxesPreserved: true, receiptsPreserved: true,
    cursorsPreserved: true, reconciliationPreserved: true, retentionHoldsPreserved: true, auditAccessPreserved: true, lastKnownGoodPreserved: true });
  const rollbackApproval = raw({ schemaVersion: "customer-defect-triage/real-rollout-approval/v1", phase: "rollback-rehearsal",
    evidenceSha256: sha256(rollback), approvedBy: "xuyin", approvalScope: "real-rollout-rollback-rehearsal", priorApprovalSha256s: [sha256(shadow[3]),
    sha256(canary[3])], priorEvidenceSha256s: [sha256(shadow[2]), sha256(canary[2])] });
  const cutover = raw({ schemaVersion: "customer-defect-triage/real-cutover-approval/v1", phase: "cutover", shadowApprovalSha256: sha256(shadow[3]),
    canaryApprovalSha256: sha256(canary[3]), rollbackApprovalSha256: sha256(rollbackApproval), approvedBy: "xuyin",
    approvalScope: "real-rollout-cutover", priorApprovalSha256s: [sha256(shadow[3]), sha256(canary[3]), sha256(rollbackApproval)],
    priorEvidenceSha256s: [sha256(shadow[2]), sha256(canary[2]), sha256(rollback)], cutoverBlockerClosure: closure,
    cutoverBlockerClosureSha256: sha256(canonicalJson(closure)) });
  const verification = raw({ schemaVersion: "customer-defect-triage/real-rollout-verification/v1", shadowApprovalSha256: sha256(shadow[3]),
    canaryApprovalSha256: sha256(canary[3]), rollbackApprovalSha256: sha256(rollbackApproval), cutoverApprovalSha256: sha256(cutover),
    deliveryArtifactSha256s: artifacts.map(sha256), status: "green", residualFindingCount: 0, nextStage: null, cutoverBlockerClosure: closure,
    cutoverBlockerClosureSha256: sha256(canonicalJson(closure)) });
  const policy = { schemaVersion: "customer-defect-triage/real-rollout-policy/v1", approvedBy: "xuyin", sourcePolicyVersion: "v1",
    rosterPolicyVersion: "v1", operatorPolicyVersion: "v1", redactionProfileVersion: "redaction-v1", completenessRequired: true,
    quarantineRequired: true, approvedAt: "2026-08-09T00:00:00Z" };
  const deliveryRun = run("canary-delivery", "2026-08-10T02:00:00Z", "2026-08-10T03:00:00Z");
  bind(deliveryRun);
  const manifest = raw({ schemaVersion: "customer-defect-triage/jenkins-rollout-manifest/v1", approvedPolicySha256: sha256(canonicalJson(policy)),
    runs: [shadowRun.manifest, canaryRun.manifest, deliveryRun.manifest] });
  const deliveryReceipt = { ...deliveryRun.receipt, completeness: { complete: true }, redaction: { profileVersion: "redaction-v1", passed: true },
    quarantine: { required: false, findingCount: 0 }, deliveries: records.map(({ deliveryRecord }) => deliveryRecord),
    inclusions: records.map(({ inclusionRecord }) => inclusionRecord) };
  const runReceipt = raw({ schemaVersion: "customer-defect-triage/jenkins-rollout-receipt/v1", runManifestSha256: sha256(manifest),
    runs: [shadowRun.receipt, canaryRun.receipt, deliveryReceipt] });
  return { cutover, manifest, policy, rollback, rollbackApproval, runReceipt, verification };
};
export const rebindCanary = ({ group, raw }) => {
  const update = (index, changes) => {
    group[index] = raw({ ...JSON.parse(group[index]), ...changes });
  };
  update(7, { deliveryArtifactSha256s: [9, 10, 11, 12, 13].map((index) => sha256(group[index])) });
  update(8, { evidenceSha256: sha256(group[7]) });
  update(14, { canaryEvidenceSha256: sha256(group[7]) });
  update(15, { evidenceSha256: sha256(group[14]), priorApprovalSha256s: [sha256(group[4]), sha256(group[8])], priorEvidenceSha256s: [sha256(group[3]),
    sha256(group[7])] });
  update(16, { canaryApprovalSha256: sha256(group[8]), rollbackApprovalSha256: sha256(group[15]), priorApprovalSha256s: [sha256(group[4]),
    sha256(group[8]), sha256(group[15])], priorEvidenceSha256s: [sha256(group[3]), sha256(group[7]), sha256(group[14])] });
  update(17, { canaryApprovalSha256: sha256(group[8]), rollbackApprovalSha256: sha256(group[15]), cutoverApprovalSha256: sha256(group[16]),
    deliveryArtifactSha256s: [9, 10, 11, 12, 13].map((index) => sha256(group[index])) });
};
export const rebindShadow = ({ group, raw }) => {
  const update = (index, changes) => { group[index] = raw({ ...JSON.parse(group[index]), ...changes }); };
  const manifest = JSON.parse(group[18]);
  const receipt = JSON.parse(group[19]);
  receipt.runs[0].manifestSha256 = sha256(canonicalJson(manifest.runs[0]));
  group[18] = raw(manifest);
  receipt.runManifestSha256 = sha256(group[18]);
  group[19] = raw(receipt);
  const scope = JSON.parse(group[1]);
  scope.scheduledRuns[0] = { ...scope.scheduledRuns[0], manifestSha256: sha256(canonicalJson(manifest.runs[0])),
    receiptSha256: sha256(canonicalJson(receipt.runs[0])) };
  group[1] = raw(scope);
  update(2, { scopeSha256: sha256(group[1]) });
  update(3, { scopeSha256: sha256(group[1]), windowSha256: sha256(group[2]), scheduledRuns: scope.scheduledRuns });
  update(4, { evidenceSha256: sha256(group[3]) });
  update(7, { priorApprovalSha256s: [sha256(group[4])] });
  update(8, { priorApprovalSha256s: [sha256(group[4])], priorEvidenceSha256s: [sha256(group[3])] });
  rebindCanary({ group, raw });
};
export const rolloutGroup = (duplicateReceiptIds = false) => {
  const parts = rolloutParts(duplicateReceiptIds);
  const final = finalParts(parts);
  const dossier = [`candidateCommit: ${BASE.candidateCommit}`, `candidateTree: ${BASE.candidateTree}`, "status: green", "# Real Rollout Dossier",
    "## Shadow", "## Canary", "## Rollback rehearsal", "## Cutover"].join("\n");
  return { base: BASE, raw, group: [dossier, ...parts.shadow, ...parts.canary, ...parts.artifacts, final.rollback, final.rollbackApproval,
    final.cutover, final.verification, final.manifest, final.runReceipt, canonicalJson(final.policy)] };
};

export const stage4Groups = (rosterIds = null) => {
  const document = (value) => JSON.stringify({ candidateCommit: oid, candidateTree: tree, ...value });
  const factsBytes = factArtifact(oid, tree, "f".repeat(64));
  const facts = JSON.parse(factsBytes).facts;
  const asOfCutoff = facts[0].asOfCutoff;
  const candidates = "yaolli xuyin pchen sxiong lizhu shuanwang xuezhang bxu yatong yihu miyan bizhu".split(" ").map((candidateName,
    index) => ({ candidateName, accountId: `account-${index}` }));
  const generation = (fact) => ({ schemaVersion: "customer-defect-triage/comment-processor-ledger/v1", candidateCommit: oid,
    candidateTree: tree, issueKey: fact.issueKey, lifecycleGeneration: fact.lifecycleGeneration, commentId: fact.commentId,
    commentCreatedAt: fact.commentCreatedAt, authorAccountId: fact.authorAccountId, authorAccountType: fact.authorAccountType,
    authorMissingState: null, evidenceSha256: "c".repeat(64), sourceRevision: fact.sourceRevision,
    sourcePolicyVersion: fact.sourcePolicyVersion, redactionProfileVersion: fact.redactionProfileVersion, asOfCutoff,
    observedAt: fact.commentCreatedAt });
  const generations = facts.map(generation);
  const rosterCandidates = (rosterIds?.map((accountId, index) => ({ ...candidates[index],
    accountId })) ?? candidates).map((candidate) => ({ ...candidate, mappingEvidenceSha256: "a".repeat(64), mappingCaveat: "none", eligible: true,
    managerRestriction: "allow", availabilityRestriction: "allow", effectiveFrom: "2026-08-01T00:00:00Z", effectiveUntil: "2026-09-01T00:00:00Z",
    team: "qe", domain: "triage" }));
  const corpus = document({ projects: ["BCFR", "BCED", "BCDA", "BCVE", "BCIN"], candidates, jiraAsOf: asOfCutoff,
    sourcePolicyVersion: facts[0].sourcePolicyVersion,
    redactionProfileVersion: facts[0].redactionProfileVersion, generations });
  const ledger = generations.map(JSON.stringify).join("\n");
  const corpusManifestSha256 = sha256(corpus);
  const processorLedgerSha256 = sha256(ledger);
  const roster = document({ corpusManifestSha256, processorLedgerSha256, approvedBy: "xuyin", approvedAt: "2026-08-02T00:00:00Z",
    rosterPolicyVersion: "roster-v1", registrySha256: "b".repeat(64), candidates: rosterCandidates,
    eligibleAccountIds: rosterCandidates.map(({ accountId }) => accountId) });
  const rosterApprovalSha256 = sha256(roster);
  const adjudication = document({ corpusManifestSha256, processorLedgerSha256, rosterApprovalSha256, reductionAt: asOfCutoff,
    records: generations.map((record) => ({ ...record, processedBy: candidates.some(({ accountId }) => accountId === record.authorAccountId)
      ? [record.authorAccountId] : [], included: true, reason: "reviewed", reviewedBy: "xuyin", currentAssignee: "account-2",
      selectedAccountId: "account-2", precedence: "command", disposition: "decided", rosterPolicyVersion: "roster-v1" })) });
  const adjudicationManifestSha256 = sha256(adjudication);
  const evaluationSha256 = "d".repeat(64);
  const frozen = document({ corpusManifestSha256, processorLedgerSha256, rosterApprovalSha256, adjudicationManifestSha256, evaluationSha256,
    reviewers: ["xuyin"], samplingMethod: "stratified", holdoutMethod: "held-out", leakageCheckPass: true, datasetVersion: "dataset-v1",
    contentSha256: "e".repeat(64) });
  const frozenEvaluationManifestSha256 = sha256(frozen);
  const verification = document({ corpusManifestSha256, processorLedgerSha256, rosterApprovalSha256, adjudicationManifestSha256,
    frozenEvaluationManifestSha256 });
  const result = document({ frozenEvaluationManifestSha256, rosterApprovalSha256, evaluationSha256 });
  const review = [corpusManifestSha256, processorLedgerSha256, rosterApprovalSha256, adjudicationManifestSha256, frozenEvaluationManifestSha256].join("\n");
  const boundStage2Facts = { bytes: factsBytes, sha256: sha256(factsBytes) };
  const inventoryBytes = fullInventoryArtifact(oid, tree, factsBytes);
  const boundStage2Inventory = { bytes: inventoryBytes, sha256: sha256(inventoryBytes) };
  return { corpus, ledger, roster, adjudication, frozen, boundStage2Facts, boundStage2Inventory,
    groups: { A1: ["test", verification], A2: ["test", result], A3: [result], A4: [result],
    A5: [result], E1: [review, review, corpus, ledger, roster, adjudication, frozen], E2: [review] } };
};
export const invalidDecidedAssignment = () => {
  const fixture = stage4Groups(), adjudication = JSON.parse(fixture.groups.E1[5]);
  adjudication.records[0] = { ...adjudication.records[0], currentAssignee: null, selectedAccountId: null };
  fixture.groups.E1[5] = JSON.stringify(adjudication);
  rebindStage4(fixture.groups);
  return fixture;
};
