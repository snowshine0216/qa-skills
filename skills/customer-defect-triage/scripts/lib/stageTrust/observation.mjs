import { canonicalJson } from "../canonical-json.mjs";
import { sha256 } from "../sha256.mjs";
import { hash, oid } from "./contract.mjs";
import { exactValues, fields, generationId, REAL_ARTIFACT_SCHEMAS_V1 as REAL_ARTIFACT_SCHEMAS, same, validIsoTimestamp } from "./registry.mjs";
export { exactValues, fields, generationId, same };
export const nonnegative = (value) => Number.isSafeInteger(value) && value >= 0;
const nonempty = (value) => typeof value === "string" && value.length > 0;
export const exact = (value, names) => fields(value, names);
export const parse = (bytes) => {
  try { return JSON.parse(bytes); } catch { return null; }
};
export const linked = (value, bindings, names) => names.every((name) => value?.[name] === bindings[name]);
const RFC3339 = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.\d+)?Z$/;
const JIRA_TIMESTAMP = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.\d+)?(?:Z|[+-]\d\d\d\d)$/;
const calendarPartsMatch = (match) => {
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
  const instant = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  return instant.getUTCFullYear() === year && instant.getUTCMonth() === month - 1 && instant.getUTCDate() === day
    && instant.getUTCHours() === hour && instant.getUTCMinutes() === minute && instant.getUTCSeconds() === second;
};
const parsedTimestamp = (value, expression) => {
  const match = typeof value === "string" ? value.match(expression) : null;
  return match && calendarPartsMatch(match) && !Number.isNaN(Date.parse(value?.replace(/([+-]\d\d)(\d\d)$/, "$1:$2")))
    ? value.replace(/([+-]\d\d)(\d\d)$/, "$1:$2") : null;
};
export const rfc3339 = (value) => Boolean(parsedTimestamp(value, RFC3339));
export const jiraTimestamp = (value) => Boolean(parsedTimestamp(value, JIRA_TIMESTAMP));
export const timestampMs = (value) => jiraTimestamp(value) ? Date.parse(value.replace(/([+-]\d\d)(\d\d)$/, "$1:$2")) : null;
export const before = (left, right) => timestampMs(left) < timestampMs(right);
export const notAfter = (left, right) => timestampMs(left) <= timestampMs(right);
export const runIds = (value) => Array.isArray(value) && value.length > 0
  && value.every((id) => typeof id === "string" && id.length > 0)
  && new Set(value).size === value.length;
export const bodyFree = (value) => !value || typeof value !== "object" ? true
  : Array.isArray(value) ? value.every(bodyFree)
    : Object.entries(value).every(([key, item]) => !/body|description|display|email|text/i.test(key) && bodyFree(item));
export const exactProjects = (projects) => exactValues(projects, ["BCDA", "BCED", "BCFR", "BCIN", "BCVE"]);
export const validCandidate = (candidate, universe) => universe.includes(candidate?.candidateName)
  && typeof candidate.accountId === "string" && candidate.accountId.length > 0;
const tokenFields = ["inputTokens", "cachedInputTokens", "outputTokens", "reasoningTokens"];
const unavailableReasons = ["provider_did_not_report", "adapter_unavailable", "not_applicable", "terminal_failure", "timeout"];
const validToken = (token) => exact(token, ["value", "reason", "source"])
  && (nonnegative(token.value) && token.reason === null && ["provider_usage", "adapter_measurement"].includes(token.source)
    || token.value === null && unavailableReasons.includes(token.reason) && token.source === "unavailable");
export const validTokens = (value) => exact(value, tokenFields) && Object.values(value).every(validToken);
export const validTiming = (value, startedAt, endedAt) => exact(value, [
  "queuedMs", "executionElapsedMs", "resumeElapsedMs", "totalElapsedMs",
]) && Object.values(value).every(nonnegative) && value.executionElapsedMs > 0 && value.totalElapsedMs > 0
  && value.totalElapsedMs === value.queuedMs + value.executionElapsedMs + value.resumeElapsedMs
  && Date.parse(endedAt) - Date.parse(startedAt) === value.executionElapsedMs;
const issueKey = (value) => /^BC(?:DA|ED|FR|IN|VE)-\d+$/.test(value);
const OBSERVATION_PROMPT_ID = "customer-defect-triage/observation-prompt/v1";
const OBSERVATION_RESULT_SCHEMA_ID = "customer-defect-triage/observation-result/v1";
const OBSERVATION_RESULT_SCHEMA_HASH = "7c51950ae4a003c736dcff7dad8d34be34082b15992dc2531ceaa99ec7dd3116";
const OBSERVATION_PROMPT_TEMPLATE = "Return only a JSON document matching "
  + "customer-defect-triage/observation-result/v1.\nUse only the provided sanitized evidence. "
  + "Do not infer identities or reproduce raw text.";
const OBSERVATION_AUTHOR_KINDS = ["human", "automation", "integration", "unknown"];
const OBSERVATION_SOURCE_KINDS = ["jira_comment", "jira_description"];
const OBSERVATION_OUTCOMES = ["confirmed", "not_reproduced", "environment_blocked", "information_requested",
  "information_provided", "root_cause_identified", "workaround_identified", "ownership_recommended", "unknown"];
const OBSERVATION_TERMINAL_DISPOSITIONS = ["completed", "human_review_required"];
const contentLabels = "reasoning|body|description|avatar|display[_\\s-]*name|customer[_\\s-]*identity";
const secretLabels = "authorization|set[_\\s-]*cookie|cookie|api[_\\s-]*key|token|password|secret|credential|session[_\\s-]*ids?";
const explicitLabel = new RegExp(String.raw`\\b(?:${contentLabels}|${secretLabels})\\b[ \\t]*[:=]`, "i");
const linePrefix = /^(?:[ \t]*(?:(?:-\s*\[[ xX]\]|#{1,6}|>+|\d+[.)]|[-+*]|[–—•‣◦⁃])[ \t]*)*)/;
const bareContent = new RegExp(String.raw`^(?:${contentLabels})\\b[ \\t]+.+$`, "i");
const bareSecret = new RegExp(String.raw`^(?:${secretLabels})\\b[ \\t]+.+$`, "i");
const contentStatus = /^(?:body (?:was )?(?:empty|missing)|description (?:was )?not provided|avatar failed to load)[.!?]?$/i;
const secretStatusPattern = String.raw`^(?:(?:password reset|token refresh)(?: (?:was|is))? `
  + String.raw`(?:completed|succeeded|failed|requested)|api[_\\s-]*key rotation(?: (?:was|is))? `
  + String.raw`(?:completed|succeeded|failed|requested)|(?:the )?(?:password|token|api[_\\s-]*key|`
  + String.raw`session[_\\s-]*ids?) (?:was|is) (?:missing|empty|redacted|unavailable|not provided))[.!?]?$`;
const secretStatus = new RegExp(secretStatusPattern, "i");
const secretAssignment = new RegExp(String.raw`\\b(?:the[ \\t]+)?(?:password|token|api[_\\s-]*key|session[_\\s-]*ids?)[ \\t]+(?:was|is)[ \\t]+\\S+`, "i");
const anywhereForbidden = new RegExp(
  String.raw`(?:\b(?:raw[_\s-]*(?:jira|customer)|chain[_\s-]*of[_\s-]*thought)\b|\bbearer\s+\S+|`
    + String.raw`\?[^#\s]*\b(?:key|api[_\s-]*key|token|password|secret|session[_\s-]*ids?)=[^#\s]+|`
    + String.raw`[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:inc|sn)\d{5,}\b)`,
  "i",
);
const forbiddenText = (value) => explicitLabel.test(value) || anywhereForbidden.test(value) || value.split(/\r?\n/).some((line) => {
  const normalized = line.replace(linePrefix, "");
  return bareContent.test(normalized) && !contentStatus.test(normalized)
    || bareSecret.test(normalized) && !secretStatus.test(normalized) || secretAssignment.test(normalized) && !secretStatus.test(normalized);
});
const safeFreeText = (value, max = 240) => nonempty(value) && value.length <= max && !forbiddenText(value);
const validPromptEvidence = (item) => exact(item,
  ["evidenceId", "authorKind", "sourceKind", "createdAt", "environment", "excerpt"])
  && safeFreeText(item.evidenceId, 200) && OBSERVATION_AUTHOR_KINDS.includes(item.authorKind)
  && OBSERVATION_SOURCE_KINDS.includes(item.sourceKind) && (item.createdAt === null || validIsoTimestamp(item.createdAt))
  && safeFreeText(item.environment, 80) && safeFreeText(item.excerpt);
const promptInput = (value) => {
  const prefix = `${OBSERVATION_PROMPT_TEMPLATE}\n`;
  if (value.promptId !== OBSERVATION_PROMPT_ID || value.promptHash !== sha256(value.prompt) || !value.prompt.startsWith(prefix)) return null;
  try {
    const input = JSON.parse(value.prompt.slice(prefix.length));
    const evidence = input?.evidence;
    if (!exact(input, ["issueKey", "evidence"]) || input.issueKey !== value.issueKey || !Array.isArray(evidence) || !evidence.length) return null;
    return evidence.every(validPromptEvidence) && new Set(evidence.map(({ evidenceId }) => evidenceId)).size === evidence.length ? input : null;
  } catch { return null; }
};
const bundleHash = (value) => sha256(canonicalJson({
  schemaVersion: "customer-defect-triage/observation-version-bundle/v1", codeRevision: value.codeRevision,
  promptTemplate: { id: OBSERVATION_PROMPT_ID, sha256: sha256(OBSERVATION_PROMPT_TEMPLATE) },
  outputSchema: { id: OBSERVATION_RESULT_SCHEMA_ID, sha256: OBSERVATION_RESULT_SCHEMA_HASH },
  sanitizerVersion: "customer-defect-triage/observation-sanitizer/v1", reducerVersion: "triage-reducer/v1",
  contractVersion: "observation-contract/v1", requestedProvider: value.requestedProvider,
  requestedModel: value.requestedModel, requestedReasoning: value.requestedReasoning,
  maxPromptTokens: 12000, maxResponseTokens: 2000,
}));
const manifestSemantics = (value) => {
  const input = promptInput(value);
  const ids = input?.evidence.map(({ evidenceId }) => evidenceId) ?? [];
  const revision = new Date(value.sourceRevision).toISOString();
  const fingerprint = sha256(canonicalJson({ issueKey: value.issueKey, sourceRevision: revision, sanitizedInputHash: value.sanitizedInputHash }));
  return Boolean(input) && sha256(canonicalJson(input)) === value.sanitizedInputHash && same(value.evidenceIds, ids)
    && new Set(ids).size === ids.length && value.issueFingerprint === fingerprint && value.outputSchemaId === OBSERVATION_RESULT_SCHEMA_ID
    && value.outputSchemaHash === OBSERVATION_RESULT_SCHEMA_HASH && value.versionBundleId === bundleHash(value);
};
const validObservation = (value) => exact(
  value, ["evidenceId", "authorKind", "sourceKind", "createdAt", "environment", "outcome", "confidence", "excerpt"],
) && nonempty(value.evidenceId) && OBSERVATION_AUTHOR_KINDS.includes(value.authorKind)
  && OBSERVATION_SOURCE_KINDS.includes(value.sourceKind)
  && (value.createdAt === null || validIsoTimestamp(value.createdAt))
  && safeFreeText(value.environment, Infinity)
  && OBSERVATION_OUTCOMES.includes(value.outcome) && Number.isFinite(value.confidence) && value.confidence >= 0
  && value.confidence <= 1 && safeFreeText(value.excerpt);
const resultEvidenceMatchesPrompt = (observations, evidence) => {
  if (!Array.isArray(evidence) || observations.length !== evidence.length) return false;
  const promptById = new Map(evidence.map((item) => [item.evidenceId, item]));
  return observations.every(({ outcome, confidence, ...observation }) =>
    same(observation, promptById.get(observation.evidenceId)));
};
export const promptEvidenceMatchesStage1Facts = (manifest, factsBytes, sourceBytes, reconciliationBytes) => {
  const prompt = promptInput(manifest);
  const [facts, source, reconciliation] = [factsBytes, sourceBytes, reconciliationBytes].map(parse);
  const [sourceEvidence, sourceCommitment] = [source?.fields?.sanitizedObservationEvidence,
    reconciliation?.records?.find(({ issueKey }) => issueKey === manifest.issueKey)];
  return Boolean(prompt) && same(prompt, sourceEvidence) && sourceCommitment?.sanitizedObservationEvidenceSha256 === sha256(canonicalJson(sourceEvidence))
    && facts?.acceptance?.issueKey === manifest.issueKey && source?.issueKey === manifest.issueKey
    && facts.stage1SourceManifestSha256 === sha256(reconciliationBytes) && facts.stage1SourceRecordSha256 === sha256(sourceBytes)
    && facts.sanitizedObservationEvidenceSha256 === sha256(canonicalJson(prompt))
    && prompt.evidence.every((evidence) => {
      const fact = facts?.facts?.find(({ commentId }) => commentId === evidence.evidenceId);
      const comment = source.comments?.find(({ id }) => id === evidence.evidenceId);
      return fact?.authorKind === evidence.authorKind && fact.sourceKind === evidence.sourceKind
        && fact.commentCreatedAt === evidence.createdAt && comment?.created === evidence.createdAt
        && comment.author?.accountId === fact.authorAccountId && comment.author.accountType === fact.authorAccountType;
    });
};
const words = (value) => value.split(" ");
const manifestFields = words("schemaVersion status codeRevision runId modelCallId issueFingerprint issueKey sourceRevision "
  + "lifecycleGeneration sanitizedInputRef sanitizedInputHash evidenceIds promptId promptHash prompt "
  + "outputSchemaId outputSchemaHash requestedProvider requestedModel requestedReasoning versionBundleId resultPath maxPromptTokens maxResponseTokens");
export const validManifest = (value, verification, directory) => fields(value, manifestFields)
  && value.schemaVersion === REAL_ARTIFACT_SCHEMAS[0] && value.status === "awaiting_outer_orchestrator"
  && oid(value.codeRevision) && issueKey(value.issueKey) && jiraTimestamp(value.sourceRevision)
  && Number.isSafeInteger(value.lifecycleGeneration) && value.lifecycleGeneration > 0
  && ["runId", "modelCallId", "promptId", "prompt", "outputSchemaId"].every((key) => nonempty(value[key]))
  && ["issueFingerprint", "sanitizedInputHash", "promptHash", "outputSchemaHash", "versionBundleId"].every((key) => hash(value[key]))
  && Array.isArray(value.evidenceIds) && value.evidenceIds.length > 0 && value.evidenceIds.every(nonempty)
  && value.requestedProvider === "codex" && value.requestedModel === "gpt-5.6-terra" && value.requestedReasoning === "medium"
  && value.maxPromptTokens === 12000 && value.maxResponseTokens === 2000 && value.codeRevision === verification.candidateCommit
  && value.versionBundleId === verification.versionBundleSha256 && manifestSemantics(value)
  && (!directory || (value.resultPath === `${directory}/validated-result.json`
    && new RegExp(
      `^${directory.replace("/stage-2/attempts/v2/real/E2", "/stage-1")}/eyeball/E1/reconciliation\\.json#sha256=[a-f0-9]{64}$`,
    ).test(value.sanitizedInputRef)));
const resultFields = words("schemaVersion runId modelCallId issueFingerprint issueKey lifecycleGeneration sanitizedInputHash "
  + "promptHash outputSchemaHash versionBundleId manifestHash resultPath requestedProvider requestedModel "
  + "requestedReasoning observedProvider observedModel terminalDisposition observations unresolvedQuestions");
export const validResult = (value, manifest) => fields(value, resultFields)
  && value.schemaVersion === REAL_ARTIFACT_SCHEMAS[2] && value.manifestHash === sha256(canonicalJson(manifest))
  && ["runId", "modelCallId", "issueFingerprint", "issueKey", "lifecycleGeneration", "sanitizedInputHash", "promptHash", "outputSchemaHash",
    "versionBundleId", "resultPath", "requestedProvider", "requestedModel", "requestedReasoning"].every((key) => value[key] === manifest[key])
  && value.observedProvider === manifest.requestedProvider && value.observedModel === manifest.requestedModel
  && OBSERVATION_TERMINAL_DISPOSITIONS.includes(value.terminalDisposition) && Array.isArray(value.observations)
  && value.observations.length > 0 && value.observations.every(validObservation)
  && same([...new Set(value.observations.map(({ evidenceId }) => evidenceId))].sort(), [...manifest.evidenceIds].sort())
  && resultEvidenceMatchesPrompt(value.observations, promptInput(manifest)?.evidence)
  && Array.isArray(value.unresolvedQuestions) && value.unresolvedQuestions.every(safeFreeText);
const receiptFields = words("schemaVersion manifestHash resultHash runId modelCallId issueFingerprint issueKey lifecycleGeneration "
  + "attemptId retryOfAttemptId requestedProvider requestedModel requestedReasoning observedProvider observedModel "
  + "observedReasoning resultPath terminalDisposition attemptStatus startedAt endedAt timing tokens timingEvidence rateCardVersion rateUnit tokenSemantics");
export const validReceipt = (value, manifest, result, verification) => fields(value, receiptFields)
  && value.schemaVersion === REAL_ARTIFACT_SCHEMAS[1] && value.manifestHash === sha256(canonicalJson(manifest))
  && value.resultHash === sha256(canonicalJson(result)) && value.attemptId === verification.attemptId && nonempty(value.attemptId)
  && (value.retryOfAttemptId === null || nonempty(value.retryOfAttemptId))
  && ["runId", "modelCallId", "issueFingerprint", "issueKey", "lifecycleGeneration", "resultPath", "requestedProvider", "requestedModel",
    "requestedReasoning"].every((key) => value[key] === manifest[key])
  && value.observedProvider === result.observedProvider && value.observedModel === result.observedModel
  && value.observedProvider === value.requestedProvider && value.observedModel === value.requestedModel
  && value.observedReasoning === value.requestedReasoning && value.terminalDisposition === result.terminalDisposition
  && value.attemptStatus === "completed" && validIsoTimestamp(value.startedAt) && validIsoTimestamp(value.endedAt)
  && validTiming(value.timing, value.startedAt, value.endedAt) && exact(value.timingEvidence, ["executionSource", "queuedSource", "resumeSource"])
  && value.timingEvidence.executionSource === "bound_timestamps" && value.timingEvidence.queuedSource === "adapter_measurement"
  && value.timingEvidence.resumeSource === "adapter_measurement" && validTokens(value.tokens)
  && value.rateCardVersion === "rates-2026-08" && value.rateUnit === "per_1000000_tokens"
  && exact(value.tokenSemantics, ["inputExcludesCached", "outputExcludesReasoning"]) && Object.values(value.tokenSemantics).every(Boolean);
