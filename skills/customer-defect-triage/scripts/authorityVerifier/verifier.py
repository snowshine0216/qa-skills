#!/usr/bin/python3 -I -S
import base64
import datetime
import hashlib
import json
import os
import re
import stat
import subprocess
import sys
import tempfile
from pathlib import Path
FILES = ("manifest.json", "dispatch-receipt.json", "validated-result.json", "resume-receipt.json", "trace-join.json", "cost-join.json", "journal-join.json", "sanitization-result.json", "verification.json", "approval.json")
HASH = re.compile(r"^[a-f0-9]{64}$")
OID = re.compile(r"^[a-f0-9]{40}$")
REAL_E2_SCHEMA = re.compile(r"^customer-defect-triage/real-e2-[a-z-]+/(v[234567])$")
PRODUCTION_PATH = "/usr/local/libexec/customer-defect-triage-authority-verifier"
ALLOWED_SIGNERS_PATH = "/usr/local/etc/customer-defect-triage/outer-dispatch-allowed-signers"
KEY_ID = "customer-defect-triage-outer-dispatch-v1"
PRINCIPAL = "customer-defect-triage-outer-dispatch"
NAMESPACE = "customer-defect-triage-outer-dispatch-v1"
REQUEST_KEYS = ("runId", "issueFingerprint", "issueKey", "lifecycleGeneration", "attemptId", "retryOfAttemptId", "provider", "model", "reasoning", "limits", "promptHash", "requestHash", "acceptedEvidenceIds", "sourceKind")
ACTUAL_KEYS = ("modelCallId", "timestamps", "timing", "tokens")
STREAM_RECORD_KEYS = ("schemaVersion", "stream", "manifestHash", *REQUEST_KEYS, *ACTUAL_KEYS, "resultHash", "recordIdentity", "payload", "cost")
MAX_SAFE_INTEGER = 9007199254740991

def canonical(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
def same(left, right):
    return canonical(left) == canonical(right)
def integer(value, expected):
    return type(value) is int and value == expected
def digest(value):
    return hashlib.sha256(value.encode("utf-8")).hexdigest()
def exact(value, keys):
    return isinstance(value, dict) and set(value) == set(keys)
def parse(value):
    def no_duplicates(pairs):
        result = {}
        for key, item in pairs:
            if key in result:
                raise ValueError("duplicate key")
            result[key] = item
        return result
    return json.loads(value, object_pairs_hook=no_duplicates)
def artifact(value):
    if not exact(value, ("bytes", "sha256")) or not isinstance(value["bytes"], str) or not HASH.fullmatch(value["sha256"]):
        raise ValueError("artifact")
    if digest(value["bytes"]) != value["sha256"]:
        raise ValueError("artifact hash")
    return parse(value["bytes"])
def allowed_signers():
    path = ALLOWED_SIGNERS_PATH if os.path.realpath(sys.argv[0]) == PRODUCTION_PATH else os.environ.get("AUTHORITY_VERIFIER_ALLOWED_SIGNERS_PATH", ALLOWED_SIGNERS_PATH)
    info = os.lstat(path)
    parents = Path(path).resolve().parents
    trusted_parents = all(stat.S_ISDIR(parent_info.st_mode) and parent_info.st_uid == 0 and not parent_info.st_mode & 0o022
                          for parent_info in (os.lstat(parent) for parent in parents))
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or (path == ALLOWED_SIGNERS_PATH and (os.path.realpath(path) != path or
       info.st_uid != 0 or info.st_mode & 0o022 or not trusted_parents)):
        raise ValueError("allowed signers ownership")
    parts = open(path, "rt", encoding="ascii").read().splitlines()
    if len(parts) != 1 or len(parts[0].split(" ")) != 4:
        raise ValueError("allowed signers")
    principal, option, key_type, encoded = parts[0].split(" ")
    if principal != PRINCIPAL or option != f'namespaces="{NAMESPACE}"' or key_type != "ssh-ed25519":
        raise ValueError("allowed signers")
    try:
        blob = base64.b64decode(encoded, validate=True)
    except Exception as error:
        raise ValueError("allowed signers") from error
    type_length = int.from_bytes(blob[:4], "big")
    key_offset = 4 + type_length
    key_length = int.from_bytes(blob[key_offset:key_offset + 4], "big")
    if blob[4:key_offset] != b"ssh-ed25519" or key_length != 32 or len(blob) != key_offset + 4 + key_length:
        raise ValueError("allowed signers")
    if blob[key_offset + 4:] == b"\x01" + (b"\x00" * 31):
        raise ValueError("small-order public key")
    return path
def ed25519(message, signature, key):
    try:
        armored = base64.b64decode(signature, validate=True)
    except Exception:
        return False
    with tempfile.NamedTemporaryFile() as signature_file:
        signature_file.write(armored)
        signature_file.flush()
        completed = subprocess.run(
            ["/usr/bin/ssh-keygen", "-Y", "verify", "-f", key, "-I", PRINCIPAL, "-n", NAMESPACE, "-s", signature_file.name],
            input=message, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False, timeout=2,
        )
    return completed.returncode == 0
def actual(value):
    times = value.get("timestamps", {}); timing = value.get("timing", {}); tokens = value.get("tokens", {})
    safe = lambda item: isinstance(item, int) and not isinstance(item, bool) and 0 <= item <= MAX_SAFE_INTEGER
    token = lambda item: exact(item, ("value", "reason", "source")) and ((safe(item["value"]) and item["reason"] is None and item["source"] in ("provider_usage", "adapter_measurement")) or (item["value"] is None and isinstance(item["reason"], str) and item["reason"] and item["source"] == "unavailable"))
    try: parsed_times = [datetime.datetime.fromisoformat(item.replace("Z", "+00:00")) for item in times.values()]
    except (AttributeError, ValueError): parsed_times = []
    return exact(value, ACTUAL_KEYS) and isinstance(value["modelCallId"], str) and value["modelCallId"] and exact(times, ("startedAt", "endedAt")) and len(parsed_times) == 2 and exact(timing, ("queuedMs", "executionElapsedMs", "resumeElapsedMs", "totalElapsedMs")) and all(safe(item) for item in timing.values()) and timing["totalElapsedMs"] == sum(timing[key] for key in ("queuedMs", "executionElapsedMs", "resumeElapsedMs")) and exact(tokens, ("inputTokens", "cachedInputTokens", "outputTokens", "reasoningTokens")) and all(token(item) for item in tokens.values())
def package_version(manifest):
    matched = REAL_E2_SCHEMA.fullmatch(manifest.get("schemaVersion", ""))
    if not matched or not manifest["schemaVersion"].endswith("manifest/" + matched.group(1)):
        raise ValueError("manifest")
    return matched.group(1)
def authority_valid(value, version):
    amendment = value.get("amendment", {}); seal = amendment.get("seal", {})
    expected = f"gates/stage-2/attempts/{version}/automated/A2/sanitized-observation-evidence.json"
    legacy = version == "v2" and amendment.get("version") == "stage-2-trust-amendment/v1" and seal.get("path") == "gates/stage-2/trust-amendment/seal.json"
    active = amendment.get("version") == f"stage-2-trust-amendment/{version}" and seal.get("path") == f"gates/stage-2/trust-amendments/{version}/seal.json"
    return exact(value, ("amendment", "candidateCommit", "candidateTree", "a2PromptArtifact", "versionBundle", "rateAuthority")) and exact(amendment, ("version", "seal", "successorCommit", "successorTree")) and (legacy or active) and exact(seal, ("path", "sha256")) and HASH.fullmatch(seal["sha256"] or "") and OID.fullmatch(amendment["successorCommit"] or "") and OID.fullmatch(amendment["successorTree"] or "") and OID.fullmatch(value["candidateCommit"] or "") and OID.fullmatch(value["candidateTree"] or "") and exact(value["a2PromptArtifact"], ("path", "sha256")) and value["a2PromptArtifact"]["path"] == expected and HASH.fullmatch(value["a2PromptArtifact"]["sha256"] or "") and exact(value["versionBundle"], ("id", "sha256")) and HASH.fullmatch(value["versionBundle"]["id"] or "") and HASH.fullmatch(value["versionBundle"]["sha256"] or "") and exact(value["rateAuthority"], ("path", "blob", "sha256")) and isinstance(value["rateAuthority"]["path"], str) and value["rateAuthority"]["path"] and OID.fullmatch(value["rateAuthority"]["blob"] or "") and HASH.fullmatch(value["rateAuthority"]["sha256"] or "")
def declared_outputs(version):
    return {name.replace(".json", "").replace("-", "_"): f"gates/stage-2/attempts/{version}/real/E2/{name}" for name in FILES}
def verify_attestation(dispatch, manifest):
    attestation = dispatch.get("externalDispatchAuthority")
    keys = ("schemaVersion", "algorithm", "keyId", "payload", "signature")
    if not exact(attestation, keys) or attestation["schemaVersion"] != "customer-defect-triage/outer-dispatch-attestation/v1" or attestation["algorithm"] != "sshsig-ed25519" or attestation["keyId"] != KEY_ID or not isinstance(attestation["signature"], str) or not re.fullmatch(r"[A-Za-z0-9+/]+={0,2}", attestation["signature"]):
        raise ValueError("attestation")
    payload = attestation["payload"]
    required = ("candidateCommit", "candidateTree", "attemptId", "requestSha256", "manifestHash", "modelCallId", "timestamps", "timing", "tokens", "resultHash", "streamRecordHashes")
    hashes = payload.get("streamRecordHashes")
    if not exact(payload, required) or not actual({key: payload[key] for key in ("modelCallId", "timestamps", "timing", "tokens")}) or not HASH.fullmatch(payload["manifestHash"] or "") or not HASH.fullmatch(payload["resultHash"] or "") or not exact(hashes, ("trace", "cost", "journal")) or not all(HASH.fullmatch(value or "") for value in hashes.values()) or payload["candidateCommit"] != manifest["authority"]["candidateCommit"] or payload["candidateTree"] != manifest["authority"]["candidateTree"] or payload["attemptId"] != manifest["attemptId"] or payload["requestSha256"] != manifest["requestHash"] or payload["manifestHash"] != digest(canonical(manifest)):
        raise ValueError("attestation payload")
    if any(not same(dispatch[key], payload[key]) for key in ACTUAL_KEYS) or not ed25519(canonical(payload).encode(), attestation["signature"], allowed_signers()):
        raise ValueError("attestation signature")
def valid_cost(value):
    return exact(value, ("pricingStatus", "estimatedCostUsd", "billedCostUsd", "reason")) and same(value, {"pricingStatus": "unavailable", "estimatedCostUsd": None, "billedCostUsd": None, "reason": "PROVIDER_PRICING_UNAVAILABLE"})
def valid_payload(stream, record, manifest, result):
    payload = record["payload"]
    if stream == "trace":
        return exact(payload, ("outputSha256",)) and same(payload["outputSha256"], result["resultHash"]) and record["cost"] is None
    if stream == "cost":
        return exact(payload, ("tokenMeasurements", "rateAuthoritySha256")) and same(payload["tokenMeasurements"], result["tokens"]) and same(payload["rateAuthoritySha256"], manifest["authority"].get("rateAuthority", {}).get("sha256")) and HASH.fullmatch(payload["rateAuthoritySha256"] or "") and valid_cost(record["cost"])
    return exact(payload, ("consolidationSha256",)) and HASH.fullmatch(payload["consolidationSha256"] or "") and record["cost"] is None
def stream_records(files, verification, dispatch, manifest, result, version, manifest_hash):
    records = {}
    for stream in ("trace", "cost", "journal"):
        join = files[f"{stream}-join.json"]; record = join.get("record"); receipt = join.get("receipt")
        payload_keys = ("outputSha256",) if stream == "trace" else ("tokenMeasurements", "rateAuthoritySha256") if stream == "cost" else ("consolidationSha256",)
        identity = record.get("recordIdentity", {})
        expected_path = f"gates/stage-2/attempts/{version}/real/durable-records/{manifest['attemptId']}/{stream}.json"
        if not exact(join, ("schemaVersion", "stream", "record", "receipt")) or join["schemaVersion"] != f"customer-defect-triage/real-e2-stream-join/{version}" or join["stream"] != stream or not exact(record, STREAM_RECORD_KEYS) or not exact(receipt, ("schemaVersion", "stream", "writeId", "recordHash")) or record["schemaVersion"] != f"customer-defect-triage/real-e2-stream-record/{version}" or record["stream"] != stream or record["manifestHash"] != manifest_hash or record["attemptId"] != manifest["attemptId"] or record["resultHash"] != result["resultHash"] or any(not same(record[key], manifest[key]) for key in REQUEST_KEYS) or not actual({key: record[key] for key in ACTUAL_KEYS}) or not exact(identity, ("path", "writer", "recordSha256")) or identity["path"] != expected_path or identity["writer"] != "authenticated_outer_orchestrator" or not HASH.fullmatch(identity["recordSha256"] or "") or not exact(record["payload"], payload_keys) or not valid_payload(stream, record, manifest, result) or receipt["schemaVersion"] != f"customer-defect-triage/real-e2-stream-receipt/{version}" or receipt["stream"] != stream or receipt["writeId"] != f"{manifest['attemptId']}:{stream}" or receipt["recordHash"] != digest(canonical(record)) or any(not same(record[key], result[key]) for key in ACTUAL_KEYS): raise ValueError("stream joins")
        records[stream] = receipt["recordHash"]
    if not all(HASH.fullmatch(value or "") for value in records.values()) or not same(verification["streamRecordHashes"], records) or not same(dispatch["externalDispatchAuthority"]["payload"]["streamRecordHashes"], records): raise ValueError("stream joins")
    return records
def verify_package(payload):
    if not exact(payload, ("candidateCommit", "candidateTree", "artifacts", "identifiers")) or not exact(payload["artifacts"], FILES):
        raise ValueError("package cardinality")
    files = {name: artifact(payload["artifacts"][name]) for name in FILES}
    manifest, dispatch, result = files["manifest.json"], files["dispatch-receipt.json"], files["validated-result.json"]
    verification, approval = files["verification.json"], files["approval.json"]
    accepted = manifest.get("acceptedEvidenceIds")
    version = package_version(manifest)
    body_free_id = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$")
    if not authority_valid(manifest.get("authority", {}), version) or not same(manifest.get("declaredOutputs"), declared_outputs(version)) or not HASH.fullmatch(manifest.get("requestHash", "")) or not isinstance(manifest.get("attemptId"), str) or not integer(manifest.get("lifecycleGeneration"), 1) or not isinstance(accepted, list) or not accepted or len(accepted) != len(set(accepted)) or not all(isinstance(item, str) and body_free_id.fullmatch(item) for item in accepted):
        raise ValueError("manifest")
    if not same(payload["candidateCommit"], manifest["authority"]["candidateCommit"]) or not same(payload["candidateTree"], manifest["authority"]["candidateTree"]) or not same(payload["identifiers"], {"attemptId": manifest["attemptId"]}):
        raise ValueError("candidate")
    manifest_hash = digest(canonical(manifest))
    if dispatch.get("schemaVersion") != f"customer-defect-triage/real-e2-dispatch-receipt/{version}" or dispatch.get("manifestHash") != manifest_hash or not actual({key: dispatch.get(key) for key in ("modelCallId", "timestamps", "timing", "tokens")}):
        raise ValueError("dispatch")
    verify_attestation(dispatch, manifest)
    result_payload = {key: result.get(key) for key in ("terminalDisposition", "observations", "unresolvedQuestions")}
    observations = result_payload["observations"]
    observation_ids = [item.get("evidenceId") for item in observations] if isinstance(observations, list) and all(isinstance(item, dict) for item in observations) else []
    valid_observations = len(observation_ids) == len(set(observation_ids)) and all(exact(item, ("evidenceId", "outcome", "confidence")) and
        item["evidenceId"] in accepted and item["outcome"] in ("confirmed", "rejected", "inconclusive") and
        isinstance(item["confidence"], (int, float)) and not isinstance(item["confidence"], bool) and 0 <= item["confidence"] <= 1
        for item in observations) if observation_ids else False
    if result.get("schemaVersion") != f"customer-defect-triage/real-e2-validated-result/{version}" or result.get("manifestHash") != manifest_hash or result.get("dispatchReceiptHash") != digest(canonical(dispatch)) or result.get("resultHash") != digest(canonical(result_payload)) or result.get("terminalDisposition") != "completed" or result.get("unresolvedQuestions") != [] or not actual({key: result.get(key) for key in ACTUAL_KEYS}) or not valid_observations or not same(dispatch["externalDispatchAuthority"]["payload"]["resultHash"], result["resultHash"]) or any(not same(result.get(key), dispatch[key]) for key in ACTUAL_KEYS):
        raise ValueError("result")
    expected_hashes = {name: digest(canonical(files[name])) for name in FILES[:8]}
    if not exact(verification, ("schemaVersion", "status", "manifestHash", "attemptId", "streamRecordHashes", "fileHashes")) or verification["schemaVersion"] != f"customer-defect-triage/real-e2-verification/{version}" or verification["status"] != "green" or verification["manifestHash"] != manifest_hash or verification["attemptId"] != manifest["attemptId"] or not same(verification["fileHashes"], expected_hashes):
        raise ValueError("verification")
    stream_records(files, verification, dispatch, manifest, result, version, manifest_hash)
    sanitization = files["sanitization-result.json"]
    scanned = {name: digest(canonical(files[name])) for name in FILES[:7]}
    resume = files["resume-receipt.json"]
    hashes = verification["streamRecordHashes"]
    if not exact(resume, ("schemaVersion", "manifestHash", "dispatchReceiptHash", "resultHash", "attemptId", "streamRecordHashes")) or resume["schemaVersion"] != f"customer-defect-triage/real-e2-resume-receipt/{version}" or resume["manifestHash"] != manifest_hash or resume["dispatchReceiptHash"] != digest(canonical(dispatch)) or resume["resultHash"] != digest(canonical(result)) or resume["attemptId"] != manifest["attemptId"] or not same(resume["streamRecordHashes"], hashes) or sanitization.get("schemaVersion") != f"customer-defect-triage/real-e2-sanitization-result/{version}" or sanitization.get("scannerVersion") != "customer-defect-triage/real-e2-sanitization-scan/v1" or sanitization.get("manifestHash") != manifest_hash or sanitization.get("attemptId") != manifest["attemptId"] or not same(sanitization.get("scannedFileHashes"), scanned) or not same(sanitization.get("findings"), []) or not integer(sanitization.get("residualFindingCount"), 0):
        raise ValueError("sanitization")
    if not exact(approval, ("schemaVersion", "status", "approvedBy", "manifestHash", "attemptId", "verificationSha256")) or approval["schemaVersion"] != f"customer-defect-triage/real-e2-approval/{version}" or approval["status"] != "approved" or approval["approvedBy"] != "xuyin" or approval["manifestHash"] != manifest_hash or approval["attemptId"] != manifest["attemptId"] or approval["verificationSha256"] != digest(canonical(verification)):
        raise ValueError("approval")
def verify_stage6_browser(payload):
    keys = ("candidateCommit", "candidateTree", "artifacts", "captureHashes")
    if not exact(payload, keys) and not exact(payload, (*keys[:3], "identifiers", keys[3])):
        raise ValueError("payload")
    artifacts = payload["artifacts"]
    if not exact(artifacts, ("playwright", "accessibilityManifest")):
        raise ValueError("artifacts")
    artifact(artifacts["playwright"])
    manifest = artifact(artifacts["accessibilityManifest"])
    accessibility = manifest.get("accessibility", {})
    if (manifest.get("schemaVersion") != "customer-defect-triage/playwright-capture-accessibility-manifest/v1"
            or not OID.fullmatch(payload["candidateCommit"] or "")
            or not OID.fullmatch(payload["candidateTree"] or "")
            or not same(manifest.get("candidateCommit"), payload["candidateCommit"])
            or not same(manifest.get("candidateTree"), payload["candidateTree"])
            or not same(manifest.get("playwrightReportSha256"), artifacts["playwright"]["sha256"])
            or not same(payload["captureHashes"], manifest.get("captures"))
            or not integer(accessibility.get("seriousFindingCount"), 0)
            or not integer(accessibility.get("criticalFindingCount"), 0)
            or not integer(accessibility.get("scanCount"), 11)):
        raise ValueError("stage6-browser")
def instant(value):
    try:
        parsed = datetime.datetime.fromisoformat(value.replace("Z", "+00:00")) if isinstance(value, str) else None
    except ValueError:
        parsed = None
    return parsed if parsed is not None and parsed.tzinfo is not None else None
def run_identity(value):
    return {key: value[key] for key in ("runId", "jenkinsControllerUrl", "jenkinsJobFullName", "jenkinsBuildNumber", "jenkinsQueueId")}
def valid_policy(value):
    versions = ("sourcePolicyVersion", "rosterPolicyVersion", "operatorPolicyVersion", "redactionProfileVersion")
    return (exact(value, ("schemaVersion", "approvedBy", *versions, "completenessRequired", "quarantineRequired", "approvedAt"))
            and value["schemaVersion"] == "customer-defect-triage/real-rollout-policy/v1" and value["approvedBy"] == "xuyin"
            and all(isinstance(value[key], str) and value[key] for key in versions)
            and value["completenessRequired"] is True and value["quarantineRequired"] is True and instant(value["approvedAt"]))
def valid_manifest_run(run, manifest):
    url, job = run.get("jenkinsControllerUrl"), run.get("jenkinsJobFullName")
    return (exact(run, ("runId", "trigger", "sourceKind", "scheduledAt", "jenkinsAuthority", "jenkinsControllerUrl",
                        "jenkinsJobFullName", "jenkinsBuildNumber", "jenkinsQueueId", "jenkinsBuildUrl",
                        "candidateCommit", "candidateTree", "versionBundleSha256"))
            and isinstance(run["runId"], str) and run["runId"] and run["trigger"] == "jenkins"
            and run["sourceKind"] == "real_scheduled_rollout" and run["jenkinsAuthority"] == "jenkins-controller-api/v1"
            and isinstance(url, str) and url.startswith("https://") and isinstance(job, str) and job
            and type(run["jenkinsBuildNumber"]) is int and run["jenkinsBuildNumber"] > 0
            and isinstance(run["jenkinsQueueId"], str) and run["jenkinsQueueId"]
            and isinstance(run["jenkinsBuildUrl"], str) and run["jenkinsBuildUrl"].startswith(f"{url}/job/")
            and same(run["candidateCommit"], manifest["candidateCommit"]) and same(run["candidateTree"], manifest["candidateTree"])
            and same(run["versionBundleSha256"], manifest["versionBundleSha256"]) and instant(run["scheduledAt"]))
def valid_receipt_run(receipt, manifest, policy):
    required = ("runId", "sourceKind", "status", "startedAt", "endedAt", "manifestSha256", "jenkinsAuthority",
                "jenkinsControllerUrl", "jenkinsJobFullName", "jenkinsBuildNumber", "jenkinsBuildUrl",
                "completeness", "redaction", "quarantine")
    started, ended, scheduled = instant(receipt.get("startedAt")), instant(receipt.get("endedAt")), instant(manifest.get("scheduledAt"))
    redaction, quarantine = receipt.get("redaction", {}), receipt.get("quarantine", {})
    return (isinstance(receipt, dict) and set(required) <= set(receipt) and receipt["runId"] == manifest["runId"]
            and receipt["sourceKind"] == "real_scheduled_rollout" and receipt["status"] == "completed"
            and receipt["jenkinsAuthority"] == manifest["jenkinsAuthority"]
            and receipt["jenkinsControllerUrl"] == manifest["jenkinsControllerUrl"]
            and receipt["jenkinsJobFullName"] == manifest["jenkinsJobFullName"]
            and receipt["jenkinsBuildNumber"] == manifest["jenkinsBuildNumber"]
            and receipt["jenkinsBuildUrl"] == manifest["jenkinsBuildUrl"]
            and started and ended and scheduled and scheduled <= started < ended
            and receipt["manifestSha256"] == digest(canonical(manifest))
            and exact(receipt.get("completeness"), ("complete",)) and receipt["completeness"]["complete"] is True
            and exact(redaction, ("profileVersion", "passed"))
            and redaction["profileVersion"] == policy["redactionProfileVersion"] and redaction["passed"] is True
            and exact(quarantine, ("required", "findingCount")) and quarantine["required"] is False
            and integer(quarantine["findingCount"], 0))
def verify_jenkins(payload):
    keys = ("candidateCommit", "candidateTree", "artifacts")
    if not exact(payload, keys) and not exact(payload, (*keys, "identifiers")):
        raise ValueError("payload")
    artifacts = payload["artifacts"]
    if not exact(artifacts, ("manifest", "receipt", "policy")):
        raise ValueError("artifacts")
    manifest, receipt, policy = artifact(artifacts["manifest"]), artifact(artifacts["receipt"]), artifact(artifacts["policy"])
    runs, receipt_runs = manifest.get("runs"), receipt.get("runs")
    run_ids = [run.get("runId") for run in runs] if isinstance(runs, list) else []
    if (not valid_policy(policy)
            or not exact(manifest, ("schemaVersion", "candidateCommit", "candidateTree", "versionBundleSha256", "approvedPolicySha256", "runs"))
            or manifest["schemaVersion"] != "customer-defect-triage/jenkins-rollout-manifest/v1"
            or not OID.fullmatch(payload["candidateCommit"] or "") or not OID.fullmatch(payload["candidateTree"] or "")
            or not same(manifest.get("candidateCommit"), payload["candidateCommit"])
            or not same(manifest.get("candidateTree"), payload["candidateTree"])
            or not HASH.fullmatch(manifest.get("versionBundleSha256") or "")
            or manifest.get("approvedPolicySha256") != digest(canonical(policy))
            or not run_ids or len(set(run_ids)) != len(run_ids)
            or not all(isinstance(run_id, str) and run_id for run_id in run_ids)
            or not all(valid_manifest_run(run, manifest) for run in runs)
            or not exact(receipt, ("schemaVersion", "candidateCommit", "candidateTree", "versionBundleSha256", "runManifestSha256", "runs"))
            or receipt["schemaVersion"] != "customer-defect-triage/jenkins-rollout-receipt/v1"
            or not same(receipt.get("candidateCommit"), manifest["candidateCommit"])
            or not same(receipt.get("candidateTree"), manifest["candidateTree"])
            or not same(receipt.get("versionBundleSha256"), manifest["versionBundleSha256"])
            or receipt.get("runManifestSha256") != digest(canonical(manifest))
            or not isinstance(receipt_runs, list) or [run.get("runId") for run in receipt_runs] != run_ids
            or not all(valid_receipt_run(left, right, policy) for left, right in zip(receipt_runs, runs))
            or ("identifiers" in payload and (not exact(payload["identifiers"], ("runs",))
                or not same(payload["identifiers"]["runs"], [run_identity(run) for run in runs])))):
        raise ValueError("jenkins")
def main():
    text = sys.stdin.read()
    if not text.endswith("\n") or text.count("\n") != 1:
        raise ValueError("framing")
    request = parse(text)
    if exact(request, ("schemaVersion", "authorityKind", "payload")) and request["schemaVersion"] == "customer-defect-triage/external-authority-request/v1" and request["authorityKind"] == "stage6-browser":
        verify_stage6_browser(request["payload"])
        sys.stdout.write(canonical({"schemaVersion": "customer-defect-triage/external-authority-decision/v1", "authorityKind": "stage6-browser", "payloadSha256": digest(canonical(request)), "decision": "approved"}) + "\n")
        return
    if exact(request, ("schemaVersion", "authorityKind", "payload")) and request["schemaVersion"] == "customer-defect-triage/external-authority-request/v1" and request["authorityKind"] == "jenkins":
        verify_jenkins(request["payload"])
        sys.stdout.write(canonical({"schemaVersion": "customer-defect-triage/external-authority-decision/v1", "authorityKind": "jenkins", "payloadSha256": digest(canonical(request)), "decision": "approved"}) + "\n")
        return
    if not exact(request, ("schemaVersion", "authorityKind", "payload")) or request["schemaVersion"] != "customer-defect-triage/external-authority-request/v1" or request["authorityKind"] != "real-e2":
        raise ValueError("request")
    verify_package(request["payload"])
    sys.stdout.write(canonical({"schemaVersion": "customer-defect-triage/external-authority-decision/v1", "authorityKind": "real-e2", "payloadSha256": digest(canonical(request)), "decision": "approved"}) + "\n")
if __name__ == "__main__":
    try:
        main()
    except Exception:
        sys.exit(3)
