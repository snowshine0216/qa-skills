import { canonicalJson } from "../canonical-json.mjs";
import { sha256 } from "../sha256.mjs";
import { PRODUCTION_APPROVER, gateRoot, hash, oid, stageContract, validateCanonicalGateResult } from "./contract.mjs";
import { STAGE_TRUST_TEST_FILES } from "./registry.mjs";
import { validateStage4Profile, validStage4Cohesion } from "./stage4.mjs";
import { validStage6Playwright } from "./stage6.mjs";
import { validateStage7Profile, validateStage7Rollout } from "./stage7.mjs";
import { rfc3339 } from "./observation.mjs";
import { validChronologicalReview } from "./chronological.mjs";
const same = (left, right) => canonicalJson(left) === canonicalJson(right);
const fields = (value, expected) => value && typeof value === "object" && !Array.isArray(value) && same(Object.keys(value).sort(), [...expected].sort());
const parse = (bytes) => { try { return JSON.parse(bytes); } catch { return null; } };
const forbidden = (value) => /\b(?:body|description|avatar|display[_\s-]*name|customer[_\s-]*identity)\b\s*[:=]/i.test(value)
  || /\b(?:authorization|cookie|api[_\s-]*key|token|password|secret|credential|session[_\s-]*ids?)\b\s*[:=]/i.test(value)
  || /\bbearer\s+\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:inc|sn)\d{5,}\b/i.test(value);
const unsafeKey = (key) => /(?:body|description|avatar|display|email|text|authorization|cookie|api[_\s-]*key|password|secret|credential|session)/i.test(key)
  || /(?:^|[_-])token(?:$|[_-])|token$/i.test(key);
const unsafe = (value) => typeof value === "string" ? forbidden(value) : Array.isArray(value) ? value.some(unsafe)
  : Boolean(value) && typeof value === "object" && Object.entries(value).some(([key, item]) => unsafeKey(key) || unsafe(item));
const candidate = (value, commit, tree) => value?.candidateCommit === commit && value.candidateTree === tree;
const passedSuite = (suite) => suite?.status === "passed" && Array.isArray(suite.assertionResults)
  && suite.assertionResults.length > 0 && suite.assertionResults.every((test) => test?.status === "passed"
    && typeof test.fullName === "string" && test.fullName.length > 0);
const rawTests = (value, repositoryRoot) => {
  const { testResults: _tests, ...report } = value ?? {};
  const suites = value.testResults;
  const passedTests = suites?.reduce((count, suite) => count + suite.assertionResults.length, 0);
  const assertionIds = suites?.flatMap(({ assertionResults }) => assertionResults.map(({ fullName }) => fullName));
  return typeof repositoryRoot === "string" && !unsafe(report) && !("candidateCommit" in value) && !("candidateTree" in value)
    && value.success === true && value.numFailedTests === 0 && value.numFailedTestSuites === 0
    && Number.isInteger(value.numPassedTests) && value.numPassedTests > 0 && value.numTotalTests === value.numPassedTests
    && Array.isArray(suites) && suites.length > 0 && suites.every(passedSuite)
    && suites.every(({ name }) => typeof name === "string" && name.startsWith(`${repositoryRoot}/skills/`))
    && value.numPendingTests === 0 && value.numPendingTestSuites === 0 && value.numTodoTests === 0 && value.numPassedTests === passedTests
    && new Set(assertionIds).size === assertionIds.length
    && Number.isInteger(value.numPassedTestSuites) && Number.isInteger(value.numTotalTestSuites)
    && value.numPassedTestSuites > 0 && value.numPassedTestSuites === value.numTotalTestSuites;
};
const suitePath = (name, repositoryRoot) => (typeof name === "string" && name.startsWith(`${repositoryRoot}/`) ? name.slice(repositoryRoot.length + 1) : null);
const vitest = (bytes, profile = null, repositoryRoot = null) => {
  const value = parse(bytes);
  const expected = profile ? STAGE_TRUST_TEST_FILES[profile] : null;
  const exactPaths = expected?.every((path) => path.startsWith("skills/"));
  const names = value?.testResults?.map((suite) => (exactPaths ? suitePath(suite.name, repositoryRoot) : suite.name.split("/").at(-1))).filter(Boolean) ?? [];
  return Boolean(value) && rawTests(value, repositoryRoot) && (!expected || same(names.sort(), [...expected].sort()));
};
const playwright = (bytes) => ((value) => Boolean(value?.suites?.length) && !unsafe(value))(parse(bytes));
const markdown = (bytes, commit, tree) => !forbidden(bytes) && bytes.includes(`candidateCommit: ${commit}`)
  && bytes.includes(`candidateTree: ${tree}`) && /status:\s*green\b/.test(bytes);
const result = (bytes, commit, tree) => {
  const value = parse(bytes);
  return Boolean(value) && !unsafe(value) && candidate(value, commit, tree) && value.status === "green"
    && value.residualFindingCount === 0 && typeof value.schemaVersion === "string" && value.schemaVersion.length > 0
    && value.metrics && typeof value.metrics === "object";
};
const zero = (value, names) => names.every((name) => value[name] === 0);
const checkedResult = (bytes, commit, tree, names, extra = () => true) => {
  const value = parse(bytes);
  return Boolean(value) && result(bytes, commit, tree) && zero(value, names) && extra(value);
};
const namedReview = (bytes, commit, tree, title, sections) => markdown(bytes, commit, tree) && [title, ...sections].every((part) => bytes.includes(part));
const FACT_KEYS = ("schemaVersion issueKey lifecycleGeneration commentId commentCreatedAt commentUpdatedAt sourceKind authorAccountId "
  + "authorAccountType identityStatus authorKind sourceRevision sourcePolicyVersion redactionProfileVersion asOfCutoff derivationReason").split(" ");
const FACT_DOCUMENT_FIELDS = ("schemaVersion candidateCommit candidateTree stage1SourceManifestSha256 stage1SourceRecordSha256 "
  + "stage1SourceRevisionSha256 sanitizedObservationEvidenceSha256 expectedFactCount renderedFactCount acceptance facts").split(" ");
const factSafe = (value) => Array.isArray(value) ? value.every(factSafe) : typeof value === "string" ? !forbidden(value)
  : !value || typeof value !== "object" || Object.entries(value).every(([key, item]) => !unsafeKey(key) && factSafe(item));
const factAcceptance = (value) => fields(value, ["issueKey", "acceptedCommentIds", "acceptedFactCount"])
  && value.issueKey === "BCDA-10700" && value.acceptedFactCount === 16 && Array.isArray(value.acceptedCommentIds)
  && value.acceptedCommentIds.length === 16 && new Set(value.acceptedCommentIds).size === 16
  && value.acceptedCommentIds.every((id) => typeof id === "string" && id.length > 0);
const validFact = (fact, revisionHash) => fields(fact, FACT_KEYS)
  && fact.schemaVersion === "customer-defect-triage/comment-author-fact/v1"
  && fact.sourceKind === "jira_comment" && sha256(fact.sourceRevision) === revisionHash && factSafe(fact);
const validFactSet = (value) => Array.isArray(value.facts) && value.facts.length === 16
  && new Set(value.facts.map(({ commentId }) => commentId)).size === 16
  && same(value.facts.map(({ commentId }) => commentId).sort(), [...value.acceptance.acceptedCommentIds].sort())
  && value.facts.every((fact) => validFact(fact, value.stage1SourceRevisionSha256));
const sourceRecordPath = (root) => `${gateRoot(root)}/stage-1/eyeball/E1/source-records/BCDA-10700.json`;
const sourceFact = (fact, source) => {
  const comment = source.comments?.find(({ id }) => id === fact.commentId);
  return source.issueKey === fact.issueKey && source.sourceRevision === fact.sourceRevision
    && source.sourcePolicyVersion === fact.sourcePolicyVersion && source.redactionProfileVersion === fact.redactionProfileVersion
    && comment?.created === fact.commentCreatedAt && comment.updated === fact.commentUpdatedAt
    && comment.author?.accountId === fact.authorAccountId && comment.author.accountType === fact.authorAccountType;
};
const sourceFacts = (value, source) => source && hash(value.stage1SourceRevisionSha256)
  && sha256(source.sourceRevision) === value.stage1SourceRevisionSha256 && value.facts.every((fact) => sourceFact(fact, source));
const validSource = (bytes, value, approvedHash) => {
  const source = parse(bytes);
  const expected = "schemaVersion issueKey sourceRevision sourcePolicyVersion redactionProfileVersion fields comments changelog checksum";
  if (!fields(source, expected.split(" "))) return null;
  const { checksum, ...unsigned } = source;
  const valid = source.schemaVersion === "customer-defect-triage/source-record/v2"
    && checksum === sha256(canonicalJson(unsigned)) && approvedHash === value.stage1SourceRecordSha256 && sha256(bytes) === approvedHash;
  return valid ? source : null;
};
const reconciliationFields = ["issueKey", "commentCount", "changelogCount", "assigneeAccountId", "assigneeDisplayName", "updated", "sourceRevision"];
const reconciliationRecord = (record) => fields(record, reconciliationFields)
  || fields(record, [...reconciliationFields, "sanitizedObservationEvidenceSha256"]);
const reconciliationJoins = (manifest, source) => manifest?.records?.some((record) => reconciliationRecord(record)
  && record.issueKey === source.issueKey && record.commentCount === source.comments?.length
  && record.commentCount === 16 && record.sourceRevision === source.sourceRevision);
const validFacts = (value, commit, tree) => fields(value, FACT_DOCUMENT_FIELDS)
  && value.schemaVersion === "customer-defect-triage/comment-author-facts/v1" && candidate(value, commit, tree)
  && "stage1SourceManifestSha256 stage1SourceRecordSha256 stage1SourceRevisionSha256 sanitizedObservationEvidenceSha256"
    .split(" ").every((key) => hash(value[key])) && value.expectedFactCount === 16
  && value.renderedFactCount === 16 && factAcceptance(value.acceptance) && validFactSet(value);
const profileResult = (names, extra) => (bytes, commit, tree) => checkedResult(bytes, commit, tree, names, extra);
const stage3Replay = profileResult("replayMismatchCount sharedWriterViolationCount staleFencePublishCount".split(" "),
  (value) => Array.isArray(value.segmentHighWaterMarks) && value.segmentHighWaterMarks.length > 0
    && Boolean(value.projectionGeneration) && value.generationCount > 0);
const stage5Replay = profileResult(["replayMismatchCount", "operationalRawDraftMismatchCount"],
  (value) => value.designContractSha256 === "63d5aa41a19556ab0d88f61f1c225607c636b5957f7bf9a4d74b1bbb67cd589b"
    && hash(value.entrySealSha256) && oid(value.entryAnchorCommit) && oid(value.entryAnchorTree));
const stage6Operator = profileResult("approvalHashMismatchCount newCommandBypassCount sameCommandSubstitutionCount routineChannelNameCount".split(" "),
  (value) => value.directoryApproved === true && hash(value.directorySha256) && hash(value.approvalSha256));
const stage6Assignment = profileResult("duplicateLogicalMovementCount duplicateCommentWriteCount staleFenceWriteCount unreconciledSuccessCount".split(" "),
  (value) => hash(value.commandJournalSha256) && hash(value.reconciliationSha256));
const stage6Delivery = profileResult(["duplicateLogicalDeliveryCount", "missingWeekendSummaryCount", "crossChannelReceiptLeakCount"],
  (value) => hash(value.deliveryOutboxSha256) && hash(value.inclusionReconciliationSha256));
export const greenEvidence = (value, commit, tree) => Boolean(value) && value.status === "green"
  && candidate(value, commit, tree) && value.residualFindingCount === 0 && !unsafe(value);
export const validStage1FactBinding = async (bytes, root, deps) => {
  const value = parse(bytes);
  const manifest = `${gateRoot(root)}/stage-1/eyeball/E1/reconciliation.json`;
  try {
    const read = deps.readStage1Source ?? deps.readBound;
    const paths = [manifest, sourceRecordPath(root)];
    const [manifestBytes, sourceBytes] = await Promise.all(paths.map((path) => read(root, path)));
    const manifestValue = parse(manifestBytes);
    const source = validSource(sourceBytes, value, deps.approvedStage1SourceRecordSha256);
    return Boolean(source) && deps.hashText(manifestBytes) === value?.stage1SourceManifestSha256
      && reconciliationJoins(manifestValue, source) && sourceFacts(value, source)
      && validFacts(value, value.candidateCommit, value.candidateTree);
  } catch { return false; }
};
const realOuterArtifact = (bytes, commit, tree, index) => {
  const value = parse(bytes);
  if (!value || unsafe(value) || !candidate(value, commit, tree)) return false;
  if (index === 0) return value.schemaVersion === "customer-defect-triage/real-outer-orchestrator-verification/v1"
    && value.status === "green" && value.sourceKind === "real_outer_orchestrator";
  return value.schemaVersion === "customer-defect-triage/real-outer-orchestrator-approval/v1"
    && value.approvalScope === "real-outer-orchestrator" && Boolean(value.approvedBy);
};
const stage4ProfileDeps = (repositoryRoot) => ({
  checkedResult, parse, safe: (value) => !unsafe(value), candidate, namedReview,
  vitest: (value, name) => vitest(value, name, repositoryRoot), });
const stage7RolloutDeps = { parse, candidate, namedReview, hashText: sha256, safe: (value) => !unsafe(value) };
const unique = (items) => Array.isArray(items) && items.length > 0 && new Set(items).size === items.length;
const validOperatorApproval = (bytes, commit, tree) => {
  const value = parse(bytes);
  const expected = ("schemaVersion candidateCommit candidateTree decision directoryPath directoryVersion directorySha256 "
    + "enabledAccountIds allowedRoles reviewedBy approvedAt").split(" ");
  return fields(value, expected) && !unsafe(value) && candidate(value, commit, tree) && value.decision === "approved"
    && value.schemaVersion === "customer-defect-triage/operator-directory-approval/v1"
    && value.directoryPath === "skills/customer-defect-triage/config/operator-directory.json"
    && typeof value.directoryVersion === "string" && value.directoryVersion.length > 0 && hash(value.directorySha256)
    && unique(value.enabledAccountIds) && unique(value.allowedRoles) && value.reviewedBy === PRODUCTION_APPROVER
    && rfc3339(value.approvedAt);
};
export const validEvidenceProfile = (profile, bytes, commit, tree, index, group = [], repositoryRoot = null) => {
  if (profile === "vitest-json") return vitest(bytes, null, repositoryRoot);
  if (profile === "playwright-json") return playwright(bytes);
  if (profile === "stage2-a2-tests-and-body-free-facts") return index === 0 ? vitest(bytes, "stage2-a2-tests", repositoryRoot)
    : index === 1 ? validFacts(parse(bytes), commit, tree)
      : index === 2 ? parse(bytes)?.schemaVersion === "customer-defect-triage/full-comment-inventory/v1" && !unsafe(parse(bytes))
        : parse(bytes)?.schemaVersion === "customer-defect-triage/sanitized-observation-evidence/v1" && candidate(parse(bytes), commit, tree);
  if (profile === "golden-adjudication") return checkedResult(bytes, commit, tree, [],
    (value) => value.goldenMatchRate === 1 && value.lostHumanObservationCount === 0
      && value.expectedIssueCount === 6 && value.matchedIssueCount === 6);
  if (profile === "attempt-evidence") return checkedResult(bytes, commit, tree,
    ["missingBindingCount", "inventedZeroCount", "crossStreamMismatchCount"],
    (value) => value.completeAttemptEvidence === true);
  if (profile === "real-outer-orchestrator") return realOuterArtifact(bytes, commit, tree, index);
  if (["real-outer-orchestrator-v2", "real-outer-orchestrator-v3"].includes(profile)) { const version = profile.slice(-2); return parse(bytes)?.schemaVersion === `customer-defect-triage/real-e2-${index === 0 ? "verification" : "approval"}/${version}`; }
  if (Object.hasOwn(STAGE_TRUST_TEST_FILES, profile)) return vitest(bytes, profile, repositoryRoot);
  const stage4 = validateStage4Profile(profile, bytes, commit, tree, index, stage4ProfileDeps(repositoryRoot));
  if (stage4 !== null) return stage4;
  if (profile === "stage5-replay") return index === 0 ? stage5Replay(bytes, commit, tree) : markdown(bytes, commit, tree);
  if (profile === "stage5-ready-review") return index === 0 ? namedReview(bytes, commit, tree, "# Ready Knowledge Summary", ["rootCause:", "evidence:", "readiness: ready"])
    : namedReview(bytes, commit, tree, "# Ready Knowledge Draft", ["status: draft-only"]);
  if (profile === "stage3-lifecycle-review") return namedReview(bytes, commit, tree, "# Lifecycle Replay Review", ["## Journal Traceability", "## High-water Marks"]);
  if (profile === "stage4-proposal-review") return namedReview(bytes, commit, tree, "# Proposal Evaluation Review", ["0.90", "0.85", "## Cohort isolation"]);
  if (profile === "stage5-incomplete-reopened-review") return namedReview(bytes, commit, tree,
    "# Incomplete and Reopened Knowledge Summary", ["incompleteReasons:", "reopened: true", "superseded: true"]);
  if (profile === "stage6-browser-review") return namedReview(bytes, commit, tree,
    "# Browser Command Delivery Review", ["## Playwright", "## Assignment evidence", "## Delivery receipts"]);
  if (profile === "stage6-operator-approval") return validOperatorApproval(bytes, commit, tree);
  if (profile === "stage6-playwright") return validStage6Playwright(bytes, commit, tree, index, group, (value) => !unsafe(value));
  if (profile === "stage3-replay") return stage3Replay(bytes, commit, tree);
  if (profile === "stage6-operator") return stage6Operator(bytes, commit, tree);
  if (profile === "stage6-assignment-replay") return stage6Assignment(bytes, commit, tree);
  if (profile === "stage6-delivery-replay") return stage6Delivery(bytes, commit, tree);
  if (profile === "chronological-review") return validChronologicalReview(bytes, commit, tree, index, (value) => markdown(value, commit, tree));
  const stage7 = validateStage7Profile(profile, bytes, commit, tree, { checkedResult });
  if (stage7 !== null) return stage7;
  if (profile === "stage7-rollout") return validateStage7Rollout(bytes, commit, tree, index, group, stage7RolloutDeps);
  return false;
};
