import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalJson } from "../../lib/canonical-json.mjs";
import { sha256 } from "../../lib/sha256.mjs";
import { approvalDocument, prepareDocument, resumeDocuments, verificationDocument } from "../../lib/realEvidence/v2/staged.mjs";
import { authority, dispatch, durable, manifest, rate, result, source } from "../realEvidence/v2/fixture.mjs";
import { SMALL_BINARY_TIMEOUT_MS } from "../../../../../test-support/childTimeouts.mjs";

const verifier = process.env.AUTHORITY_VERIFIER_PATH ?? fileURLToPath(new URL("../../authorityVerifier/verifier.py", import.meta.url));
const keyDirectory = mkdtempSync(join(tmpdir(), "authority-verifier-"));
const privateKey = join(keyDirectory, "outer-dispatch");
export const allowedSigners = join(keyDirectory, "allowed-signers");
export const identityAllowedSigners = join(keyDirectory, "identity-allowed-signers");
const principal = "customer-defect-triage-outer-dispatch", namespace = "customer-defect-triage-outer-dispatch-v1";
const streams = ["trace", "cost", "journal"];
const scanned = ["manifest.json", "dispatch-receipt.json", "validated-result.json", "resume-receipt.json", "trace-join.json", "cost-join.json", "journal-join.json"];
let signatureSequence = 0;

execFileSync("/usr/bin/ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-C", "", "-f", privateKey], { stdio: "ignore", timeout: SMALL_BINARY_TIMEOUT_MS });
const publicKey = readFileSync(`${privateKey}.pub`, "utf8").trim().split(" ").slice(0, 2).join(" ");
writeFileSync(allowedSigners, `${principal} namespaces="${namespace}" ${publicKey}\n`);
const identityKey = Buffer.concat([Buffer.from([0, 0, 0, 11]), Buffer.from("ssh-ed25519"), Buffer.from([0, 0, 0, 32]), Buffer.from([1, ...Array(31).fill(0)])]).toString("base64");
writeFileSync(identityAllowedSigners, `${principal} namespaces="${namespace}" ssh-ed25519 ${identityKey}\n`);

export const artifact = (value) => { const bytes = canonicalJson(value); return { bytes, sha256: sha256(bytes) }; };
const attest = (item, prepared, resultHash, durableRecords) => {
  const payload = { candidateCommit: prepared.authority.candidateCommit, candidateTree: prepared.authority.candidateTree, attemptId: prepared.attemptId,
    requestSha256: prepared.requestHash, manifestHash: sha256(canonicalJson(prepared)), modelCallId: item.modelCallId, timestamps: item.timestamps,
    timing: item.timing, tokens: item.tokens, resultHash, streamRecordHashes: Object.fromEntries(Object.entries(durableRecords).map(([stream, join]) => [stream, join.receipt.recordHash])) };
  const message = join(keyDirectory, `payload-${payload.manifestHash}-${signatureSequence++}.json`);
  writeFileSync(message, canonicalJson(payload));
  execFileSync("/usr/bin/ssh-keygen", ["-Y", "sign", "-f", privateKey, "-n", namespace, message], { stdio: "ignore", timeout: SMALL_BINARY_TIMEOUT_MS });
  return { schemaVersion: "customer-defect-triage/outer-dispatch-attestation/v1", algorithm: "sshsig-ed25519", keyId: "customer-defect-triage-outer-dispatch-v1", payload, signature: readFileSync(`${message}.sig`).toString("base64") };
};
const preparedManifest = (version) => {
  const amendment = { ...authority.amendment, version: `stage-2-trust-amendment/${version}`, seal: { ...authority.amendment.seal, path: `gates/stage-2/trust-amendments/${version}/seal.json` } };
  const preparedAuthority = { ...authority, amendment, a2PromptArtifact: { ...authority.a2PromptArtifact, path: `gates/stage-2/attempts/${version}/automated/A2/sanitized-observation-evidence.json` } };
  return prepareDocument({ descriptor: { schemaVersion: `customer-defect-triage/stage-2-amendment-authority/${version}`, authority: preparedAuthority }, source, rate });
};
export const packageFiles = (value) => Object.fromEntries(Object.entries(value.payload.artifacts).map(([name, item]) => [name, JSON.parse(item.bytes)]));
export const publishFiles = (value, files) => { value.payload.artifacts = Object.fromEntries(Object.entries(files).map(([name, item]) => [name, artifact(item)])); };
export const refreshPackage = (value) => {
  const files = packageFiles(value), scan = files["sanitization-result.json"], verification = files["verification.json"], approval = files["approval.json"];
  scan.scannedFileHashes = Object.fromEntries(scanned.map((name) => [name, sha256(canonicalJson(files[name]))]));
  verification.fileHashes = Object.fromEntries([...scanned, "sanitization-result.json"].map((name) => [name, sha256(canonicalJson(files[name]))]));
  approval.verificationSha256 = sha256(canonicalJson(verification)); publishFiles(value, files);
};
export const request = (version = "v2", legacy = false) => {
  const prepared = preparedManifest(version);
  if (legacy) { prepared.authority.amendment.version = "stage-2-trust-amendment/v1"; prepared.authority.amendment.seal.path = "gates/stage-2/trust-amendment/seal.json"; }
  const receipt = { ...dispatch(prepared), externalDispatchAuthority: null }, unsigned = result(prepared, receipt), durableRecords = durable(prepared, unsigned);
  for (const [stream, join] of Object.entries(durableRecords)) join.record.recordIdentity.path = `gates/stage-2/attempts/${version}/real/durable-records/${prepared.attemptId}/${stream}.json`;
  for (const join of Object.values(durableRecords)) join.receipt.recordHash = sha256(canonicalJson(join.record));
  receipt.externalDispatchAuthority = attest(receipt, prepared, unsigned.resultHash, durableRecords);
  const response = result(prepared, receipt), files = { "manifest.json": prepared, "dispatch-receipt.json": receipt, "validated-result.json": response, ...resumeDocuments({ manifest: prepared, dispatch: receipt, result: response, durable: durableRecords, rate }) };
  files["verification.json"] = verificationDocument({ files, rate }); files["approval.json"] = approvalDocument(files["verification.json"], "xuyin");
  return { schemaVersion: "customer-defect-triage/external-authority-request/v1", authorityKind: "real-e2", payload: { candidateCommit: prepared.authority.candidateCommit, candidateTree: prepared.authority.candidateTree, artifacts: Object.fromEntries(Object.entries(files).map(([name, value]) => [name, artifact(value)])), identifiers: { attemptId: prepared.attemptId } } };
};
const replaceVersion = (value, from, to) => {
  if (typeof value === "string") return value.replaceAll(from, to);
  if (Array.isArray(value)) return value.map((item) => replaceVersion(item, from, to));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceVersion(item, from, to)]));
  return value;
};
const packageForVersion = (version) => {
  if (version === "v7") {
    const value = packageForVersion("v6"), files = packageFiles(value);
    publishFiles(value, replaceVersion(files, "v6", "v7"));
    return value;
  }
  if (version !== "v6") return request(version);
  const value = request("v5"), files = packageFiles(value);
  publishFiles(value, replaceVersion(files, "v5", "v6"));
  return value;
};
export const versionedRequest = (version = "v5", mutate = () => {}) => {
  const value = packageForVersion(version), files = packageFiles(value);
  const prepared = files["manifest.json"], receipt = files["dispatch-receipt.json"], response = files["validated-result.json"];
  mutate(files);
  const boundManifestHash = sha256(canonicalJson(prepared));
  receipt.manifestHash = boundManifestHash; response.manifestHash = boundManifestHash; response.resultHash = sha256(canonicalJson({ terminalDisposition: response.terminalDisposition, observations: response.observations, unresolvedQuestions: response.unresolvedQuestions }));
  for (const stream of streams) files[`${stream}-join.json`].record.recordIdentity.path = `gates/stage-2/attempts/${version}/real/durable-records/${prepared.attemptId}/${stream}.json`;
  for (const stream of streams) { const joined = files[`${stream}-join.json`]; joined.record.manifestHash = boundManifestHash; joined.record.resultHash = response.resultHash; joined.receipt.recordHash = sha256(canonicalJson(joined.record)); }
  receipt.externalDispatchAuthority = attest(receipt, prepared, response.resultHash, Object.fromEntries(streams.map((stream) => [stream, files[`${stream}-join.json`]]))); response.dispatchReceiptHash = sha256(canonicalJson(receipt));
  const hashes = Object.fromEntries(streams.map((stream) => [stream, files[`${stream}-join.json`].receipt.recordHash])), resume = files["resume-receipt.json"], scan = files["sanitization-result.json"], verification = files["verification.json"], approval = files["approval.json"];
  resume.manifestHash = boundManifestHash; resume.dispatchReceiptHash = sha256(canonicalJson(receipt)); resume.resultHash = sha256(canonicalJson(response)); resume.streamRecordHashes = hashes;
  scan.manifestHash = boundManifestHash; verification.manifestHash = boundManifestHash; verification.streamRecordHashes = hashes; approval.manifestHash = boundManifestHash;
  publishFiles(value, files); refreshPackage(value); return value;
};
export const v5Request = () => versionedRequest();
export const v6Request = () => versionedRequest("v6");
export const v7Request = () => versionedRequest("v7");
export const run = (value, signers = allowedSigners) => spawnSync(verifier, [], { encoding: "utf8", input: `${canonicalJson(value)}\n`, timeout: SMALL_BINARY_TIMEOUT_MS, env: { PATH: "/usr/bin:/bin", LANG: "C", LC_ALL: "C", TZ: "UTC", AUTHORITY_VERIFIER_ALLOWED_SIGNERS_PATH: signers } });
export const rebuildUnsigned = (value, change) => {
  const files = packageFiles(value), manifest = change(files, files["manifest.json"]), dispatchReceipt = files["dispatch-receipt.json"], response = files["validated-result.json"], manifestHash = sha256(canonicalJson(manifest));
  dispatchReceipt.manifestHash = manifestHash; dispatchReceipt.acceptedEvidenceIds = manifest.acceptedEvidenceIds; response.manifestHash = manifestHash; response.acceptedEvidenceIds = manifest.acceptedEvidenceIds; response.dispatchReceiptHash = sha256(canonicalJson(dispatchReceipt)); response.resultHash = sha256(canonicalJson({ terminalDisposition: response.terminalDisposition, observations: response.observations, unresolvedQuestions: response.unresolvedQuestions }));
  for (const stream of streams) { const joined = files[`${stream}-join.json`], record = joined.record; record.manifestHash = manifestHash; record.acceptedEvidenceIds = manifest.acceptedEvidenceIds; record.resultHash = response.resultHash; if (stream === "trace") record.payload.outputSha256 = response.resultHash; joined.receipt.recordHash = sha256(canonicalJson(record)); }
  const hashes = Object.fromEntries(streams.map((stream) => [stream, files[`${stream}-join.json`].receipt.recordHash])), resume = files["resume-receipt.json"], scan = files["sanitization-result.json"], verification = files["verification.json"], approval = files["approval.json"];
  resume.manifestHash = manifestHash; resume.dispatchReceiptHash = sha256(canonicalJson(dispatchReceipt)); resume.resultHash = sha256(canonicalJson(response)); resume.streamRecordHashes = hashes; scan.manifestHash = manifestHash; scan.scannedFileHashes = Object.fromEntries(scanned.map((name) => [name, sha256(canonicalJson(files[name]))])); verification.manifestHash = manifestHash; verification.fileHashes = Object.fromEntries([...scanned, "sanitization-result.json"].map((name) => [name, sha256(canonicalJson(files[name]))])); verification.streamRecordHashes = hashes; approval.manifestHash = manifestHash; approval.verificationSha256 = sha256(canonicalJson(verification)); publishFiles(value, files);
};
