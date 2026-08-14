import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { canonicalJson } from "../canonical-json.mjs";
import { sha256 } from "../sha256.mjs";

const same = (left, right) => canonicalJson(left) === canonicalJson(right);
const keys = (value, expected) => value && typeof value === "object"
  && !Array.isArray(value) && same(Object.keys(value).sort(), [...expected].sort());
const oid = (value) => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
const hash = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const fail = (code) => { throw new Error(code); };

const validateDocument = (document, expectedKeys, schema, code) => {
  if (!keys(document, expectedKeys) || document.schemaVersion !== schema) fail(code);
  return document;
};

const validEntry = (entry) => entry && typeof entry === "object"
  && keys(entry, ["oid", "mode", "type"])
  && oid(entry.oid) && /^100(?:644|755)$/.test(entry.mode) && entry.type === "blob";

export const validateBlobMap = (map, expectedPaths, code) => {
  const valid = keys(map, expectedPaths) && Object.entries(map).every(([path, entry]) =>
    path && !path.startsWith("/") && !path.includes("..") && validEntry(entry));
  if (!valid) fail(code);
  return Object.freeze(Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b))));
};

export const validatePredecessor = (document, paths) => {
  validateDocument(
    document, ["schemaVersion", "commit", "tree", "promotionSealSha256", "promotionClosureSha256", "protectedBlobs"],
    "customer-defect-triage/stage-trust-predecessor/v1", "PREDECESSOR_INVALID",
  );
  const valid = oid(document.commit) && oid(document.tree)
    && hash(document.promotionSealSha256) && hash(document.promotionClosureSha256);
  if (!valid) fail("PREDECESSOR_INVALID");
  validateBlobMap(document.protectedBlobs, paths, "PREDECESSOR_BLOB_MAP_INVALID");
  return document;
};

export const validateSuccessor = (document, paths) => {
  validateDocument(
    document, ["schemaVersion", "parent", "commit", "tree", "protectedBlobs"],
    "customer-defect-triage/stage-trust-successor/v1", "SUCCESSOR_INVALID",
  );
  if (!oid(document.parent) || !oid(document.commit) || !oid(document.tree)) fail("SUCCESSOR_INVALID");
  validateBlobMap(document.protectedBlobs, paths, "SUCCESSOR_BLOB_MAP_INVALID");
  return document;
};

export const validateVerification = (document, schema, hashes, code) => {
  validateDocument(document, ["schemaVersion", "status", ...Object.keys(hashes)], schema, code);
  if (document.status !== "green" || Object.entries(hashes).some(([key, value]) => document[key] !== value)) fail(code);
  return document;
};

export const validateApproval = (document, schema, hashes, scope, code) => {
  validateDocument(document, ["schemaVersion", "approvedBy", "approvalScope", ...Object.keys(hashes)], schema, code);
  if (!document.approvedBy || document.approvalScope !== scope || Object.entries(hashes).some(([key, value]) => document[key] !== value)) fail(code);
  return document;
};

const AUTHORITY_VERIFIER = "/usr/local/libexec/customer-defect-triage-authority-verifier";
export const AUTHORITY_VERIFIER_SHA256 = "5a1e3ae38d120756892c3a4a4375f31a129812abfff143225b2f87c83f679956";
const AUTHORITY_TIMEOUT_MS = 2_000;
export const STAGE7_ROLLOUT_OPTION_KEYS = Object.freeze([
  "--shadow-scope", "--shadow-window", "--real-shadow", "--shadow-approval",
  "--canary-scope", "--canary-window", "--real-canary", "--canary-approval",
  "--rollback-receipt", "--rollback-approval", "--cutover-approval", "--real-verification",
]);
export const STAGE7_ROLLOUT_PATHS = Object.freeze([
  "rollout/real/shadow/scope.json", "rollout/real/shadow/window.json",
  "rollout/real/shadow/evidence-manifest.json", "rollout/real/shadow/approval.json",
  "rollout/real/canary/scope.json", "rollout/real/canary/window.json",
  "rollout/real/canary/evidence-manifest.json", "rollout/real/canary/approval.json",
  "rollout/real/rollback-rehearsal/receipt.json", "rollout/real/rollback-rehearsal/approval.json",
  "rollout/real/cutover/approval.json", "rollout/real/verification/result.json",
]);
export const stage5EntryProfile = (predecessorPath) => Object.freeze({
  schemaVersion: "customer-defect-triage/stage-5-entry-seal-profile/v1",
  predecessorPath,
  approvedAtSchema: "rfc3339-utc",
  trailerKeys: Object.freeze([
    "Customer-Defect-Triage-Stage-4-Gate",
    "Customer-Defect-Triage-Stage-4-Preflight-SHA256",
  ]),
});
export const sameCanonical = (left, right) => canonicalJson(left) === canonicalJson(right);
export const keyNames = (value) => Object.keys(value ?? {}).sort();
export const hasExactKeys = (value, expected) => sameCanonical(keyNames(value), [...expected].sort());
export const contractDocuments = (contract, documents) => [
  contract,
  ...Object.keys(documents).sort().map((path) => documents[path]),
];
export const stage4GateHash = (predecessor) =>
  predecessor.referenceRegistry?.find(({ id }) => id === "stage-4:gate-result.json")?.sha256;
const trustedEnvironment = (settings) => ({
  PATH: "/usr/bin:/bin", HOME: "/var/empty", LANG: "C", LC_ALL: "C", TZ: "UTC", ...settings,
});
const authorityEnvironment = () => trustedEnvironment({});
export const trustedGitEnvironment = () => trustedEnvironment({
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_OPTIONAL_LOCKS: "0",
  GIT_PAGER: "cat",
  GIT_TERMINAL_PROMPT: "0",
});
const trustedAuthorityAncestors = (path) => {
  const parts = dirname(resolve(path)).split(sep).filter(Boolean);
  let current = sep;
  return parts.every((part) => {
    current = join(current, part);
    const info = lstatSync(current);
    return info.isDirectory() && !info.isSymbolicLink() && info.uid === 0 && !(info.mode & 0o022);
  });
};
const trustedAuthorityExecutable = (path, expectedSha256) => {
  try {
    const info = lstatSync(path);
    return trustedAuthorityAncestors(path) && realpathSync(path) === path && info.isFile()
      && !info.isSymbolicLink() && info.uid === 0 && Boolean(info.mode & 0o111)
      && !(info.mode & 0o022) && sha256(readFileSync(path)) === expectedSha256;
  } catch {
    return false;
  }
};
const authorityRequest = (authorityKind, payload) => canonicalJson({
  schemaVersion: "customer-defect-triage/external-authority-request/v1",
  authorityKind,
  payload,
});
const approvedDecision = (authorityKind, request) => `${canonicalJson({
  schemaVersion: "customer-defect-triage/external-authority-decision/v1",
  authorityKind,
  payloadSha256: sha256(request),
  decision: "approved",
})}\n`;
export const verifyExternalAuthority = (authorityKind, payload, metadata = {}) => {
  const verifier = metadata.verifierPath ?? AUTHORITY_VERIFIER;
  const inspect = metadata.inspect ?? trustedAuthorityExecutable;
  const request = authorityRequest(authorityKind, payload);
  try {
    const output = inspect(verifier, AUTHORITY_VERIFIER_SHA256) && (metadata.runner ?? execFileSync)(verifier, [], {
      encoding: "utf8",
      env: authorityEnvironment(),
      input: `${request}\n`,
      maxBuffer: 16_384,
      timeout: AUTHORITY_TIMEOUT_MS,
    });
    return output === approvedDecision(authorityKind, request);
  } catch {
    return false;
  }
};
const parseAuthorityArtifact = (artifact) => {
  try {
    return artifact && typeof artifact.bytes === "string" && artifact.sha256 === sha256(artifact.bytes)
      ? JSON.parse(artifact.bytes)
      : null;
  } catch {
    return null;
  }
};
const authorityIdentifiers = (authorityKind, payload) => {
  const artifacts = Object.values(payload.artifacts ?? {}).map(parseAuthorityArtifact);
  if (artifacts.some((value) => !value)) return null;
  if (authorityKind === "real-e2") {
    const verification = parseAuthorityArtifact(payload.artifacts?.["verification.json"]);
    return typeof verification?.attemptId === "string" ? { attemptId: verification.attemptId } : null;
  }
  if (authorityKind === "jenkins") {
    const runs = artifacts[0].runs?.map(({ runId, jenkinsControllerUrl, jenkinsJobFullName,
      jenkinsBuildNumber, jenkinsQueueId }) => ({
      runId, jenkinsControllerUrl, jenkinsJobFullName, jenkinsBuildNumber, jenkinsQueueId,
    }));
    return { runs };
  }
  return { captureIds: Object.keys(payload.captureHashes ?? {}).sort() };
};
export const authorityPayload = (authorityKind, payload) => {
  const validCandidate = /^[a-f0-9]{40}$/.test(payload?.candidateCommit)
    && /^[a-f0-9]{40}$/.test(payload?.candidateTree);
  const identifiers = authorityIdentifiers(authorityKind, payload);
  if (!validCandidate || !identifiers) return null;
  return {
    candidateCommit: payload.candidateCommit,
    candidateTree: payload.candidateTree,
    artifacts: payload.artifacts,
    identifiers,
    ...(payload.captureHashes ? { captureHashes: payload.captureHashes } : {}),
  };
};
export const externalAuthority = (authorityKind) => async (payload) => {
  const request = authorityPayload(authorityKind, payload);
  return request ? verifyExternalAuthority(authorityKind, request) : false;
};
