import { dirname } from "node:path";
import { canonicalJson } from "../canonical-json.mjs";
import { sha256 } from "../sha256.mjs";
import { gateRoot, hash, oid, stage2AttemptVersion, stageContract } from "./contract.mjs";
const words = (value) => value.split(" ");
export const REAL_ARTIFACT_NAMES_V1 = Object.freeze(words("manifest.json dispatch-receipt.json validated-result.json resume-receipt.json trace-join.json cost-join.json journal-join.json sanitization-result.json"));
export const REAL_ARTIFACT_SCHEMAS_V1 = Object.freeze(words("observation-spawn-manifest observation-dispatch-receipt observation-result observation-resume-state observation-stream-write-receipt observation-stream-write-receipt observation-stream-write-receipt sanitized-evidence-manifest").map((name) => `customer-defect-triage/${name}/v1`));
export const REAL_ARTIFACT_NAMES = Object.freeze([...REAL_ARTIFACT_NAMES_V1, "verification.json", "approval.json"]);
export const REAL_ARTIFACT_SCHEMAS = Object.freeze(words("real-e2-manifest real-e2-dispatch-receipt real-e2-validated-result real-e2-resume-receipt real-e2-stream-join real-e2-stream-join real-e2-stream-join real-e2-sanitization-result real-e2-verification real-e2-approval").map((name) => `customer-defect-triage/${name}/v2`));
export const STAGE6_CAPTURES = Object.freeze(words("triage-desktop.png triage-medium.png triage-mobile.png summary.png needs-human-review.png "
  + "assignment-pending.png stale-revision.png assignment-confirmed.png corrected-proposal.png no-proposal.png processed-non-triage.png"));
export const STAGE6_JOURNEYS = Object.freeze(STAGE6_CAPTURES.map((name) => name.replace(".png", "")));
export const STAGE_TRUST_TEST_FILES = Object.freeze({
  "stage2-a1-tests": words("skills/customer-defect-triage/scripts/test/stage-promotion-seal.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/trust.test.mjs "
    + "skills/customer-defect-triage/scripts/test/stageTrust/gateCapsule.test.mjs"),
  "stage2-a2-tests": words("skills/customer-defect-triage/scripts/test/author-kind.test.mjs skills/customer-defect-triage/scripts/test/comment-author-facts.test.mjs"),
  "stage2-a3-tests": words("skills/customer-defect-triage/scripts/test/observation-spawn.test.mjs skills/customer-defect-triage/scripts/test/observation/schema-validation.test.mjs skills/customer-defect-triage/scripts/test/observation-resume.test.mjs skills/customer-defect-triage/scripts/test/triage-reducer.test.mjs"),
  "stage3-lifecycle-tests": words("lifecycle-generation.test.mjs meaningful-progress.test.mjs"),
  "stage3-summary-tests": ["triage-summaries.test.mjs"],
  "stage3-recent-tests": ["recent-assignment.test.mjs"],
  "stage3-outbox-tests": words("notification-delta.test.mjs notification-outbox.test.mjs"),
  "stage4-owner-tests": words("roster-policy.test.mjs processed-by.test.mjs owner-adjudication.test.mjs"),
  "stage4-ranking-tests": words("eligible-ranking.test.mjs proposal-decision.test.mjs"),
  "stage5-a1-tests": words("closed-record.test.mjs closed-inventory.test.mjs"),
  "stage5-a2-tests": ["knowledge-readiness.test.mjs"],
  "stage5-a3-tests": words("knowledge-sync.test.mjs customerDefectRecordValidator.test.mjs rawCollector.test.mjs"),
  "stage6-view-tests": words("triage-view-model.test.mjs summary-view-model.test.mjs journal-view-model.test.mjs"),
  "stage6-http-tests": ["http-server.test.mjs"],
});
export const fail = (code) => { throw new Error(code); };
export const same = (left, right) => canonicalJson(left) === canonicalJson(right);
export const exactValues = (values, want) => Array.isArray(values) && same([...values].sort(), [...want].sort()) && new Set(values).size === values.length;
const RFC3339 = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.\d+)?Z$/;
export const validIsoTimestamp = (value) => {
  const match = typeof value === "string" ? value.match(RFC3339) : null;
  if (!match || Number.isNaN(Date.parse(value))) return false;
  const parts = match.slice(1).map(Number);
  const instant = new Date(Date.UTC(parts[0], parts[1] - 1, ...parts.slice(2)));
  const actual = [instant.getUTCFullYear(), instant.getUTCMonth() + 1, instant.getUTCDate(),
    instant.getUTCHours(), instant.getUTCMinutes(), instant.getUTCSeconds()];
  return same(parts, actual);
};
export const fields = (value, expected) => value && typeof value === "object" && !Array.isArray(value) && same(Object.keys(value).sort(), [...expected].sort());
export const gateResultPath = (root, stage, contract = null) => {
  const version = stage === 2 ? stage2AttemptVersion(contract) : null;
  return version ? `${gateRoot(root)}/stage-2/attempts/${version}/gate-result.json` : `${gateRoot(root)}/stage-${stage}/gate-result.json`;
};
export const evidenceMap = (items) => Object.fromEntries(items.map(({ id, profile, artifacts }) => [id, { profile, artifacts }]));
export const generationId = ({ issueKey, lifecycleGeneration }) => `${issueKey}:${lifecycleGeneration}`;
const evidencePath = (root, stage, path) => path.startsWith("@repository/") ? path.slice("@repository/".length) : `${gateRoot(root)}/stage-${stage}/${path}`;
export const validGateEvidence = (evidence, contract, next, root) => {
  const ids = [...contract.automated, ...contract.eyeball];
  const valid = Object.entries(contract.evidence).every(([id, spec]) => {
    const group = evidence?.[id];
    return fields(group, ["profile", "artifacts"]) && group.profile === spec.profile
      && group.artifacts.length === spec.paths.length && spec.paths.every((path, index) =>
        fields(group.artifacts[index], ["path", "sha256"])
        && group.artifacts[index].path === evidencePath(root, contract.stage, path)
        && hash(group.artifacts[index].sha256));
  });
  return same(Object.keys(evidence ?? {}).sort(), ids.sort()) && valid
    && same(next, contract.nextStage === null ? null : stageContract(contract.nextStage));
};
const authority = (value, root, found = { paths: new Set(), references: new Set() }, relativeBase = null, relativeAllowed = false) => {
  if (Array.isArray(value)) return value.reduce(
    (state, item) => authority(item, root, state, relativeBase, relativeAllowed), found);
  if (!value || typeof value !== "object") return found;
  Object.entries(value).forEach(([key, item]) => {
    const path = /paths?$/i.test(key);
    const reference = /references?$/i.test(key);
    if (!path && !reference) return key === "nextContract" ? undefined : authority(item, root, found, relativeBase, relativeAllowed);
    if (path && item === null && /^real(?:Evidence|Approval)Path$/.test(key)) return;
    const values = Array.isArray(item) ? item : [item];
    if (!values.length || values.some((value) => typeof value !== "string" || !value)) fail(`UNREGISTERED_REFERENCE:${key}`);
    if (reference) values.forEach((value) => found.references.add(value));
    else values.forEach((value) => {
        const absolute = value.startsWith("/") ? value : relativeAllowed && relativeBase && !value.includes("..")
          ? `${relativeBase}/${value}` : null;
        const insideRoot = absolute === gateRoot(root) || absolute?.startsWith(`${gateRoot(root)}/`);
        if (!absolute || absolute.includes("/../") || !insideRoot) fail("UNREGISTERED_REFERENCE");
        found.paths.add(absolute);
      });
  });
  return found;
};
const cyclic = (records) => {
  const byId = new Map(records.map((record) => [record.id, record]));
  const seen = new Set();
  const active = new Set();
  const visit = (id) => {
    if (active.has(id)) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    active.add(id);
    const result = byId.get(id).references.some(visit);
    active.delete(id);
    return result;
  };
  return records.some((record) => visit(record.id));
};
const reachable = (records, roots) => {
  const byId = new Map(records.map((record) => [record.id, record]));
  const seen = new Set();
  const visit = (id) => {
    if (seen.has(id)) return;
    seen.add(id);
    byId.get(id)?.references.forEach(visit);
  };
  roots.forEach(visit);
  return seen;
};
const validRecord = async (record, deps) => {
  const standardFields = ["id", "kind", "path", "sha256", "references"];
  if (record.kind === "promotion-gate-result") return fields(record, standardFields) && hash(record.sha256);
  if (["repository-blob", "immutable-contract"].includes(record.kind)) {
    const entry = await deps.entryAtCommit(deps.commit, record.path);
    const blobFields = ["id", "kind", "path", "oid", "mode", "references"];
    const expected = record.kind === "immutable-contract" ? [...blobFields.slice(0, -1), "type", "sha256", "references"] : blobFields;
    return fields(record, expected) && (record.kind !== "immutable-contract" || record.type === "blob")
      && oid(record.oid) && /^100(?:644|755)$/.test(record.mode) && (!record.sha256 || hash(record.sha256))
      && entry?.oid === record.oid && entry?.mode === record.mode;
  }
  return fields(record, standardFields) && hash(record.sha256) && deps.hashText(await deps.readBound(deps.safeRoot, record.path)) === record.sha256;
};
export const validateReferenceRegistry = async (registry, expected, deps) => {
  if (!Array.isArray(registry) || new Set(registry.map((item) => item?.id)).size !== registry.length) fail("DUPLICATE_LOGICAL_ID");
  if (!same(registry, expected)) fail("UNREGISTERED_REFERENCE");
  const ids = new Set(registry.map((item) => item.id));
  const paths = registry.map((item) => item.path);
  if (new Set(paths).size !== paths.length) fail("DUPLICATE_REFERENCE_PATH");
  if (registry.some((item) => !Array.isArray(item.references)
    || new Set(item.references).size !== item.references.length
    || item.references.some((id) => !ids.has(id)))) fail("UNREGISTERED_REFERENCE");
  if (cyclic(registry)) fail("CYCLE_REFERENCE");
  const roots = deps.rootIds ?? registry.filter((item) => !registry.some((other) => other.references.includes(item.id))).map((item) => item.id);
  if (reachable(registry, roots).size !== registry.length) fail("ORPHAN_REFERENCE");
  const scans = await Promise.all(registry
    .filter(({ path, kind }) => path.endsWith(".json") && kind !== "promotion-gate-result" && kind !== "evidence-artifact")
    .map(async (record) => {
        let value;
        try { value = JSON.parse(await deps.readBound(deps.safeRoot, record.path)); } catch { fail("MALFORMED_REGISTERED_JSON"); }
        const base = record.kind === "capsule-document" ? dirname(dirname(record.path)) : null;
        return authority(value, deps.safeRoot, undefined, base, record.path.endsWith("/contract.json"));
      }));
  if (scans.some(({ paths: found, references }) => [...found].some((path) => !paths.includes(path))
    || [...references].some((id) => !ids.has(id)))) fail("UNREGISTERED_REFERENCE");
  if (!(await Promise.all(registry.map((record) => validRecord(record, deps)))).every(Boolean)) fail("BOUND_HASH_MISMATCH");
  return Object.freeze(registry.map((record) => Object.freeze({ ...record, references: Object.freeze([...record.references]) })));
};
const capsuleReferences = (stage, name, capsule, blobIds) => {
  const prefix = `stage-${stage}:capsule:`;
  if (name === "contract.json") return stage === 2 ? blobIds : [];
  if (name === "verification.json") {
    const evidence = Object.entries(capsule.verification.evidence).flatMap(([id, value]) =>
      value.artifacts.map((_, index) => `stage-${stage}:evidence:${id}:${index}.json`));
    const seals = stage === 2 ? ["stage-1:promotion-seal.json", "stage-2:successor-seal.json"] : [];
    return [prefix + "contract.json", `stage-${stage}:gate-result.json`, ...evidence, ...seals];
  }
  if (name === "approval.json") return [prefix + "contract.json", prefix + "verification.json"];
  const previousSeal = stage > 2 ? [`stage-${stage - 1}:capsule:seal.json`] : [];
  return [prefix + "contract.json", prefix + "verification.json", prefix + "approval.json", ...previousSeal];
};
const capsuleRecord = async (root, stage, capsule, key, deps, blobIds, stage5Contract, boundDocuments) => {
  const name = `${key}.json`;
  const path = `${gateRoot(root)}/stage-${stage}/gate-capsule/${name}`;
  const bound = stage === 4 && name === "seal.json" && stage5Contract;
  const references = [...capsuleReferences(stage, name, capsule, blobIds),
    ...(bound ? ["stage-5:immutable-contract.md", ...Object.keys(boundDocuments).map((item) => `repository:${item}`)] : [])];
  return { id: `stage-${stage}:capsule:${name}`, kind: "capsule-document", path, sha256: deps.hashText(await deps.readBound(root, path)), references };
};
export const documentRecords = async (root, stages, deps, blobIds, stage5Contract, docs) => Promise.all(stages
  .flatMap(([stage, capsule]) => Object.keys(capsule).map((key) => capsuleRecord(root, stage, capsule, key, deps, blobIds, stage5Contract, docs))));
export const schemaRecords = async (root, records, deps) => {
  const known = new Map(records.map((record) => [record.path, record]));
  const links = new Map();
  const declared = new Map();
  const queue = [...records];
  while (queue.length) {
    const record = queue.shift();
    if (!record.path.endsWith(".json") || record.kind === "promotion-gate-result" || record.kind === "evidence-artifact") continue;
    let value;
    try { value = JSON.parse(await deps.readBound(root, record.path)); } catch { fail("MALFORMED_REGISTERED_JSON"); }
    const base = record.kind === "capsule-document" ? dirname(dirname(record.path)) : null;
    const found = authority(value, root, undefined, base, record.path.endsWith("/contract.json"));
    const paths = [...found.paths].filter((path) => path !== record.path);
    for (const path of paths) {
      if (known.has(path)) continue;
      const nested = { id: `schema:${path}`, kind: "schema-reference", path, sha256: deps.hashText(await deps.readBound(root, path)), references: [] };
      known.set(path, nested);
      queue.push(nested);
    }
    links.set(record.path, [...paths.map((path) => known.get(path).id), ...found.references]);
    declared.set(record.path, found.references);
  }
  const ids = new Set([...known.values()].map(({ id }) => id));
  const missing = [...declared.values()].flatMap((references) => [...references]).find((id) => !ids.has(id));
  if (missing) fail(`UNREGISTERED_REFERENCE:${missing}`);
  return [...known.values()].map((record) => ({ ...record, references: [...new Set([...record.references, ...(links.get(record.path) ?? [])])] }));
};
