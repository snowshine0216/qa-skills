import { canonicalJson } from "../canonical-json.mjs";
import { sha256 } from "../sha256.mjs";
import { PRODUCTION_APPROVER, cutoverClosure, hash } from "./contract.mjs";
import { before, exactProjects, exactValues, fields, notAfter, rfc3339, runIds, same } from "./observation.mjs";
export const STAGE7_FIELDS = Object.freeze({
  "stage7-operations": "missedHourlyTriggerCount duplicateReservationCount resumeMismatchCount cursorLossCount".split(" "),
  "stage7-delivery": "missingHourlyWindowCount missingDailyChannelSummaryCount duplicateLogicalDeliveryCount".split(" "),
  "stage7-completeness": ("incompleteProjectionPublishCount notificationBeforeCompletenessCount "
    + "lastKnownGoodReplacementCount incompleteHeadlineInclusionCount").split(" "),
  "stage7-retention": "retentionPolicyMismatchCount unresolvedHoldDeletionCount deletedContentLeakCount diskPolicyShorteningCount".split(" "),
  "stage7-simulation": "approvalInputMismatchCount crossCohortInheritanceCount unsafeCutoverCount".split(" "),
});
const stage7Extra = (profile, value) => profile === "stage7-operations" ? value.serveSupervisionPass === true && value.bindCheckPass === true
  : profile === "stage7-delivery" ? value.weekendCarryForwardReconciled === true
    : profile === "stage7-retention" ? value.retentionHorizons === "90d/400d/24m"
      : profile !== "stage7-simulation" || value.sourceKind === "simulation" && value.rollbackPreservesState === true;
export const validateStage7Profile = (profile, bytes, commit, tree, deps) => STAGE7_FIELDS[profile]
  ? deps.checkedResult(bytes, commit, tree, STAGE7_FIELDS[profile], (value) => stage7Extra(profile, value)) : null;
const MANIFEST_FIELDS = "runId trigger sourceKind scheduledAt jenkinsAuthority jenkinsControllerUrl jenkinsJobFullName jenkinsBuildNumber ";
const JENKINS_MANIFEST_FIELDS = `${MANIFEST_FIELDS}jenkinsQueueId jenkinsBuildUrl candidateCommit candidateTree versionBundleSha256`.split(" ");
const RECEIPT_FIELDS = "runId sourceKind status startedAt endedAt manifestSha256 jenkinsAuthority jenkinsControllerUrl jenkinsJobFullName ";
const JENKINS_RECEIPT_FIELDS = `${RECEIPT_FIELDS}jenkinsBuildNumber jenkinsBuildUrl completeness redaction quarantine`.split(" ");
const matchingJenkinsAuthority = (manifest, receipt) => manifest.jenkinsAuthority === "jenkins-controller-api/v1"
  && receipt.jenkinsAuthority === manifest.jenkinsAuthority && /^https:\/\//.test(manifest.jenkinsControllerUrl)
  && receipt.jenkinsControllerUrl === manifest.jenkinsControllerUrl && typeof manifest.jenkinsJobFullName === "string"
  && manifest.jenkinsJobFullName.length > 0 && receipt.jenkinsJobFullName === manifest.jenkinsJobFullName
  && Number.isSafeInteger(manifest.jenkinsBuildNumber) && manifest.jenkinsBuildNumber > 0
  && receipt.jenkinsBuildNumber === manifest.jenkinsBuildNumber && typeof manifest.jenkinsQueueId === "string" && manifest.jenkinsQueueId.length > 0
  && manifest.jenkinsBuildUrl.startsWith(`${manifest.jenkinsControllerUrl}/job/`) && receipt.jenkinsBuildUrl === manifest.jenkinsBuildUrl;
const POLICY_FIELDS = ("schemaVersion approvedBy sourcePolicyVersion rosterPolicyVersion operatorPolicyVersion "
  + "redactionProfileVersion completenessRequired quarantineRequired approvedAt").split(" ");
const CUTOVER_FIELDS = "shadowApprovalSha256 canaryApprovalSha256 rollbackApprovalSha256 approvedBy approvalScope priorApprovalSha256s ";
const FINAL_CUTOVER_FIELDS = `${CUTOVER_FIELDS}priorEvidenceSha256s cutoverBlockerClosure cutoverBlockerClosureSha256`.split(" ");
const validPolicy = (value) => fields(value, POLICY_FIELDS) && value.schemaVersion === "customer-defect-triage/real-rollout-policy/v1"
  && value.approvedBy === PRODUCTION_APPROVER && ["sourcePolicyVersion", "rosterPolicyVersion", "operatorPolicyVersion", "redactionProfileVersion"]
    .every((key) => typeof value[key] === "string" && value[key].length > 0)
  && value.completenessRequired && value.quarantineRequired && rfc3339(value.approvedAt);
const exactRunJoin = (manifest, receipt) => Array.isArray(manifest) && Array.isArray(receipt)
  && manifest.length > 0 && manifest.length === receipt.length && runIds(manifest.map(({ runId }) => runId))
  && runIds(receipt.map(({ runId }) => runId)) && exactValues(manifest.map(({ runId }) => runId), receipt.map(({ runId }) => runId));
const protectedRuns = (manifest, receipt, approvedPolicy, bindings, deps) => {
  const manifestFields = "schemaVersion candidateCommit candidateTree versionBundleSha256 approvedPolicySha256 runs".split(" ");
  const receiptFields = "schemaVersion candidateCommit candidateTree versionBundleSha256 runManifestSha256 runs".split(" ");
  if (!(fields(manifest, manifestFields) && fields(receipt, receiptFields) && [manifest, receipt, approvedPolicy].every(deps.safe)
    && deps.candidate(manifest, bindings.commit, bindings.tree) && deps.candidate(receipt, bindings.commit, bindings.tree)
    && manifest.schemaVersion === "customer-defect-triage/jenkins-rollout-manifest/v1"
    && receipt.schemaVersion === "customer-defect-triage/jenkins-rollout-receipt/v1"
    && manifest.versionBundleSha256 === bindings.bundle && receipt.versionBundleSha256 === bindings.bundle
    && receipt.runManifestSha256 === bindings.sha(18) && exactRunJoin(manifest.runs, receipt.runs)
    && validPolicy(approvedPolicy) && manifest.approvedPolicySha256 === bindings.sha(20))) return null;
  return { manifests: new Map(manifest.runs.map((run) => [run?.runId, run])),
    receipts: new Map(receipt.runs.map((run) => [run?.runId, run])), policy: approvedPolicy };
};
const within = (value, startAt, endAt) => (!startAt || notAfter(startAt, value)) && (!endAt || notAfter(value, endAt));
const validRunTiming = (manifest, receipt, startAt = null, endAt = null) => [manifest.scheduledAt, receipt.startedAt, receipt.endedAt].every(rfc3339)
  && [startAt, endAt].filter(Boolean).every(rfc3339) && within(manifest.scheduledAt, startAt, endAt)
  && within(receipt.startedAt, startAt, endAt) && within(receipt.endedAt, startAt, endAt)
  && notAfter(manifest.scheduledAt, receipt.startedAt) && before(receipt.startedAt, receipt.endedAt);
const validReceiptControls = (receipt, policy) => fields(receipt.completeness, ["complete"])
  && receipt.completeness.complete === true && fields(receipt.redaction, ["profileVersion", "passed"])
  && receipt.redaction.profileVersion === policy?.redactionProfileVersion && receipt.redaction.passed === true
  && fields(receipt.quarantine, ["required", "findingCount"]) && receipt.quarantine.required === false
  && receipt.quarantine.findingCount === 0;
const validProtectedRun = (manifest, receipt, bindings) => manifest.trigger === "jenkins" && manifest.sourceKind === "real_scheduled_rollout"
  && receipt.sourceKind === "real_scheduled_rollout" && receipt.status === "completed"
  && manifest.candidateCommit === bindings.commit && manifest.candidateTree === bindings.tree
  && manifest.versionBundleSha256 === bindings.bundle && matchingJenkinsAuthority(manifest, receipt);
const scheduledRun = (run, artifacts, bindings) => {
  const manifest = artifacts?.manifests.get(run?.runId);
  const receipt = artifacts?.receipts.get(run?.runId);
  return fields(run, ["runId", "manifestSha256", "receiptSha256"]) && fields(manifest, JENKINS_MANIFEST_FIELDS)
    && fields(receipt, JENKINS_RECEIPT_FIELDS) && run.runId === manifest.runId && run.runId === receipt.runId
    && run.manifestSha256 === sha256(canonicalJson(manifest)) && run.receiptSha256 === sha256(canonicalJson(receipt))
    && validProtectedRun(manifest, receipt, bindings) && receipt.manifestSha256 === run.manifestSha256
    && validReceiptControls(receipt, artifacts.policy) && validRunTiming(manifest, receipt);
};
const rolloutDocument = (value, schema, expected, bindings, deps) => fields(value,
  ["schemaVersion", "candidateCommit", "candidateTree", "phase", "versionBundleSha256", ...expected])
  && deps.safe(value) && deps.candidate(value, bindings.commit, bindings.tree) && value.schemaVersion === `customer-defect-triage/${schema}/v1`
  && value.versionBundleSha256 === bindings.bundle;
const SCOPE_FIELDS = ("cohortIds sourceKind scheduledRuns mode sourcePolicyVersion rosterPolicyVersion "
  + "operatorPolicyVersion provider model projectKeys issueKeys").split(" ");
const rolloutScope = (scope, name, bindings, deps, artifacts) =>
  rolloutDocument(scope, "real-rollout-scope", SCOPE_FIELDS, bindings, deps) && scope.phase === name && runIds(scope.cohortIds)
  && scope.sourceKind === "real_scheduled_rollout" && scope.mode === (name === "shadow" ? "observe-only" : "mutation-and-delivery")
  && ["sourcePolicyVersion", "rosterPolicyVersion", "operatorPolicyVersion", "provider", "model"]
    .every((key) => typeof scope[key] === "string" && scope[key].length > 0)
  && exactProjects(scope.projectKeys) && runIds(scope.issueKeys) && Array.isArray(scope.scheduledRuns) && scope.scheduledRuns.length > 0
  && scope.sourcePolicyVersion === artifacts.policy.sourcePolicyVersion && scope.rosterPolicyVersion === artifacts.policy.rosterPolicyVersion
  && scope.operatorPolicyVersion === artifacts.policy.operatorPolicyVersion && scope.scheduledRuns.every((run) => scheduledRun(run, artifacts, bindings))
  && new Set(scope.scheduledRuns.map(({ runId }) => runId)).size === scope.scheduledRuns.length;
const rolloutPhase = (values, offset, name, bindings, deps, artifacts) => {
  const [scope, window, evidence, approval] = values.slice(offset, offset + 4);
  const sha = (position) => deps.hashText(bindings.group[position]);
  const priorApprovals = name === "shadow" ? [] : [bindings.sha(4)];
  const validWindow = rolloutDocument(window, "real-rollout-window", ["scopeSha256", "startAt", "endAt"], bindings, deps)
    && window.phase === name && window.scopeSha256 === sha(offset) && rfc3339(window.startAt) && rfc3339(window.endAt)
    && before(window.startAt, window.endAt) && scope.scheduledRuns.every(({ runId }) =>
      validRunTiming(artifacts.manifests.get(runId), artifacts.receipts.get(runId), window.startAt, window.endAt));
  const evidenceFields = ["scopeSha256", "windowSha256", "sourceKind", "scheduledRuns", "priorApprovalSha256s"];
  if (name === "canary") evidenceFields.push("rereadConfirmedMutationCount", "legacyNotifierOverlapCount", "deliveryArtifactSha256s");
  const validEvidence = rolloutDocument(evidence, "real-rollout-evidence", evidenceFields, bindings, deps)
    && evidence.phase === name && evidence.scopeSha256 === sha(offset) && evidence.windowSha256 === sha(offset + 1)
    && evidence.sourceKind === "real_scheduled_rollout" && same(evidence.scheduledRuns, scope.scheduledRuns)
    && same(evidence.priorApprovalSha256s, priorApprovals) && (name !== "canary" || evidence.rereadConfirmedMutationCount > 0
      && evidence.legacyNotifierOverlapCount === 0 && same(evidence.deliveryArtifactSha256s, [9, 10, 11, 12, 13].map(sha)));
  const approvalFields = ["evidenceSha256", "approvedBy", "approvalScope", "priorApprovalSha256s", "priorEvidenceSha256s"];
  return rolloutScope(scope, name, bindings, deps, artifacts) && validWindow && validEvidence
    && rolloutDocument(approval, "real-rollout-approval", approvalFields, bindings, deps)
    && approval.phase === name && approval.approvalScope === `real-rollout-${name}`
    && approval.evidenceSha256 === sha(offset + 2) && approval.approvedBy === PRODUCTION_APPROVER
    && same(approval.priorApprovalSha256s, priorApprovals) && same(approval.priorEvidenceSha256s, name === "shadow" ? [] : [bindings.sha(3)]);
};
const deliveryReceipt = (values, position, kind, bindings, deps, artifacts) => {
  const receipt = values[position];
  const delivery = artifacts?.receipts.get("canary-delivery")?.deliveries?.find((item) => item.receiptId === receipt?.receiptId);
  const inclusion = artifacts?.receipts.get("canary-delivery")?.inclusions?.find((item) => item.receiptId === receipt?.receiptId);
  const receiptFields = "deliveryKind deliveryReceipt receiptId deliverySha256 payloadSha256 inclusionSha256 legacyNotifierOverlapCount".split(" ");
  return rolloutDocument(receipt, "real-rollout-delivery-receipt", receiptFields, bindings, deps)
    && receipt.deliveryKind === kind && receipt.deliveryReceipt === true && typeof receipt.receiptId === "string"
    && receipt.receiptId.length > 0 && hash(receipt.deliverySha256) && receipt.legacyNotifierOverlapCount === 0
    && fields(delivery, "schemaVersion deliveryKind receiptId delivered payloadSha256".split(" "))
    && fields(inclusion, "schemaVersion deliveryKind receiptId included deliverySha256".split(" "))
    && receipt.deliverySha256 === sha256(canonicalJson(delivery)) && receipt.payloadSha256 === bindings.sha(12)
    && receipt.inclusionSha256 === sha256(canonicalJson(inclusion))
    && delivery.schemaVersion === "customer-defect-triage/channel-delivery-evidence/v1" && delivery.deliveryKind === kind
    && delivery.receiptId === receipt.receiptId && delivery.delivered === true && delivery.payloadSha256 === bindings.sha(12)
    && inclusion.schemaVersion === "customer-defect-triage/channel-inclusion-evidence/v1" && inclusion.deliveryKind === kind
    && inclusion.receiptId === receipt.receiptId && inclusion.included === true && inclusion.deliverySha256 === receipt.deliverySha256;
};
const inclusionReconciliation = (value, values, bindings, deps, artifacts) => {
  const positions = [9, 10, 11];
  const inclusions = artifacts?.receipts.get("canary-delivery")?.inclusions ?? [];
  const receiptIds = positions.map((position) => values[position]?.receiptId);
  const hashes = positions.map((position) => values[position]?.inclusionSha256);
  return rolloutDocument(value, "inclusion-reconciliation", ["deliveryReceiptSha256s", "inclusionSha256s"], bindings, deps)
    && value.phase === "canary" && same(value.deliveryReceiptSha256s, positions.map(bindings.sha))
    && same(value.inclusionSha256s, hashes) && runIds(receiptIds) && inclusions.length === 3
    && exactValues(inclusions.map(({ receiptId }) => receiptId), receiptIds) && exactValues(inclusions.map((item) => sha256(canonicalJson(item))), hashes);
};
const exactProtectedRunSet = (artifacts, values) => exactValues([...artifacts.manifests.keys()],
  [...values[1].scheduledRuns, ...values[5].scheduledRuns, { runId: "canary-delivery" }].map(({ runId }) => runId));
const canaryDeliveryRun = (artifacts, window, bindings) => {
  const receipt = artifacts?.receipts.get("canary-delivery");
  const manifest = artifacts?.manifests.get("canary-delivery");
  const policy = artifacts?.policy;
  return fields(manifest, JENKINS_MANIFEST_FIELDS) && fields(receipt, [...JENKINS_RECEIPT_FIELDS, "deliveries", "inclusions"])
    && receipt.runId === "canary-delivery" && receipt.manifestSha256 === sha256(canonicalJson(manifest))
    && validProtectedRun(manifest, receipt, bindings) && validRunTiming(manifest, receipt, window?.startAt, window?.endAt)
    && validReceiptControls(receipt, policy) && Array.isArray(receipt.deliveries) && Array.isArray(receipt.inclusions)
    && receipt.deliveries.length === 3 && receipt.inclusions.length === 3;
};
const rolloutVerification = (value, bindings, deps) => fields(value, [
  ..."schemaVersion candidateCommit candidateTree versionBundleSha256 shadowApprovalSha256 canaryApprovalSha256 rollbackApprovalSha256".split(" "),
  ..."cutoverApprovalSha256 deliveryArtifactSha256s status residualFindingCount nextStage cutoverBlockerClosure cutoverBlockerClosureSha256".split(" "),
]) && deps.safe(value) && deps.candidate(value, bindings.commit, bindings.tree)
  && value.schemaVersion === "customer-defect-triage/real-rollout-verification/v1" && value.versionBundleSha256 === bindings.bundle
  && value.shadowApprovalSha256 === bindings.sha(4) && value.canaryApprovalSha256 === bindings.sha(8)
  && value.rollbackApprovalSha256 === bindings.sha(15) && value.cutoverApprovalSha256 === bindings.sha(16)
  && same(value.deliveryArtifactSha256s, [9, 10, 11, 12, 13].map(bindings.sha)) && value.status === "green"
  && value.residualFindingCount === 0 && value.nextStage === null && cutoverClosure(value.cutoverBlockerClosure)
  && value.cutoverBlockerClosureSha256 === sha256(canonicalJson(value.cutoverBlockerClosure));
const PRESERVED_FIELDS = ("journalsPreserved outboxesPreserved receiptsPreserved cursorsPreserved reconciliationPreserved "
  + "retentionHoldsPreserved auditAccessPreserved lastKnownGoodPreserved").split(" ");
const rollbackReceipt = (value, bindings, deps) => rolloutDocument(value, "real-rollback-rehearsal-receipt",
  ["canaryEvidenceSha256", "status", ...PRESERVED_FIELDS], bindings, deps)
  && value.canaryEvidenceSha256 === bindings.sha(7) && value.status === "green" && PRESERVED_FIELDS.every((name) => value[name] === true);
const rollbackApproval = (value, bindings, deps) => rolloutDocument(value,
  "real-rollout-approval", ["evidenceSha256", "approvedBy", "approvalScope", "priorApprovalSha256s", "priorEvidenceSha256s"], bindings, deps)
  && value.phase === "rollback-rehearsal" && value.approvalScope === "real-rollout-rollback-rehearsal"
  && value.evidenceSha256 === bindings.sha(14) && value.approvedBy === PRODUCTION_APPROVER
  && same(value.priorApprovalSha256s, [bindings.sha(4), bindings.sha(8)]) && same(value.priorEvidenceSha256s, [bindings.sha(3), bindings.sha(7)]);
const cutoverApproval = (value, bindings, deps) => rolloutDocument(value, "real-cutover-approval", FINAL_CUTOVER_FIELDS, bindings, deps)
  && value.phase === "cutover" && value.approvalScope === "real-rollout-cutover" && value.shadowApprovalSha256 === bindings.sha(4)
  && value.canaryApprovalSha256 === bindings.sha(8) && value.rollbackApprovalSha256 === bindings.sha(15)
  && value.approvedBy === PRODUCTION_APPROVER && same(value.priorApprovalSha256s, [bindings.sha(4), bindings.sha(8), bindings.sha(15)])
  && same(value.priorEvidenceSha256s, [bindings.sha(3), bindings.sha(7), bindings.sha(14)]) && cutoverClosure(value.cutoverBlockerClosure)
  && value.cutoverBlockerClosureSha256 === sha256(canonicalJson(value.cutoverBlockerClosure));
export const validateStage7Rollout = (bytes, commit, tree, index, group, deps) => {
  if (index === 0) return deps.namedReview(bytes, commit, tree, "# Real Rollout Dossier", ["## Shadow", "## Canary", "## Rollback rehearsal", "## Cutover"]);
  if (index === 12) return deps.namedReview(bytes, commit, tree, "# Canary Delivery Payloads", ["## Teams hourly", "## Teams daily", "## Feishu daily"]);
  if (group.length !== 21) return false;
  const values = group.map((item, position) => position === 0 || position === 12 ? null : deps.parse(item));
  const bindings = { commit, tree, group, bundle: values[1]?.versionBundleSha256, sha: (position) => deps.hashText(group[position]) };
  const artifacts = protectedRuns(values[18], values[19], values[20], bindings, deps);
  const receiptIds = [9, 10, 11, 13].map((position) => values[position]?.receiptId);
  return Boolean(artifacts && hash(bindings.bundle) && rolloutPhase(values, 1, "shadow", bindings, deps, artifacts)
    && rolloutPhase(values, 5, "canary", bindings, deps, artifacts) && notAfter(values[2].endAt, values[6].startAt)
    && values[5].cohortIds.every((id) => values[1].cohortIds.includes(id))
    && values[5].cohortIds.length < values[1].cohortIds.length && exactProtectedRunSet(artifacts, values)
    && deliveryReceipt(values, 9, "teams-hourly", bindings, deps, artifacts) && deliveryReceipt(values, 10, "teams-daily", bindings, deps, artifacts)
    && deliveryReceipt(values, 11, "feishu-daily", bindings, deps, artifacts) && inclusionReconciliation(values[13], values, bindings, deps, artifacts)
    && new Set(receiptIds.slice(0, 3)).size === 3 && canaryDeliveryRun(artifacts, values[6], bindings)
    && same(values[1].projectKeys, values[5].projectKeys) && same(values[1].sourcePolicyVersion, values[5].sourcePolicyVersion)
    && same(values[1].rosterPolicyVersion, values[5].rosterPolicyVersion) && same(values[1].operatorPolicyVersion, values[5].operatorPolicyVersion)
    && same(values[1].provider, values[5].provider) && same(values[1].model, values[5].model)
    && values[5].issueKeys.every((key) => values[1].issueKeys.includes(key))
    && rollbackReceipt(values[14], bindings, deps) && rollbackApproval(values[15], bindings, deps) && cutoverApproval(values[16], bindings, deps)
    && rolloutVerification(values[17], bindings, deps) && same(values[17].cutoverBlockerClosure, values[16].cutoverBlockerClosure));
};
