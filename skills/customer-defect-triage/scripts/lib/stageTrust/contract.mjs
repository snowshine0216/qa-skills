import { canonicalJson } from "../canonical-json.mjs";
import { sha256 } from "../sha256.mjs";
import { validateApproval, validateBlobMap, validatePredecessor, validateSuccessor as validateSuccessorDocument, validateVerification } from "./authority.mjs";
export { validateApproval, validateBlobMap, validatePredecessor, validateVerification } from "./authority.mjs";
const fail = (code) => { throw new Error(code); };
const same = (left, right) => canonicalJson(left) === canonicalJson(right);
const keys = (value, expected) => value && typeof value === "object" && !Array.isArray(value) && same(Object.keys(value).sort(), [...expected].sort());
const frozenCopy = (value) => { const freeze = (item) => {
  if (item && typeof item === "object") Object.values(item).forEach(freeze); return item && typeof item === "object" ? Object.freeze(item) : item; }; return freeze(JSON.parse(canonicalJson(value))); };
const evidence = (entries) => Object.freeze(Object.fromEntries(
  entries.map(([id, paths, profile]) => [id, Object.freeze({ paths: Object.freeze(paths), profile })]),
));
const contract = (stage, automated, eyeball, stageEvidence) => Object.freeze({
  schemaVersion: "customer-defect-triage/stage-trust-contract/v1", stage,
  automated: Object.freeze(automated), eyeball: Object.freeze(eyeball),
  evidence: stageEvidence, nextStage: stage === 7 ? null : stage + 1,
});
export const text = (value) => `${canonicalJson(value)}\n`; export const digest = (value) => sha256(typeof value === "string" ? value : text(value));
export const oid = (value) => typeof value === "string" && /^[a-f0-9]{40}$/.test(value); export const hash = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
export const cutoverClosure = (value) => keys(value, ["unsafeMutationCount", "replayMismatchCount", "legacyNotifierOverlapCount"])
  && Object.values(value).every((count) => count === 0);
export const PRODUCTION_APPROVER = "xuyin"; const stage = (number, entries) => contract(number,
  entries.filter(([id]) => id.startsWith("A")).map(([id]) => id),
  entries.filter(([id]) => id.startsWith("E")).map(([id]) => id),
  evidence(entries),
);
export const STAGE_2_TRANSITION_CONTRACT = stage(2, [
    ["A1", ["automated/A1/vitest.json"], "stage2-a1-tests"],
    ["A2", ["automated/A2/vitest.json", "automated/A2/comment-author-facts.json", "automated/A2/full-comment-inventory.json"],
      "stage2-a2-tests-and-body-free-facts"],
    ["A3", ["automated/A3/vitest.json"], "stage2-a3-tests"],
    ["A4", ["automated/A4/evaluation.json"], "golden-adjudication"],
    ["A5", ["automated/A5/result.json"], "attempt-evidence"],
    ["E1", ["eyeball/E1/chronological-evidence.md", "eyeball/E1/comment-author-provenance.md"], "chronological-review"],
    ["E2", ["real/E2/verification.json", "real/E2/approval.json"], "real-outer-orchestrator"],
]);
export const STAGE_2_CONTRACT_V1 = stage(2, [
    ["A1", ["automated/A1/vitest.json"], "stage2-a1-tests"],
    ["A2", ["automated/A2/vitest.json", "automated/A2/comment-author-facts.json", "automated/A2/full-comment-inventory.json", "automated/A2/sanitized-observation-evidence.json"], "stage2-a2-tests-and-body-free-facts"],
    ["A3", ["automated/A3/vitest.json"], "stage2-a3-tests"], ["A4", ["automated/A4/evaluation.json"], "golden-adjudication"], ["A5", ["automated/A5/result.json"], "attempt-evidence"],
    ["E1", ["eyeball/E1/chronological-evidence.md", "eyeball/E1/comment-author-provenance.md"], "chronological-review"], ["E2", ["real/E2/verification.json", "real/E2/approval.json"], "real-outer-orchestrator-v2"],
]);
export const STAGE_2_CONTRACT_V2 = stage(2, [
  ["A1", ["attempts/v2/automated/A1/vitest.json"], "stage2-a1-tests"],
  ["A2", ["attempts/v2/automated/A2/vitest.json", "attempts/v2/automated/A2/comment-author-facts.json", "attempts/v2/automated/A2/full-comment-inventory.json", "attempts/v2/automated/A2/sanitized-observation-evidence.json"], "stage2-a2-tests-and-body-free-facts"],
  ["A3", ["attempts/v2/automated/A3/vitest.json"], "stage2-a3-tests"], ["A4", ["attempts/v2/automated/A4/evaluation.json"], "golden-adjudication"], ["A5", ["attempts/v2/automated/A5/result.json"], "attempt-evidence"],
  ["E1", ["attempts/v2/eyeball/E1/chronological-evidence.md", "attempts/v2/eyeball/E1/comment-author-provenance.md"], "chronological-review"],
  ["E2", ["attempts/v2/real/E2/verification.json", "attempts/v2/real/E2/approval.json"], "real-outer-orchestrator-v2"],
]);
export const STAGE_2_CONTRACT_V3 = stage(2, [["A1", ["attempts/v3/automated/A1/vitest.json"], "stage2-a1-tests"], ["A2", ["attempts/v3/automated/A2/vitest.json", "attempts/v3/automated/A2/comment-author-facts.json", "attempts/v3/automated/A2/full-comment-inventory.json", "attempts/v3/automated/A2/sanitized-observation-evidence.json"], "stage2-a2-tests-and-body-free-facts"], ["A3", ["attempts/v3/automated/A3/vitest.json"], "stage2-a3-tests"], ["A4", ["attempts/v3/automated/A4/evaluation.json"], "golden-adjudication"], ["A5", ["attempts/v3/automated/A5/result.json"], "attempt-evidence"],
  ["E1", ["attempts/v3/eyeball/E1/chronological-evidence.md", "attempts/v3/eyeball/E1/comment-author-provenance.md"], "chronological-review"], ["E2", ["attempts/v3/real/E2/verification.json", "attempts/v3/real/E2/approval.json"], "real-outer-orchestrator-v3"]]);
export const STAGE_2_CONTRACT = STAGE_2_CONTRACT_V3;
export const stage2ContractVariant = (version) => ({ v2: STAGE_2_CONTRACT_V2, v3: STAGE_2_CONTRACT_V3 })[version] ?? null;
export const STAGE_3_CONTRACT = stage(3, [
    ["A1", ["automated/A1/vitest.json"], "stage3-lifecycle-tests"], ["A2", ["automated/A2/vitest.json"], "stage3-summary-tests"],
    ["A3", ["automated/A3/vitest.json"], "stage3-recent-tests"], ["A4", ["automated/A4/vitest.json"], "stage3-outbox-tests"],
    ["A5", ["automated/A5/result.json"], "stage3-replay"],
    ["E1", ["eyeball/E1/lifecycle-review.md"], "stage3-lifecycle-review"],
]);
export const STAGE_4_CONTRACT = stage(4, [
    ["A1", ["automated/A1/vitest.json", "real-owner-evaluation/verification/result.json"],
      "stage4-owner-evaluation"],
    ["A2", ["automated/A2/vitest.json", "automated/A2/real-result.json"], "stage4-ranking"],
    ["A3", ["automated/A3/result.json"], "stage4-calibration"],
    ["A4", ["automated/A4/result.json"], "stage4-metrics"],
    ["A5", ["automated/A5/result.json"], "stage4-budget"],
    ["E1", (
      "eyeball/E1/ground-truth-review.md eyeball/E1/processing-review.md real-owner-evaluation/corpus/corpus-manifest.json " +
      "real-owner-evaluation/processor/raw-pre-roster-processor-evidence.jsonl approvals/final-eligible-roster.json " +
      "real-owner-evaluation/adjudication/adjudication-manifest.json real-owner-evaluation/frozen/frozen-evaluation-manifest.json"
    ).split(" "), "stage4-ground-truth-review"],
    ["E2", ["eyeball/E2/proposal-evaluation.md"], "stage4-proposal-review"],
]);
export const STAGE_5_CONTRACT = stage(5, [
    ["A1", ["automated/A1/vitest.json"], "stage5-a1-tests"], ["A2", ["automated/A2/vitest.json"], "stage5-a2-tests"],
    ["A3", ["automated/A3/vitest.json"], "stage5-a3-tests"],
    ["A4", ["knowledge-sync-report.json", "knowledge-sync-report.md"], "stage5-replay"],
    ["E1", ["examples/ready/summary.md", "examples/ready/draft.md"], "stage5-ready-review"],
    ["E2", ["examples/incomplete-and-reopened/summary.md"], "stage5-incomplete-reopened-review"],
]);
export const STAGE_6_CONTRACT = stage(6, [
    ["A1", ["automated/A1/vitest.json"], "stage6-view-tests"], ["A2", ["automated/A2/vitest.json"], "stage6-http-tests"],
    ["A3", ["automated/A3/result.json"], "stage6-operator"],
    ["A4", ["automated/A4/result.json"], "stage6-assignment-replay"],
    ["A5", ["@repository/output/playwright/customer-defect-triage/results.json",
      "@repository/output/playwright/customer-defect-triage/capture-accessibility-manifest.json"],
      "stage6-playwright"],
    ["A6", ["automated/A6/result.json"], "stage6-delivery-replay"],
    ["E1", ["eyeball/E1/browser-command-delivery-review.md"], "stage6-browser-review"],
    ["E2", ["approvals/operator-directory.json"], "stage6-operator-approval"],
]);
export const STAGE_7_CONTRACT = stage(7, [
    ["A1", ["automated/A1/result.json"], "stage7-operations"],
    ["A2", ["automated/A2/result.json"], "stage7-delivery"],
    ["A3", ["automated/A3/result.json"], "stage7-completeness"],
    ["A4", ["automated/A4/result.json"], "stage7-retention"],
    ["A5", ["automated/A5/result.json"], "stage7-simulation"],
    ["E1", (
      "eyeball/E1/rollout-dossier.md rollout/real/shadow/scope.json rollout/real/shadow/window.json rollout/real/shadow/evidence-manifest.json " +
      "rollout/real/shadow/approval.json rollout/real/canary/scope.json rollout/real/canary/window.json rollout/real/canary/evidence-manifest.json " +
      "rollout/real/canary/approval.json rollout/real/canary/delivery/teams-hourly-receipt.json rollout/real/canary/delivery/teams-daily-receipt.json " +
      "rollout/real/canary/delivery/feishu-daily-receipt.json " +
      "rollout/real/canary/delivery/rendered-payloads.md rollout/real/canary/delivery/inclusion-reconciliation.json " +
      "rollout/real/rollback-rehearsal/receipt.json rollout/real/rollback-rehearsal/approval.json " +
      "rollout/real/cutover/approval.json rollout/real/verification/result.json " +
      "rollout/real/jenkins/run-manifest.json rollout/real/jenkins/run-receipt.json rollout/real/policy/approval.json"
    ).split(" "), "stage7-rollout"],
]);
export const STAGE_CONTRACTS = Object.freeze(Object.fromEntries([STAGE_2_CONTRACT_V3, STAGE_3_CONTRACT, STAGE_4_CONTRACT,
  STAGE_5_CONTRACT, STAGE_6_CONTRACT, STAGE_7_CONTRACT].map((value) => [value.stage, value])));
export const stageContract = (stage) => STAGE_CONTRACTS[stage] ?? null;
export const gateRoot = (root) => `${root}/output/customer-defect-triage/gates`;
export const TRANSITION_FILES = Object.freeze([
  "predecessor.json", "successor.json", "contract.json", "verification.json", "approval.json", "seal.json",
]);
export const CAPSULE_FILES = Object.freeze(["contract.json", "verification.json", "approval.json", "seal.json"]);
const successorPath = (path) => `skills/customer-defect-triage/scripts/${path}`;
const SUCCESSOR_MODULES = [
  "stage-trust.mjs", "lib/stageTrust/authority.mjs", "lib/stageTrust/contract.mjs", "lib/stageTrust/core.mjs",
  "lib/stageTrust/entry.mjs", "lib/stageTrust/fs.mjs", "lib/stageTrust/gates.mjs", "lib/stageTrust/observation.mjs",
  "lib/stageTrust/profiles.mjs", "lib/stageTrust/publisher.py", "lib/stageTrust/registry.mjs", "lib/stageTrust/rollout.mjs", "lib/stageTrust/stage4.mjs",
  "lib/stageTrust/stage6.mjs", "lib/stageTrust/stage7.mjs", "lib/stageTrust/transition.mjs",
];
const SUCCESSOR_TESTS = [
  "test/stageTrust/gateCapsule.test.mjs", "test/stageTrust/trust.test.mjs", "test/stageTrust/gitFixtures.mjs",
  "test/stageTrust/evidenceFixtures.mjs", "test/stageTrust/capsuleFixtures.mjs", "test/stageTrust/transition.test.mjs",
  "test/stageTrust/entry.test.mjs", "test/stageTrust/profiles.test.mjs", "test/stageTrust/profileFixtures.mjs",
  "test/stageTrust/authority.test.mjs", "test/stageTrust/publisher.test.mjs", "test/stageTrust/rolloutFixtures.mjs",
];
export const SUCCESSOR_PATHS = Object.freeze(
  [...SUCCESSOR_MODULES, ...SUCCESSOR_TESTS].map(successorPath),
);
export const SUCCESSOR_CHANGED_PATHS = Object.freeze([
  "stage-trust.mjs", "lib/stageTrust/contract.mjs", "lib/stageTrust/core.mjs", "lib/stageTrust/fs.mjs", "lib/stageTrust/gates.mjs",
  "lib/stageTrust/publisher.py", "lib/stageTrust/stage6.mjs",
  "lib/stageTrust/transition.mjs", "test/stageTrust/authority.test.mjs", "test/stageTrust/entry.test.mjs", "test/stageTrust/gitFixtures.mjs",
  "test/stageTrust/profileFixtures.mjs", "test/stageTrust/publisher.test.mjs", "test/stageTrust/transition.test.mjs",
].map(successorPath));
export const STAGE5_CONTRACT_PATH = "docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md";
const STAGE5_DOCUMENTS = [
  "docs/superpowers/specs/2026-08-09-customer-defect-triage-page-design.md", "docs/design/customer-defect-triage/README.md",
  "docs/design/customer-defect-triage/stage-1-data-fidelity.md", "docs/design/customer-defect-triage/stage-2-comment-consolidation.md",
  "docs/design/customer-defect-triage/stage-3-lifecycle-notification-partitions.md", "docs/design/customer-defect-triage/stage-4-owner-shadow-evaluation.md",
];
export const STAGE5_BOUND_DOCS = Object.freeze(STAGE5_DOCUMENTS);
export const blob = (value) => value && value.type === "blob" && /^100(?:644|755)$/.test(value.mode) && oid(value.oid);
export const blobMap = (map) => Object.fromEntries(Object.entries(map).map(([path, value]) => [path, { ...value, type: "blob" }]));
export const transitionHashes = (docs, deps, verification = false) => {
  const hashText = deps.hashText ?? digest;
  return { predecessorSha256: hashText(docs.predecessor.bytes),
    successorSha256: hashText(docs.successor.bytes), contractSha256: hashText(docs.contract.bytes),
    ...(verification ? { verificationSha256: hashText(docs.verification.bytes) } : {}),
  };
};
export const validateCanonicalGateResult = (value, contract) =>
  keys(value, ["schemaVersion", "status", "candidateCommit", "candidateTree", "residualFindingCount", "metrics", "evidence"])
  && value.schemaVersion === "customer-defect-triage/stage-gate-result/v1"
  && value.status === "green" && oid(value.candidateCommit) && oid(value.candidateTree)
  && value.residualFindingCount === 0 && value.metrics && typeof value.metrics === "object"
  && same(Object.keys(value.evidence ?? {}).sort(), [...contract.automated, ...contract.eyeball].sort());
export const registryRecord = (id, kind, path, value = {}) => ({ id, kind, path, references: [], ...value });
const exactIds = (actual, expected) => Array.isArray(actual) && same(actual, expected) && new Set(actual).size === actual.length;
const validEvidence = (document) => keys(document.evidence, [...document.automated, ...document.eyeball])
  && [...document.automated, ...document.eyeball].every((id) => {
    const item = document.evidence[id];
    const validPath = (path) => typeof path === "string" && path.length > 0 && !path.startsWith("/") && !path.includes("..");
    return keys(item, ["paths", "profile"]) && typeof item.profile === "string"
      && item.profile.length > 0 && Array.isArray(item.paths)
      && new Set(item.paths).size === item.paths.length && item.paths.length > 0
      && item.paths.every(validPath);
  });
export const validateDeclaredStageContract = (document) => {
  const ids = [...(document.automated ?? []), ...(document.eyeball ?? [])];
  const valid = keys(document, ["schemaVersion", "stage", "automated", "eyeball", "evidence", "nextStage"])
    && document.schemaVersion === "customer-defect-triage/stage-trust-contract/v1"
    && Number.isInteger(document.stage) && document.stage >= 2 && document.stage <= 7
    && exactIds(document.automated, document.automated) && exactIds(document.eyeball, document.eyeball)
    && new Set(ids).size === ids.length && validEvidence(document)
    && (document.stage === 7 ? document.nextStage === null : document.nextStage === document.stage + 1);
  if (!valid) fail("INVALID_STAGE_CONTRACT");
  return frozenCopy(document);
};
export const validateStageContract = (document, expected = stageContract(document?.stage)) => {
  const valid = validateDeclaredStageContract(document);
  if (!same(valid, expected)) fail("INVALID_STAGE_CONTRACT");
  return expected;
};
export const validateNames = (names, expected, code) => {
  if (!Array.isArray(names) || new Set(names).size !== names.length
    || !same([...names].sort(), [...expected].sort())) fail(code);
  return Object.freeze([...names].sort());
};
export const parseClosedOptions = (args, options) => {
  const [verb, ...tail] = args;
  if (!Object.hasOwn(options, verb) || tail.length % 2) fail("INVALID_STAGE_TRUST_OPTIONS");
  const values = tail.reduce((result, key, index) => {
    if (index % 2) return result;
    const value = tail[index + 1];
    if (!options[verb].includes(key) || !value || Object.hasOwn(result, key)) fail("INVALID_STAGE_TRUST_OPTIONS");
    return { ...result, [key]: value };
  }, {});
  return Object.freeze({ verb, values: Object.freeze(values) });
};
export const validateSuccessor = (document) => validateSuccessorDocument(document, SUCCESSOR_PATHS);
