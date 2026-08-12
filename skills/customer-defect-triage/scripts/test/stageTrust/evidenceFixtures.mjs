import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { expect } from "vitest";
import { text } from "../../lib/stageTrust/contract.mjs";
import { canonicalJson } from "../../lib/canonical-json.mjs";
import { sha256 } from "../../lib/sha256.mjs";
const gateRoot = (home, stage) => join(home, "output/customer-defect-triage/gates", `stage-${stage}`);
const result = (commit, tree, extra = {}) => ({ schemaVersion: "customer-defect-triage/gate-result/v1", status: "green", candidateCommit: commit,
  candidateTree: tree, residualFindingCount: 0, metrics: {}, ...extra });
const review = (commit, tree) => `candidateCommit: ${commit}\ncandidateTree: ${tree}\nstatus: green\n`;
const chronologicalFixture = (commit, tree, index) => {
  const header = (title) => `# ${title}\nschemaVersion: customer-defect-triage/stage-2-eyeball-review/v2\ncandidateCommit: ${commit}\ncandidateTree: ${tree}\nstatus: green\n`;
  if (index === 1) return `${header("Comment Author Provenance")}acceptedFactCount: 16\nacceptedFacts:\n${Array.from({ length: 16 }, (_, item) => `- commentId: comment-${item}\n  authorKind: human\n  sourceKind: jira_comment\n  createdAt: 2026-08-10T00:${String(item).padStart(2, "0")}:00.000Z`).join("\n")}\n`;
  const issues = ["BCDA-10880", "BCDA-10891", "BCFR-5851", "BCDA-10742", "BCDA-10700", "BCDA-10877"];
  const observations = issues.map((issueKey, item) => `- issueKey: ${issueKey}\n  reproductionState: confirmed\n  informationState: ready\n  observations:\n  - createdAt: 2026-08-10T00:${String(item).padStart(2, "0")}:00.000Z\n    evidenceId: evidence-${item}\n    authorKind: ${item === 1 ? "automation" : "human"}\n    sourceKind: ${item > 3 ? "jira_description" : "jira_comment"}\n    environment: customer\n    outcome: confirmed\n    confidence: 0.9`).join("\n");
  return `${header("Stage 2 Chronological Evidence")}issueCount: 6\nchronologicalObservationCount: 6\nexpectedHumanObservationCount: 5\npreservedHumanObservationCount: 5\nlostHumanObservationCount: 0\nissues:\n${observations}\n`;
};
const TEST_FILES = Object.freeze({
  "stage2-a1-tests": ["stage-promotion-seal.test.mjs", "stageTrust/trust.test.mjs", "stageTrust/gateCapsule.test.mjs"],
  "stage2-a2-tests": ["skills/customer-defect-triage/scripts/test/author-kind.test.mjs", "skills/customer-defect-triage/scripts/test/comment-author-facts.test.mjs"],
  "stage2-a2-tests-and-body-free-facts": ["skills/customer-defect-triage/scripts/test/author-kind.test.mjs", "skills/customer-defect-triage/scripts/test/comment-author-facts.test.mjs"],
  "stage2-a3-tests": ["skills/customer-defect-triage/scripts/test/observation-spawn.test.mjs", "skills/customer-defect-triage/scripts/test/observation-schema.test.mjs", "skills/customer-defect-triage/scripts/test/observation-resume.test.mjs", "skills/customer-defect-triage/scripts/test/triage-reducer.test.mjs"],
  "stage3-lifecycle-tests": ["lifecycle-generation.test.mjs", "meaningful-progress.test.mjs"],
  "stage3-summary-tests": ["triage-summaries.test.mjs"], "stage3-recent-tests": ["recent-assignment.test.mjs"],
  "stage3-outbox-tests": ["notification-delta.test.mjs", "notification-outbox.test.mjs"],
  "stage4-owner-tests": ["roster-policy.test.mjs", "processed-by.test.mjs", "owner-adjudication.test.mjs"],
  "stage4-owner-evaluation": ["roster-policy.test.mjs", "processed-by.test.mjs", "owner-adjudication.test.mjs"],
  "stage4-ranking-tests": ["eligible-ranking.test.mjs", "proposal-decision.test.mjs"],
  "stage4-ranking": ["eligible-ranking.test.mjs", "proposal-decision.test.mjs"], "stage5-a1-tests": ["closed-record.test.mjs", "closed-inventory.test.mjs"],
  "stage5-a2-tests": ["knowledge-readiness.test.mjs"],
  "stage5-a3-tests": ["knowledge-sync.test.mjs", "customerDefectRecordValidator.test.mjs", "rawCollector.test.mjs"],
  "stage6-view-tests": ["triage-view-model.test.mjs", "summary-view-model.test.mjs", "journal-view-model.test.mjs"],
  "stage6-http-tests": ["http-server.test.mjs"], });
const knowledgeIngestTests = ["customerDefectRecordValidator.test.mjs", "rawCollector.test.mjs"];
const suitePath = (name, root) => {
  if (name.startsWith("skills/")) return `${root}/${name}`;
  if (name.includes("/")) return `${root}/skills/customer-defect-triage/scripts/test/${name}`;
  const owner = knowledgeIngestTests.includes(name) ? "strategy-knowledge/scripts/test/ingest" : "customer-defect-triage/scripts/test";
  return `${root}/skills/${owner}/${name}`;
};
const passingSuite = (name, root) => ({ name: suitePath(name, root), assertionResults: [{ ancestorTitles: ["stage-trust"],
  fullName: `stage-trust ${name}`, status: "passed", title: name }], status: "passed" });
export const vitestReport = (profile = "closed", repositoryRoot = "/qa") => {
  const names = TEST_FILES[profile] ?? [profile];
  const count = names.length;
  return { success: true, numFailedTests: 0, numFailedTestSuites: 0, numPassedTests: count, numTotalTests: count, numPassedTestSuites: count,
    numTotalTestSuites: count, numPendingTestSuites: 0, numPendingTests: 0, numTodoTests: 0, testResults: names.map((name) => passingSuite(name,
    repositoryRoot)) };
};
export const playwrightReport = () => vitestReport("playwright");
const fact = (index, revision) => ({ schemaVersion: "customer-defect-triage/comment-author-fact/v1", issueKey: "BCDA-10700", lifecycleGeneration: 1,
  commentId: `comment-${index}`, commentCreatedAt: revision, commentUpdatedAt: revision, sourceKind: "jira_comment",
  authorAccountId: `account-${index}`, authorAccountType: "atlassian", identityStatus: "present", authorKind: "human", sourceRevision: revision,
  sourcePolicyVersion: "customer-defect-source-v2", redactionProfileVersion: "customer-defect-redaction-v2", asOfCutoff: "2026-08-11T00:00:00.000Z",
  derivationReason: "comment_author_observed" });
const promptInputForFacts = (facts) => ({ issueKey: facts[0].issueKey,
  evidence: facts.filter(({ commentId }) => commentId === "comment-1").map((item) => ({ evidenceId: item.commentId, authorKind: item.authorKind,
  sourceKind: item.sourceKind, createdAt: item.commentCreatedAt, environment: "customer", excerpt: "Reproduced in the customer environment." })) });
const recordForFacts = (facts) => {
  const first = facts[0];
  const comments = facts.map((item) => ({ id: item.commentId, created: item.commentCreatedAt, updated: item.commentUpdatedAt,
    author: { accountId: item.authorAccountId, accountType: item.authorAccountType } }));
  const unsigned = { schemaVersion: "customer-defect-triage/source-record/v2", issueKey: first.issueKey, sourceRevision: first.sourceRevision,
    sourcePolicyVersion: first.sourcePolicyVersion, redactionProfileVersion: first.redactionProfileVersion,
    fields: { sanitizedObservationEvidence: promptInputForFacts(facts) }, comments, changelog: [] };
  return { ...unsigned, checksum: sha256(canonicalJson(unsigned)) };
};
export const factArtifact = (commit, tree, sourceHash, revision = "2026-08-10T00:00:00.000Z", cutoff = "2026-08-11T00:00:00.000Z") => {
  const facts = Array.from({ length: 16 }, (_, index) => ({ ...fact(index, revision), asOfCutoff: cutoff })).toSorted((left, right) => left.commentId.localeCompare(right.commentId));
  const source = recordForFacts(facts);
  return text({ schemaVersion: "customer-defect-triage/comment-author-facts/v1", candidateCommit: commit, candidateTree: tree,
    stage1SourceManifestSha256: sourceHash, sanitizedObservationEvidenceSha256: sha256(canonicalJson(promptInputForFacts(facts))),
    stage1SourceRecordSha256: sha256(text(source)), stage1SourceRevisionSha256: sha256(revision), expectedFactCount: 16, renderedFactCount: 16,
    acceptance: { issueKey: "BCDA-10700", acceptedCommentIds: facts.map(({ commentId }) => commentId), acceptedFactCount: 16 }, facts });
};
export const sourceRecordForFacts = (bytes) => recordForFacts(JSON.parse(bytes).facts);
export const fullInventoryArtifact = (commit, tree, factsBytes, reconciliationSha256 = "f".repeat(64)) => {
  const facts = JSON.parse(factsBytes).facts;
  const source = recordForFacts(facts);
  const comments = facts.map(({ issueKey, lifecycleGeneration, commentId, commentCreatedAt, authorAccountId, authorAccountType, sourceRevision,
    sourcePolicyVersion, redactionProfileVersion, asOfCutoff }) => ({ issueKey, lifecycleGeneration, commentId, commentCreatedAt, authorAccountId,
    authorAccountType, sourceRevision, sourcePolicyVersion, redactionProfileVersion, asOfCutoff }));
  return text({ schemaVersion: "customer-defect-triage/full-comment-inventory/v1", candidateCommit: commit, candidateTree: tree,
    stage1ReconciliationSha256: reconciliationSha256, projects: ["BCDA", "BCED", "BCFR", "BCIN", "BCVE"], issueCount: 1,
    commentCount: comments.length, sources: [{ issueKey: "BCDA-10700", commentCount: comments.length, sourceRecordSha256: sha256(text(source)),
      sourceRevisionSha256: sha256(source.sourceRevision) }], comments });
};
const zeroes = (keys) => Object.fromEntries(keys.map((key) => [key, 0]));
const replay = { "stage3-replay": zeroes(["replayMismatchCount", "sharedWriterViolationCount", "staleFencePublishCount"]),
  "attempt-evidence": { completeAttemptEvidence: true, ...zeroes(["missingBindingCount", "inventedZeroCount", "crossStreamMismatchCount"]) },
  "golden-adjudication": { goldenMatchRate: 1, ...zeroes(["lostHumanObservationCount"]), expectedIssueCount: 6, matchedIssueCount: 6 } };
const stage4Cohesion = Object.freeze({ frozenEvaluationManifestSha256: "a".repeat(64), rosterApprovalSha256: "b".repeat(64),
  evaluationSha256: "c".repeat(64), proposalBundleSha256: "d".repeat(64), versionBundleSha256: "e".repeat(64) });
const isTest = (profile, index) => profile.includes("tests") || ["vitest-json", "playwright-json"].includes(profile) ||
  (profile === "vitest-and-body-free-facts" && index === 0) || (["stage4-owner-evaluation", "stage4-ranking"].includes(profile) && index === 0);
const reviewHeadings = Object.freeze({ "stage3-lifecycle-review": ["# Lifecycle Replay Review", "## Journal Traceability", "## High-water Marks"],
  "stage4-ground-truth-review": ["# Owner Ground Truth Review", "# Processing Evidence Review", "## Approved roster", "## Frozen evaluation"],
  "stage4-proposal-review": ["# Proposal Evaluation Review", "0.90", "0.85", "## Cohort isolation"],
  "stage5-ready-review": ["# Ready Knowledge Summary", "# Ready Knowledge Draft", "rootCause:", "evidence:", "readiness: ready",
  "status: draft-only"], "stage5-incomplete-reopened-review": ["# Incomplete and Reopened Knowledge Summary", "incompleteReasons:", "reopened: true",
  "superseded: true"], "stage6-browser-review": ["# Browser Command Delivery Review", "## Playwright", "## Assignment evidence", "## Delivery receipts"] });
const reviewBytes = (profile, commit, tree, index) => {
  const headings = reviewHeadings[profile] ?? [];
  const groundTruth = index ? "# Owner Ground Truth Review" : "# Processing Evidence Review";
  const omitted = profile === "stage4-ground-truth-review" ? groundTruth : index ? "# Ready Knowledge Summary" : undefined;
  return [review(commit, tree), ...headings.filter((heading) => heading !== omitted)].join("\n");
};
const extras = {
  "stage4-owner-evaluation": { schemaVersion: "customer-defect-triage/real-owner-evaluation-verification/v1", ...zeroes(["rosterHashMismatchCount",
    "preApprovalFinalReductionCount", "unreviewedGenerationCount", "hashMismatchCount"]), realFiveProjectCorpus: true, candidateUniverseCount: 12,
    rosterApproved: true, corpusManifestSha256: "f".repeat(64), processorLedgerSha256: "0".repeat(64), adjudicationManifestSha256: "1".repeat(64) },
  "stage4-ranking": zeroes(["outOfRosterRankedIdCount", "nonRosterNonAbstentionCount", "overlapApplicableCount", "decisionReuseMismatchCount"]),
  "stage4-calibration": { ...zeroes(["crossCohortPoolCount"]), rawScoresPresentedAsProbabilities: false, acceptedConfidenceFloor: 0.9,
    acceptedLowerPrecisionBound: 0.85 },
  "stage4-metrics": { ...zeroes(["metricMismatchCount"]), zeroDenominatorRenderedNull: true, cohortFieldsComplete: true },
  "stage4-budget": { ...zeroes(["missingAttemptEvidenceCount", "budgetMismatchCount"]), backfillCountersIsolated: true },
  "stage6-operator": { ...zeroes(["approvalHashMismatchCount", "newCommandBypassCount", "sameCommandSubstitutionCount", "routineChannelNameCount"]),
    directoryApproved: true, directorySha256: "a".repeat(64), approvalSha256: "b".repeat(64) },
  "stage6-assignment-replay": { ...zeroes(["duplicateLogicalMovementCount", "duplicateCommentWriteCount", "staleFenceWriteCount",
    "unreconciledSuccessCount"]), commandJournalSha256: "c".repeat(64), reconciliationSha256: "d".repeat(64) },
  "stage6-delivery-replay": { ...zeroes(["duplicateLogicalDeliveryCount", "missingWeekendSummaryCount", "crossChannelReceiptLeakCount"]),
    deliveryOutboxSha256: "e".repeat(64), inclusionReconciliationSha256: "f".repeat(64) },
  "stage7-operations": { ...zeroes(["missedHourlyTriggerCount", "duplicateReservationCount", "resumeMismatchCount", "cursorLossCount"]),
    serveSupervisionPass: true, bindCheckPass: true },
  "stage7-delivery": { ...zeroes(["missingHourlyWindowCount", "missingDailyChannelSummaryCount", "duplicateLogicalDeliveryCount"]),
    weekendCarryForwardReconciled: true },
  "stage7-completeness": zeroes(["incompleteProjectionPublishCount", "notificationBeforeCompletenessCount", "lastKnownGoodReplacementCount",
    "incompleteHeadlineInclusionCount"]),
  "stage7-retention": { ...zeroes(["retentionPolicyMismatchCount", "unresolvedHoldDeletionCount", "deletedContentLeakCount",
    "diskPolicyShorteningCount"]), retentionHorizons: "90d/400d/24m" },
  "stage7-simulation": { ...zeroes(["approvalInputMismatchCount", "crossCohortInheritanceCount", "unsafeCutoverCount"]), sourceKind: "simulation",
    rollbackPreservesState: true },
};
const specialExtras = (profile, commit, tree) => (profile === "stage3-replay" ? { segmentHighWaterMarks: ["fixture"], projectionGeneration: "fixture",
  generationCount: 1 } : profile === "stage5-replay" ? { replayMismatchCount: 0, operationalRawDraftMismatchCount: 0,
  designContractSha256: "63d5aa41a19556ab0d88f61f1c225607c636b5957f7bf9a4d74b1bbb67cd589b", entrySealSha256: "a".repeat(64),
  entryAnchorCommit: commit, entryAnchorTree: tree } : {});
const specialResult = (profile, commit, tree) => result(commit, tree, { ...replay[profile], ...extras[profile], ...specialExtras(profile, commit,
  tree), ...(profile.startsWith("stage4-") ? stage4Cohesion : {}) });
const playwrightEvidence = () => ({ ...vitestReport("playwright"), outputDir: "output/playwright/customer-defect-triage",
  testFile: "skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs", captures: ["triage-desktop.png",
  "triage-medium.png", "triage-mobile.png", "summary.png", "needs-human-review.png", "assignment-pending.png", "stale-revision.png",
  "assignment-confirmed.png", "corrected-proposal.png", "no-proposal.png", "processed-non-triage.png"], seriousAccessibilityFindingCount: 0,
  criticalAccessibilityFindingCount: 0 });
const operatorApproval = (commit, tree) => ({ schemaVersion: "customer-defect-triage/operator-directory-approval/v1", candidateCommit: commit,
  candidateTree: tree, approvedBy: "fixture-reviewer", directorySha256: "a".repeat(64), approvalSha256: "b".repeat(64) });
export const evidenceBytes = (profile, commit, tree, index = 0, repositoryRoot = "/qa") => {
  if (isTest(profile, index)) return text(vitestReport(profile, repositoryRoot));
  if (profile === "chronological-review") return chronologicalFixture(commit, tree, index);
  if (reviewHeadings[profile]) return reviewBytes(profile, commit, tree, index);
  if (profile === "stage5-replay" && index === 1) return review(commit, tree);
  if (profile === "stage6-playwright") return text(playwrightEvidence());
  return text(profile === "stage6-operator-approval" ? operatorApproval(commit, tree) : specialResult(profile, commit, tree));
};
const run = (launcher, cwd, env, args) => spawnSync(process.execPath, [launcher, ...args], { cwd, env, encoding: "utf8", timeout: 40_000 });
export const production = (launcher, cwd, env, args) => {
  const output = run(launcher, cwd, env, args);
  expect(output.status, `${args.join(" ")}: ${output.stderr}`).toBe(0);
  return output.stdout;
};
export const stageGateArgs = (stage, contract, transition, home) => ["write-gate", "--stage", String(stage), ...(stage === 5 ? [] : ["--automated",
  contract.automated.join(","), "--eyeball", contract.eyeball.join(",")]), "--approved-by", "xuyin", ...(stage === 2 ? ["--real-evidence",
  join(gateRoot(home, 2), "real/E2/verification.json"), "--real-approval", join(gateRoot(home, 2), "real/E2/approval.json"), "--transition-seal",
  join(transition, "seal.json")] : [])];
export const rebindStage4 = (groups) => {
  const roster = JSON.parse(groups.E1[4]);
  const adjudication = JSON.parse(groups.E1[5]);
  const frozen = JSON.parse(groups.E1[6]);
  const corpusManifestSha256 = sha256(groups.E1[2]);
  const processorLedgerSha256 = sha256(groups.E1[3]);
  groups.E1[4] = JSON.stringify({ ...roster, corpusManifestSha256, processorLedgerSha256 });
  groups.E1[5] = JSON.stringify({ ...adjudication, corpusManifestSha256, processorLedgerSha256, rosterApprovalSha256: sha256(groups.E1[4]) });
  groups.E1[6] = JSON.stringify({ ...frozen, corpusManifestSha256, processorLedgerSha256,
    rosterApprovalSha256: sha256(groups.E1[4]), adjudicationManifestSha256: sha256(groups.E1[5]) });
  const names = "corpusManifestSha256 processorLedgerSha256 rosterApprovalSha256 adjudicationManifestSha256 frozenEvaluationManifestSha256".split(" ");
  const hashes = groups.E1.slice(2, 7).map(sha256);
  groups.A1[1] = JSON.stringify({ ...JSON.parse(groups.A1[1]), ...Object.fromEntries(names.map((name, index) => [name, hashes[index]])) });
  for (const id of ["A2", "A3", "A4", "A5"]) {
    const index = id === "A2" ? 1 : 0;
    groups[id][index] = JSON.stringify({ ...JSON.parse(groups[id][index]), frozenEvaluationManifestSha256: hashes[4] });
  }
};
export const invalidStage4Groups = (fixture) => {
  const replacement = [[2, { projects: ["BCDA"], candidates: [] }], [3, { issueKey: "BCDA-10700", body: "raw customer text" }],
    [4, { approvedBy: "other", approvedAt: "2026-08-02T00:00:00Z", candidates: [] }], [5, { reductionAt: "2026-08-01T00:00:00Z", records: [] }]];
  const changed = [["processedBy", ["qe-2"]], ["evidenceIds", ["other-evidence"]], ["selectedAccountId", "qe-99"], ["precedence", "roster"],
    ["disposition", "abstained"], ["rosterPolicyVersion", "other-roster"]];
  const replacements = replacement.map(([index, value]) => ({ ...fixture, E1: fixture.E1.map((bytes, key) => key === index ? JSON.stringify(value) : bytes) }));
  const changes = changed.map(([key, value]) => {
    const groups = structuredClone(fixture);
    const adjudication = JSON.parse(groups.E1[5]);
    groups.E1[5] = JSON.stringify({ ...adjudication, records: adjudication.records.map((record) => ({ ...record, [key]: value })) });
    rebindStage4(groups);
    return groups;
  });
  const forged = structuredClone(fixture);
  const ledger = forged.E1[3].split("\n").map(JSON.parse);
  ledger[0] = { ...ledger[0], observedAt: "2026-08-01T00:00:00Z", sourcePolicyVersion: "forged-source" };
  forged.E1[3] = ledger.map(JSON.stringify).join("\n");
  const adjudication = JSON.parse(forged.E1[5]);
  adjudication.records[0] = { ...adjudication.records[0], observedAt: ledger[0].observedAt };
  forged.E1[5] = JSON.stringify(adjudication);
  rebindStage4(forged);
  return [...replacements, ...changes, forged];
};
export const recordingRead = (reads, bytes = "{}") => async (_root, path) => {
  reads.push(path);
  return bytes;
};
