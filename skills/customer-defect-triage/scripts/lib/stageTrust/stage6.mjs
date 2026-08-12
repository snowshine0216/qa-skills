import { canonicalJson } from "../canonical-json.mjs";
import { sha256 } from "../sha256.mjs";
import { hash } from "./contract.mjs";
import { exact, exactValues, fields, parse, promptEvidenceMatchesStage1Facts, same, validManifest, validReceipt, validResult } from "./observation.mjs";
import { REAL_ARTIFACT_NAMES_V1 as REAL_ARTIFACT_NAMES, REAL_ARTIFACT_SCHEMAS_V1 as REAL_ARTIFACT_SCHEMAS,
  STAGE6_CAPTURES, STAGE6_JOURNEYS, fail } from "./registry.mjs";
export { validTiming, validTokens } from "./observation.mjs";
const stage6Test = (test) => test && test.status === "expected"
  && test.expectedStatus === "passed" && Array.isArray(test.results) && test.results.length > 0
  && test.results.every((result) => result?.status === "passed" && Array.isArray(result.errors)
    && result.errors.length === 0);
const stage6Specs = (suites) => suites.flatMap((suite) => [...(suite?.specs ?? []), ...stage6Specs(suite?.suites ?? [])]);
const realIds = ["manifest", "receipt", "result", "resume", "trace", "cost", "journal", "sanitization"];
const unsafeKey = (key) => new RegExp(
  "(?:body|description|avatar|display|email|text|authorization|cookie|api[_\\s-]*key|"
    + "password|secret|credential|session|(?:^|[_-])token(?:$|[_-])|token$)",
  "i").test(key);
const unsafeText = (value) => new RegExp(
  "(?:\\b(?:body|description|avatar|display[_\\s-]*name|customer[_\\s-]*identity|authorization|"
    + "cookie|api[_\\s-]*key|token|password|secret|credential|session[_\\s-]*ids?)\\b\\s*[:=]|\\bbearer\\s+\\S+)",
  "i").test(value) || /[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:inc|sn)\d{5,}\b/i.test(value);
const unsafe = (value) => typeof value === "string" ? unsafeText(value)
  : Array.isArray(value) ? value.some(unsafe)
    : Boolean(value) && typeof value === "object"
      && Object.entries(value).some(([key, item]) => unsafeKey(key) || unsafe(item));
const validResume = (value, manifest, result, receipt, verification) => fields(
  value, ["schemaVersion", "status", "manifestHash", "resultHash", "receiptHash", "attemptId", "retryOfAttemptId", "receipts"],
) && value.schemaVersion === REAL_ARTIFACT_SCHEMAS[3] && value.status === "completed"
  && value.manifestHash === sha256(canonicalJson(manifest)) && value.resultHash === sha256(canonicalJson(result))
  && value.receiptHash === sha256(canonicalJson(receipt)) && value.attemptId === verification.attemptId
  && value.retryOfAttemptId === receipt.retryOfAttemptId && fields(value.receipts, ["trace", "cost", "journal"]);
const validStreams = (streams, resume) => streams.every((value, index) => fields(
  value, ["schemaVersion", "stream", "writeId", "recordHash"],
) && value.schemaVersion === REAL_ARTIFACT_SCHEMAS[index + 4]
  && value.stream === ["trace", "cost", "journal"][index]
  && same(value, resume.receipts[value.stream]));
const validSanitization = (value, manifest, verification) => fields(
  value, ["schemaVersion", "sourceKind", "candidateCommit", "candidateTree", "versionBundleSha256", "runId",
    "issueKey", "lifecycleGeneration", "sanitizedInputHash", "residualFindingCount"],
) && value.schemaVersion === REAL_ARTIFACT_SCHEMAS[7]
  && value.sourceKind === "real_outer_orchestrator" && value.candidateCommit === verification.candidateCommit
  && value.candidateTree === verification.candidateTree && value.versionBundleSha256 === verification.versionBundleSha256
  && ["runId", "issueKey", "lifecycleGeneration", "sanitizedInputHash"]
    .every((key) => value[key] === manifest[key])
  && value.residualFindingCount === 0;
export const validRealVerification = (value, commit, tree) => fields(value, [
  "schemaVersion", "status", "sourceKind", "candidateCommit", "candidateTree", "versionBundleSha256",
  "attemptId", "artifactIds", "artifactHashes", "completeRealArtifactCount", "exactCommitMatch",
  "crossStreamMismatchCount", "residualFindingCount",
]) && value.schemaVersion === "customer-defect-triage/real-outer-orchestrator-verification/v1"
  && value.status === "green" && value.sourceKind === "real_outer_orchestrator" && value.candidateCommit === commit
  && value.candidateTree === tree && Boolean(value.attemptId) && hash(value.versionBundleSha256)
  && same(value.artifactIds, realIds) && Array.isArray(value.artifactHashes) && value.artifactHashes.length === 8
  && value.artifactHashes.every(hash) && value.completeRealArtifactCount === 8 && value.exactCommitMatch === true
  && value.crossStreamMismatchCount === 0 && value.residualFindingCount === 0;
export const validRealApproval = (value, verification, verificationSha256) => fields(value, [
  "schemaVersion", "approvedBy", "approvalScope", "verificationSha256", "candidateCommit", "candidateTree",
  "versionBundleSha256", "attemptId", "artifactIds", "artifactHashes",
]) && Boolean(value.approvedBy)
  && value.schemaVersion === "customer-defect-triage/real-outer-orchestrator-approval/v1" && value.approvalScope === "real-outer-orchestrator"
  && value.verificationSha256 === verificationSha256
  && ["candidateCommit", "candidateTree", "versionBundleSha256", "attemptId", "artifactIds", "artifactHashes"]
    .every((key) => same(value[key], verification[key]));
export const validRealArtifact = (bytes, verification, index, artifacts = null, directory = null) => {
  const value = parse(bytes);
  if (!value || value.schemaVersion !== REAL_ARTIFACT_SCHEMAS[index] || unsafe(value)) return false;
  if (!Array.isArray(artifacts)) return index !== 7 || value.sourceKind === "real_outer_orchestrator";
  const values = artifacts.map(parse);
  const hashMatches = artifacts.every(
    (item, position) => sha256(item) === verification.artifactHashes[position],
  );
  if (!values.every(Boolean) || !hashMatches) return false;
  const [manifest, receipt, result, resume, ...tail] = values;
  return validManifest(manifest, verification, directory)
    && validResult(result, manifest)
    && validReceipt(receipt, manifest, result, verification)
    && validResume(resume, manifest, result, receipt, verification)
    && validStreams(tail.slice(0, 3), resume)
    && validSanitization(tail[3], manifest, verification);
};
export const verifyBoundRealArtifacts = async (directory, verification, deps) => {
  const artifacts = await Promise.all(REAL_ARTIFACT_NAMES.map((name) => deps.readBound(deps.safeRoot, `${directory}/${name}`)));
  const hashes = artifacts.map((bytes, index) => validRealArtifact(bytes, verification, index, artifacts, directory)
    ? deps.hashText(bytes) : fail("REAL_E2_INVALID"));
  if (!same(hashes, verification.artifactHashes)) fail("REAL_E2_INVALID");
  const manifest = JSON.parse(artifacts[0]);
  const [source, digest] = manifest.sanitizedInputRef?.split("#sha256=") ?? [];
  const stage1 = `${directory.replace("/stage-2/attempts/v2/real/E2", "/stage-1")}/eyeball/E1/reconciliation.json`;
  const read = deps.readStage1Source ?? deps.readBound;
  const record = `${stage1.slice(0, -"reconciliation.json".length)}source-records/${manifest.issueKey}.json`;
  const facts = await deps.readBound(deps.safeRoot, directory.replace("/real/E2", "/automated/A2/comment-author-facts.json"));
  if (source !== stage1 || !digest || deps.hashText(await read(deps.safeRoot, source)) !== digest
    || !(await promptEvidenceMatchesStage1Facts(manifest, facts,
      await read(deps.safeRoot, record), await read(deps.safeRoot, stage1)))) fail("REAL_E2_INVALID");
};
export const validStage6Specs = (suites) => {
  const specs = stage6Specs(suites);
  const titles = specs.map(({ title }) => title);
  return specs.length > 0 && new Set(titles).size === titles.length
    && JSON.stringify(titles.sort()) === JSON.stringify([...STAGE6_JOURNEYS].sort())
    && specs.every((spec) => spec?.ok === true
      && spec.file === "skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs"
      && Array.isArray(spec.tests) && spec.tests.length > 0 && spec.tests.every(stage6Test));
};
export const validAxeScan = (scan) => fields(scan, ["journey", "scanId", "violations"])
  && STAGE6_JOURNEYS.includes(scan.journey) && typeof scan.scanId === "string"
  && scan.scanId.length > 0 && Array.isArray(scan.violations)
  && scan.violations.every((violation) => fields(violation, ["id", "impact", "nodes"])
    && typeof violation.id === "string"
    && ["minor", "moderate", "serious", "critical", null].includes(violation.impact)
    && Number.isInteger(violation.nodes) && violation.nodes >= 0);
const stage6Report = (bytes, safe) => {
  const value = parse(bytes);
  const config = value?.config;
  return fields(value, ["config", "suites", "errors", "stats"]) && safe(value)
    && config.projects.length === 1 && config.projects[0]?.id === "chromium"
    && config.projects[0].outputDir === "output/playwright/customer-defect-triage"
    && config.projects[0].testDir === "skills/customer-defect-triage/scripts/test/browser"
    && Array.isArray(value.suites) && value.suites.length > 0 && validStage6Specs(value.suites)
    && Array.isArray(value.errors) && value.errors.length === 0 && value.stats?.unexpected === 0
    && Number.isInteger(value.stats.expected) && value.stats.expected > 0 && value.stats.flaky === 0;
};
const stage6Accessibility = (value) => fields(value, ["schemaVersion", "scans"])
  && value.schemaVersion === "customer-defect-triage/playwright-axe-scans/v1"
  && Array.isArray(value.scans)
  && exactValues(value.scans.map(({ journey }) => journey), STAGE6_JOURNEYS)
  && value.scans.every(validAxeScan);
const accessibilitySummary = (value) => value.scans.reduce(
  (counts, scan) => scan.violations.reduce(
    (next, violation) => ({
      ...next,
      seriousFindingCount: next.seriousFindingCount + Number(violation.impact === "serious"),
      criticalFindingCount: next.criticalFindingCount + Number(violation.impact === "critical"),
    }),
    counts,
  ),
  { seriousFindingCount: 0, criticalFindingCount: 0 },
);
const stage6Manifest = (bytes, report, commit, tree, safe) => {
  const value = parse(bytes);
  return fields(value, [
    "schemaVersion", "candidateCommit", "candidateTree", "playwrightReportSha256", "outputDir",
    "testFile", "captures", "accessibilitySha256", "accessibilityScanSha256s", "accessibility",
  ]) && safe(value) && value?.candidateCommit === commit && value.candidateTree === tree
    && value.schemaVersion === "customer-defect-triage/playwright-capture-accessibility-manifest/v1"
    && value.playwrightReportSha256 === sha256(report)
    && value.outputDir === "output/playwright/customer-defect-triage"
    && value.testFile === "skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs"
    && exactValues(Object.keys(value.captures ?? {}), STAGE6_CAPTURES)
    && Object.values(value.captures).every(hash) && hash(value.accessibilitySha256)
    && exactValues(Object.keys(value.accessibilityScanSha256s ?? {}), STAGE6_JOURNEYS)
    && Object.values(value.accessibilityScanSha256s).every(hash)
    && fields(value.accessibility, ["scanCount", "seriousFindingCount", "criticalFindingCount"])
    && value.accessibility.scanCount === STAGE6_JOURNEYS.length;
};
export const validStage6Playwright = (bytes, commit, tree, index, group, safe) => group.length === 2
  && stage6Report(group[0], safe) && (index === 0
    ? stage6Manifest(group[1], group[0], commit, tree, safe)
    : index === 1 && stage6Manifest(bytes, group[0], commit, tree, safe));
export const verifyStage6CaptureHashes = async (manifestBytes, deps) => {
  const manifest = parse(manifestBytes);
  const accessibilityBytes = await deps.readRepositoryBound(
    "output/playwright/customer-defect-triage/accessibility.json",
  );
  const captures = await Promise.all(STAGE6_CAPTURES.map(async (name) => [
    name,
    deps.hashText(await deps.readRepositoryBound(`output/playwright/customer-defect-triage/${name}`)),
  ]));
  const accessibility = parse(accessibilityBytes);
  const summary = accessibility && stage6Accessibility(accessibility) && accessibilitySummary(accessibility);
  const scanHashes = accessibility && Object.fromEntries(accessibility.scans.map((scan) => [
    scan.journey,
    deps.hashText(canonicalJson(scan)),
  ]));
  return Boolean(summary) && manifest?.accessibilitySha256 === deps.hashText(accessibilityBytes)
    && same(manifest.accessibilityScanSha256s, scanHashes)
    && same(manifest.accessibility, { scanCount: accessibility.scans.length, ...summary })
    && summary.seriousFindingCount === 0 && summary.criticalFindingCount === 0
    && same(manifest.captures, Object.fromEntries(captures));
};
export const validStage6OperatorJoin = async (groups, deps) => {
  const result = parse(groups.A3?.[0]);
  const approvalBytes = groups.E2?.[0];
  const approval = parse(approvalBytes);
  if (!result || !approval || !deps.readRepositoryBound) return false;
  const directory = await deps.readRepositoryBound(
    "skills/customer-defect-triage/config/operator-directory.json",
  );
  const directoryValue = parse(directory);
  const hashText = deps.hashText ?? sha256;
  return Boolean(directoryValue) && result.directorySha256 === hashText(directory)
    && approval.directorySha256 === hashText(directory)
    && result.approvalSha256 === hashText(approvalBytes)
    && (directoryValue.version ?? directoryValue.directoryVersion) === approval.directoryVersion;
};
