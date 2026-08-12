import { sha256 } from "../sha256.mjs";
import { PRODUCTION_APPROVER, hash, oid } from "./contract.mjs";
import { before, bodyFree, exactProjects, exactValues, fields, generationId, jiraTimestamp, linked, notAfter, parse, rfc3339,
  runIds, same, validCandidate } from "./observation.mjs";
export const OWNER_UNIVERSE = Object.freeze("yaolli xuyin pchen sxiong lizhu shuanwang xuezhang bxu yatong yihu miyan bizhu".split(" "));
export const reviewEvidenceBinds = (groups, hashes) => [...(groups.E1?.slice(0, 2) ?? []), ...(groups.E2 ?? [])]
  .every((bytes) => typeof bytes === "string" && hashes.every((value) => bytes.includes(value)));
const validRosterCandidate = (candidate) => fields(candidate, [
  "candidateName", "accountId", "mappingEvidenceSha256", "mappingCaveat", "eligible", "managerRestriction", "availabilityRestriction",
  "effectiveFrom", "effectiveUntil", "team", "domain",
]) && validCandidate(candidate, OWNER_UNIVERSE) && hash(candidate.mappingEvidenceSha256)
  && typeof candidate.mappingCaveat === "string" && typeof candidate.eligible === "boolean"
  && typeof candidate.team === "string" && typeof candidate.domain === "string"
  && rfc3339(candidate.effectiveFrom) && rfc3339(candidate.effectiveUntil)
  && before(candidate.effectiveFrom, candidate.effectiveUntil);
const commentIdentity = (record) => `${generationId(record)}:${record.commentId}`;
const authorState = (record) => {
  const resolved = [record.authorAccountId, record.authorAccountType].every(
    (value) => typeof value === "string" && value.length > 0,
  );
  const missing = record.authorAccountId === null && record.authorAccountType === null
    && ["missing", "redacted", "unavailable"].includes(record.authorMissingState);
  return resolved ? record.authorMissingState === null : missing;
};
const LEDGER_FIELDS = "schemaVersion candidateCommit candidateTree issueKey lifecycleGeneration commentId commentCreatedAt "
  .concat("authorAccountId authorAccountType authorMissingState evidenceSha256 sourceRevision sourcePolicyVersion ",
    "redactionProfileVersion asOfCutoff observedAt").split(" ");
const validLedger = (record) => fields(record, LEDGER_FIELDS)
  && record.schemaVersion === "customer-defect-triage/comment-processor-ledger/v1"
  && oid(record.candidateCommit) && oid(record.candidateTree)
  && typeof record.issueKey === "string" && Number.isInteger(record.lifecycleGeneration)
  && typeof record.commentId === "string" && rfc3339(record.commentCreatedAt)
  && authorState(record) && hash(record.evidenceSha256)
  && jiraTimestamp(record.sourceRevision) && [record.asOfCutoff, record.observedAt].every(rfc3339)
  && notAfter(record.sourceRevision, record.asOfCutoff) && notAfter(record.observedAt, record.asOfCutoff)
  && ["sourcePolicyVersion", "redactionProfileVersion"].every((key) => typeof record[key] === "string" && record[key].length > 0);
const ADJUDICATION_FIELDS = [
  ...LEDGER_FIELDS, "processedBy", "included", "reason", "reviewedBy", "currentAssignee",
  "selectedAccountId", "precedence", "disposition", "rosterPolicyVersion",
];
const validAdjudication = (record) => fields(record, ADJUDICATION_FIELDS)
  && validLedger(Object.fromEntries(LEDGER_FIELDS.map((name) => [name, record[name]])))
  && typeof record.included === "boolean" && typeof record.reason === "string"
  && record.reviewedBy === PRODUCTION_APPROVER && typeof record.precedence === "string"
  && typeof record.disposition === "string" && typeof record.rosterPolicyVersion === "string";
const eligibleAt = (accountId, record, roster) => accountId === null || roster.candidates.some(
  (candidate) => candidate.accountId === accountId && candidate.eligible && candidate.managerRestriction === "allow"
    && candidate.availabilityRestriction === "allow" && notAfter(candidate.effectiveFrom, record.commentCreatedAt)
    && before(record.commentCreatedAt, candidate.effectiveUntil),
);
const processedBy = (record, roster) => record.authorAccountId !== null
  && eligibleAt(record.authorAccountId, record, roster) ? [record.authorAccountId] : [];
const adjudicationMatchesLedger = (record, ledgerRecord, roster) => {
  const decided = record.disposition === "decided" && record.precedence === "command" && typeof record.currentAssignee === "string"
    && record.currentAssignee.length > 0 && typeof record.selectedAccountId === "string" && record.selectedAccountId.length > 0
    && record.selectedAccountId === record.currentAssignee
    && eligibleAt(record.selectedAccountId, record, roster);
  const abstained = record.disposition === "abstained" && record.precedence === "none"
    && record.selectedAccountId === null;
  return ledgerRecord && same(
    Object.fromEntries(LEDGER_FIELDS.map((name) => [name, record[name]])),
    ledgerRecord,
  ) && record.rosterPolicyVersion === roster.rosterPolicyVersion
    && same(record.processedBy, processedBy(record, roster))
    && eligibleAt(record.currentAssignee, record, roster)
    && eligibleAt(record.selectedAccountId, record, roster) && (decided || abstained);
};
const validCorpus = (corpus) => fields(corpus, [
  "candidateCommit", "candidateTree", "projects", "candidates", "jiraAsOf", "sourcePolicyVersion",
  "redactionProfileVersion", "generations",
]) && exactProjects(corpus.projects) && corpus.candidates.every((candidate) =>
  fields(candidate, ["candidateName", "accountId"]) && validCandidate(candidate, OWNER_UNIVERSE),
) && exactValues(corpus.candidates.map(({ candidateName }) => candidateName), OWNER_UNIVERSE)
  && rfc3339(corpus.jiraAsOf) && typeof corpus.sourcePolicyVersion === "string"
  && typeof corpus.redactionProfileVersion === "string" && Array.isArray(corpus.generations) && corpus.generations.every(validLedger);
const validRoster = (roster, corpus) => fields(roster, [
  "candidateCommit", "candidateTree", "corpusManifestSha256", "processorLedgerSha256", "approvedBy", "approvedAt",
  "rosterPolicyVersion", "registrySha256", "candidates", "eligibleAccountIds",
]) && roster.approvedBy === PRODUCTION_APPROVER && rfc3339(roster.approvedAt)
  && hash(roster.registrySha256) && typeof roster.rosterPolicyVersion === "string"
  && exactValues(roster.candidates.map(({ candidateName }) => candidateName), OWNER_UNIVERSE)
  && roster.candidates.every(validRosterCandidate)
  && exactValues(roster.eligibleAccountIds, roster.candidates.filter(({ eligible }) => eligible).map(({ accountId }) => accountId))
  && exactValues(corpus.candidates.map(({ accountId }) => accountId), roster.candidates.map(({ accountId }) => accountId));
const validAdjudicationManifest = (adjudication, corpus, ledger, roster) => fields(adjudication, [
  "candidateCommit", "candidateTree", "corpusManifestSha256", "processorLedgerSha256", "rosterApprovalSha256", "reductionAt",
  "records",
]) && rfc3339(adjudication.reductionAt) && notAfter(roster.approvedAt, adjudication.reductionAt)
  && Array.isArray(adjudication.records) && adjudication.records.every(validAdjudication)
  && exactValues(adjudication.records.map(commentIdentity), corpus.generations.map(commentIdentity))
  && adjudication.records.every((record) => record.asOfCutoff === corpus.jiraAsOf && adjudicationMatchesLedger(
    record, ledger.find((item) => commentIdentity(item) === commentIdentity(record)), roster,
  )) && adjudication.records.some((record) => record.issueKey === "BCDA-10700"
      && record.included && record.processedBy.length > 0 && record.disposition === "decided");
const validFrozenEvaluation = (frozen, corpus, roster, adjudication) => fields(frozen, [
  "candidateCommit", "candidateTree", "corpusManifestSha256", "processorLedgerSha256", "rosterApprovalSha256",
  "adjudicationManifestSha256", "evaluationSha256", "reviewers", "samplingMethod", "holdoutMethod",
  "leakageCheckPass", "datasetVersion", "contentSha256",
]) && exactValues(frozen.reviewers, [PRODUCTION_APPROVER])
  && ["evaluationSha256", "contentSha256"].every((key) => hash(frozen[key]))
  && typeof frozen.samplingMethod === "string" && typeof frozen.holdoutMethod === "string"
  && frozen.leakageCheckPass === true && typeof frozen.datasetVersion === "string"
  && [roster, adjudication, frozen].every((document) => document.candidateCommit === corpus.candidateCommit
    && document.candidateTree === corpus.candidateTree);
const FACT_FIELDS = "issueKey lifecycleGeneration commentId commentCreatedAt authorAccountId authorAccountType sourceRevision "
  .concat("sourcePolicyVersion redactionProfileVersion asOfCutoff").split(" ");
const factIdentity = (value) => `${value.issueKey}:${value.lifecycleGeneration}:${value.commentId}`;
const recordFact = (record) => Object.fromEntries(FACT_FIELDS.map((name) => [name, record[name]]));
const protectedInventory = (deps) => {
  const bound = deps.boundStage2Inventory;
  if (!bound || typeof bound.bytes !== "string" || !hash(bound.sha256)
    || (deps.hashText ?? sha256)(bound.bytes) !== bound.sha256) return null;
  const artifact = parse(bound.bytes);
  return artifact?.schemaVersion === "customer-defect-triage/full-comment-inventory/v1" && Array.isArray(artifact.comments)
    ? artifact.comments : null;
};
const completeInventoryCoverage = (corpus, ledger, adjudication, deps) => {
  const facts = protectedInventory(deps);
  const raw = corpus.generations;
  return Array.isArray(facts) && facts.length === raw.length && raw.length === ledger.length && raw.length === adjudication?.records?.length
    && exactValues(raw.map(factIdentity), facts.map(factIdentity))
    && raw.every((record) => same(recordFact(record), recordFact(facts.find((fact) => factIdentity(fact) === factIdentity(record)))));
};
const stage4Semantics = (corpus, ledger, roster, adjudication, frozen, deps) => validCorpus(corpus)
  && ledger.length > 0 && ledger.every((record) => bodyFree(record) && validLedger(record))
  && same(ledger, corpus.generations) && ledger.every((record) => record.candidateCommit
    === corpus.candidateCommit && record.candidateTree === corpus.candidateTree
    && record.asOfCutoff === corpus.jiraAsOf
    && record.sourcePolicyVersion === corpus.sourcePolicyVersion
    && record.redactionProfileVersion === corpus.redactionProfileVersion)
  && completeInventoryCoverage(corpus, ledger, adjudication, deps)
  && validRoster(roster, corpus) && validAdjudicationManifest(adjudication, corpus, ledger, roster)
  && validFrozenEvaluation(frozen, corpus, roster, adjudication);
export const validStage4Cohesion = (groups) => {
  const names = ["frozenEvaluationManifestSha256", "rosterApprovalSha256", "evaluationSha256", "proposalBundleSha256", "versionBundleSha256"];
  const values = Object.values(groups).flatMap((bytes) => bytes.map(parse).filter(Boolean));
  const hashes = Object.fromEntries(names.map((name) => [name, values.map((value) => value[name]).filter(hash)]));
  const cohorts = values.map((value) => Object.fromEntries(Object.entries(value).filter(
    ([key]) => /cohort(?:Ids?|Id)$/i.test(key),
  )));
  return names.every((name) => hashes[name].length > 0 && new Set(hashes[name]).size === 1)
    && (cohorts.length === 0 || cohorts.every((value) => same(value, cohorts[0])));
};
const validOwnerProfile = (bytes, commit, tree, index, deps) => index === 0
  ? deps.vitest(bytes, "stage4-owner-tests")
  : deps.checkedResult(bytes, commit, tree, "rosterHashMismatchCount preApprovalFinalReductionCount ".concat(
    "unreviewedGenerationCount hashMismatchCount").split(" "),
    (value) => value.schemaVersion === "customer-defect-triage/real-owner-evaluation-verification/v1"
    && value.realFiveProjectCorpus === true && value.candidateUniverseCount === 12 && value.rosterApproved === true
    && "corpusManifestSha256 processorLedgerSha256 rosterApprovalSha256 adjudicationManifestSha256 frozenEvaluationManifestSha256"
      .split(" ").every((key) => hash(value[key])));
const validRankingProfile = (bytes, commit, tree, index, deps) => index === 0
  ? deps.vitest(bytes, "stage4-ranking-tests")
  : deps.checkedResult(bytes, commit, tree, "outOfRosterRankedIdCount nonRosterNonAbstentionCount ".concat(
    "overlapApplicableCount decisionReuseMismatchCount").split(" "),
    (value) => "frozenEvaluationManifestSha256 rosterApprovalSha256 proposalBundleSha256"
      .split(" ").every((key) => hash(value[key])));
const validGroundProfile = (bytes, commit, tree, index, deps) => {
  const title = index ? "# Processing Evidence Review" : "# Owner Ground Truth Review";
  if (index < 2) return deps.namedReview(bytes, commit, tree, title, ["## Approved roster", "## Frozen evaluation"]);
  const rows = index === 3 ? bytes.trim().split("\n").map(deps.parse) : [deps.parse(bytes)];
  const schemas = "owner-corpus-manifest pre-roster-processor-evidence final-eligible-roster-approval ".concat(
    "owner-adjudication-manifest frozen-owner-evaluation-manifest").split(" ");
  return rows.length > 0 && rows.every((value) => Boolean(value) && deps.safe(value) && deps.candidate(value, commit, tree)
    && value.schemaVersion === `customer-defect-triage/${schemas[index - 2]}/v1`);
};
export const validateStage4Profile = (profile, bytes, commit, tree, index, deps) => {
  if (profile === "stage4-owner-evaluation") return validOwnerProfile(bytes, commit, tree, index, deps);
  if (profile === "stage4-ranking") return validRankingProfile(bytes, commit, tree, index, deps);
  if (profile === "stage4-calibration") return deps.checkedResult(bytes, commit, tree, ["crossCohortPoolCount"], (value) =>
    value.rawScoresPresentedAsProbabilities === false && value.acceptedConfidenceFloor >= 0.9
      && value.acceptedLowerPrecisionBound >= 0.85 && hash(value.frozenEvaluationManifestSha256));
  if (profile === "stage4-metrics") return deps.checkedResult(bytes, commit, tree, ["metricMismatchCount"],
    (value) => value.zeroDenominatorRenderedNull === true && value.cohortFieldsComplete === true && hash(value.evaluationSha256)
      && hash(value.frozenEvaluationManifestSha256));
  if (profile === "stage4-budget") return deps.checkedResult(bytes, commit, tree, ["missingAttemptEvidenceCount", "budgetMismatchCount"],
    (value) => value.backfillCountersIsolated === true && hash(value.versionBundleSha256)
      && hash(value.evaluationSha256) && hash(value.frozenEvaluationManifestSha256));
  if (profile === "stage4-ground-truth-review") return validGroundProfile(bytes, commit, tree, index, deps);
  return null;
};
export const validStage4Artifacts = (groups, deps, candidateCommit = null, candidateTree = null) => {
  const bytes = groups.E1?.slice(2) ?? [];
  if (bytes.length !== 5 || !groups.A1?.[1] || !bytes[1].trim().split("\n").every(parse)) return false;
  const [corpus, roster, adjudication, frozen] = [0, 2, 3, 4].map((index) => parse(bytes[index]));
  const ledger = bytes[1].trim().split("\n").map(parse);
  const names = "corpusManifestSha256 processorLedgerSha256 rosterApprovalSha256 adjudicationManifestSha256 frozenEvaluationManifestSha256".split(" ");
  const bindings = Object.fromEntries(names.map((name, index) => [name, (deps.hashText ?? sha256)(bytes[index])]));
  const verification = parse(groups.A1[1]);
  const candidateMatches = candidateCommit === null || corpus?.candidateCommit === candidateCommit && corpus?.candidateTree === candidateTree;
  if (!candidateMatches || !stage4Semantics(corpus, ledger, roster, adjudication, frozen, deps) || !linked(verification, bindings, names)
    || !reviewEvidenceBinds(groups, Object.values(bindings))) return false;
  if (!linked(roster, bindings, names.slice(0, 2)) || !linked(adjudication, bindings, names.slice(0, 3))
    || !linked(frozen, bindings, names.slice(0, 4))) return false;
  const results = [groups.A2?.[1], groups.A3?.[0], groups.A4?.[0], groups.A5?.[0]].map(parse);
  return results.every((value) => value?.frozenEvaluationManifestSha256 === bindings[names[4]])
    && results[0]?.rosterApprovalSha256 === bindings.rosterApprovalSha256 && frozen.evaluationSha256 === results[1]?.evaluationSha256
    && results.slice(1).every((value) => value.evaluationSha256 === frozen.evaluationSha256);
};
