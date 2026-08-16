import { collectCommentAuthorFacts } from "../comment-author-facts.mjs";
import { canonicalJson } from "../canonical-json.mjs";
import { sha256 } from "../sha256.mjs";

const RECONCILIATION_SHA256 = "86bc7c5b561f85a8eeb2f42bfadbfd04c8af55c6d54643d313c91397adb7534d";
const SOURCE_SHA256 = "49768d58dd926f9f2dfa3115c0c13a05db6c8817ce29402128a8549c21dc2283";
const ISSUE_KEY = "BCDA-10700";
const CUTOFF = "2026-08-10T01:33:05.412Z";
const POLICY_PATH = "skills/customer-defect-triage/config/comment-author-policy.json";
const DEFAULT_SOURCE_ANCHORS = Object.freeze({ reconciliationSha256: RECONCILIATION_SHA256, sourceSha256: SOURCE_SHA256 });
const EVIDENCE_FIELDS = Object.freeze(["evidenceId", "authorKind", "sourceKind", "createdAt", "environment"]);
const DOCUMENT_FIELDS = Object.freeze(["schemaVersion", "issueKey", "sourceRevision", "cutoff", "candidateCommit", "candidateTree",
  "stage1ReconciliationSha256", "stage1SourceRecordSha256", "authorPolicyPath", "authorPolicyGitBlob", "authorPolicySha256",
  "a2FactsSha256", "a2InventorySha256", "acceptedEvidenceIds", "sanitizedEvidence", "promptInput", "promptHash", "allowedEvidenceFields"]);
const plainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const exactKeys = (value, keys) => plainObject(value) && Object.keys(value).length === keys.length && keys.every((key) => key in value);
const oid = (value) => /^[a-f0-9]{40}$/.test(value);
const hash = (value) => /^[a-f0-9]{64}$/.test(value);
const same = (left, right) => canonicalJson(left) === canonicalJson(right);
const parse = (bytes, error) => {
  try { return JSON.parse(bytes); } catch { throw new Error(error); }
};
const evidence = (fact) => ({ evidenceId: fact.commentId, authorKind: fact.authorKind, sourceKind: fact.sourceKind,
  createdAt: fact.commentCreatedAt, environment: "customer" });
const sourceRow = (reconciliation) => reconciliation.records?.find(({ issueKey }) => issueKey === ISSUE_KEY);
const validFacts = (value, source, policy, cutoff, candidateCommit, candidateTree) => {
  const expected = collectCommentAuthorFacts({ sourceRecord: source, lifecycleGeneration: 1, asOfCutoff: cutoff, policy });
  const fields = ["schemaVersion", "candidateCommit", "candidateTree", "stage1SourceManifestSha256", "stage1SourceRecordSha256",
    "stage1SourceRevisionSha256", "sanitizedObservationEvidenceSha256", "expectedFactCount", "renderedFactCount", "acceptance", "facts"];
  const legacyFields = ["schemaVersion", "candidateCommit", "candidateTree", "acceptance", "facts"];
  return (exactKeys(value, fields) || exactKeys(value, legacyFields))
    && value.schemaVersion === "customer-defect-triage/comment-author-facts/v1" && value.candidateCommit === candidateCommit
    && value.candidateTree === candidateTree && exactKeys(value.acceptance, ["issueKey", "acceptedCommentIds", "acceptedFactCount"])
    && value.acceptance.issueKey === ISSUE_KEY && same(value.facts, expected)
    && same(value.acceptance.acceptedCommentIds, expected.map(({ commentId }) => commentId))
    && value.acceptance.acceptedFactCount === expected.length ? expected : null;
};
const validInput = (input) => plainObject(input) && typeof input.reconciliationBytes === "string" && typeof input.sourceBytes === "string"
  && typeof input.policyBytes === "string" && input.policyPath === POLICY_PATH && input.cutoff === CUTOFF && oid(input.candidateCommit)
  && oid(input.candidateTree) && oid(input.authorPolicyGitBlob) && plainObject(input.a2Facts) && plainObject(input.a2Inventory);
const validInventory = (value, input, source, facts) => value.schemaVersion === "customer-defect-triage/full-comment-inventory/v1"
  && value.candidateCommit === input.candidateCommit && value.candidateTree === input.candidateTree
  && value.stage1ReconciliationSha256 === (input.sourceAnchors ?? DEFAULT_SOURCE_ANCHORS).reconciliationSha256
  && Array.isArray(value.sources) && Array.isArray(value.comments)
  && value.sources.some(({ issueKey, sourceRecordSha256 }) => issueKey === ISSUE_KEY && sourceRecordSha256 === sha256(input.sourceBytes))
  && facts.every(({ commentId }) => value.comments.some((comment) => comment.issueKey === source.issueKey && comment.commentId === commentId));
const boundInputs = (input) => {
  if (!validInput(input)) throw new Error("A2_INPUT_INVALID");
  const anchors = input.sourceAnchors ?? DEFAULT_SOURCE_ANCHORS;
  if (sha256(input.reconciliationBytes) !== anchors.reconciliationSha256 || sha256(input.sourceBytes) !== anchors.sourceSha256) {
    throw new Error("A2_SOURCE_ANCHOR_MISMATCH");
  }
  const [reconciliation, source, policy] = [input.reconciliationBytes, input.sourceBytes, input.policyBytes].map((bytes) => parse(bytes, "A2_INPUT_JSON_INVALID"));
  const row = sourceRow(reconciliation);
  if (!row || source.issueKey !== ISSUE_KEY || row.sourceRevision !== source.sourceRevision || row.commentCount !== source.comments?.length) {
    throw new Error("A2_SOURCE_JOIN_MISMATCH");
  }
  const facts = validFacts(input.a2Facts, source, policy, input.cutoff, input.candidateCommit, input.candidateTree);
  if (!facts) throw new Error("A2_FACTS_POLICY_MISMATCH");
  if (!validInventory(input.a2Inventory, input, source, facts)) throw new Error("A2_INVENTORY_MISMATCH");
  return { reconciliation, source, policy, facts };
};
const documentFor = (input, source, facts) => {
  const sanitizedEvidence = facts.map(evidence);
  const promptInput = { issueKey: ISSUE_KEY, evidence: sanitizedEvidence };
  return { schemaVersion: "customer-defect-triage/sanitized-observation-evidence/v1", issueKey: ISSUE_KEY, sourceRevision: source.sourceRevision,
    cutoff: input.cutoff, candidateCommit: input.candidateCommit, candidateTree: input.candidateTree,
    stage1ReconciliationSha256: sha256(input.reconciliationBytes), stage1SourceRecordSha256: sha256(input.sourceBytes), authorPolicyPath: input.policyPath,
    authorPolicyGitBlob: input.authorPolicyGitBlob, authorPolicySha256: sha256(input.policyBytes), a2FactsSha256: sha256(canonicalJson(input.a2Facts)),
    a2InventorySha256: sha256(canonicalJson(input.a2Inventory)),
    acceptedEvidenceIds: sanitizedEvidence.map(({ evidenceId }) => evidenceId), sanitizedEvidence, promptInput,
    promptHash: sha256(canonicalJson(promptInput)), allowedEvidenceFields: [...EVIDENCE_FIELDS] };
};
const bodyFree = (value) => Array.isArray(value) ? value.every(bodyFree) : !plainObject(value) ? true
  : Object.entries(value).every(([key, item]) => !/(?:body|display|email|excerpt|description|text)/i.test(key) && bodyFree(item));
const validEvidence = (value) => exactKeys(value, EVIDENCE_FIELDS) && typeof value.evidenceId === "string" && value.evidenceId.length > 0
  && ["human", "automation", "integration", "unknown"].includes(value.authorKind) && value.sourceKind === "jira_comment"
  && typeof value.createdAt === "string" && Number.isFinite(Date.parse(value.createdAt)) && value.environment === "customer";
const validDocumentShape = (value) => exactKeys(value, DOCUMENT_FIELDS) && value.schemaVersion === "customer-defect-triage/sanitized-observation-evidence/v1"
  && value.issueKey === ISSUE_KEY && value.cutoff === CUTOFF && oid(value.candidateCommit) && oid(value.candidateTree) && oid(value.authorPolicyGitBlob)
  && [value.stage1ReconciliationSha256, value.stage1SourceRecordSha256, value.authorPolicySha256, value.a2FactsSha256,
    value.a2InventorySha256, value.promptHash].every(hash)
  && same(value.allowedEvidenceFields, EVIDENCE_FIELDS) && Array.isArray(value.sanitizedEvidence) && value.sanitizedEvidence.every(validEvidence)
  && same(value.promptInput, { issueKey: ISSUE_KEY, evidence: value.sanitizedEvidence }) && value.promptHash === sha256(canonicalJson(value.promptInput));

export const createSanitizedObservationEvidence = (input) => {
  const { source, facts } = boundInputs(input);
  return documentFor(input, source, facts);
};

export const validSanitizedObservationEvidence = (document, input) => {
  if (!validDocumentShape(document) || !bodyFree(document)) return false;
  try { return same(document, createSanitizedObservationEvidence(input)); } catch { return false; }
};
