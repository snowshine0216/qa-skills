import { sha256 } from "../../sha256.mjs";
import { canonicalJson } from "../../canonical-json.mjs";
import { validFinalV2Package } from "../../realEvidence/v2/staged.mjs";
import { validV2Prompt } from "../../realEvidence/v2/bundle.mjs";
import { REAL_ARTIFACT_NAMES } from "../registry.mjs";

const parse = (bytes) => { try { return JSON.parse(bytes); } catch { throw new Error("REAL_E2_INVALID"); } };
const e2 = (root, version) => `${root}/output/customer-defect-triage/gates/stage-2/attempts/${version}/real/E2`;
const requestHash = (artifact) => sha256(canonicalJson({ promptHash: artifact.promptHash, promptInput: artifact.promptInput,
  provider: "codex", model: "gpt-5.6-terra", reasoning: "medium" }));
const validA2Binding = (artifact, manifest, bytes) => artifact && artifact.schemaVersion === "customer-defect-triage/sanitized-observation-evidence/v1"
  && validV2Prompt(artifact.promptInput) && Array.isArray(artifact.acceptedEvidenceIds)
  && canonicalJson(artifact.acceptedEvidenceIds) === canonicalJson(artifact.promptInput.evidence.map(({ evidenceId }) => evidenceId))
  && artifact.promptHash === sha256(canonicalJson(artifact.promptInput)) && sha256(bytes) === manifest.authority.a2PromptArtifact.sha256
  && manifest.promptHash === artifact.promptHash && manifest.requestHash === requestHash(artifact)
  && canonicalJson(manifest.acceptedEvidenceIds) === canonicalJson(artifact.acceptedEvidenceIds);
const matchingSeal = (authority, version) => authority?.amendment?.version === `stage-2-trust-amendment/${version}`
  && authority.amendment.seal?.path === `gates/stage-2/trust-amendments/${version}/seal.json`
  && /^[a-f0-9]{64}$/.test(authority.amendment.seal?.sha256);
export const validateAmendmentE2 = async ({ root, evidencePath, approval, candidateCommit, candidateTree, amendmentSealSha256, evidence }, deps) => {
  const version = "v5", directory = e2(root, version), expected = REAL_ARTIFACT_NAMES;
  if (evidencePath !== `${directory}/verification.json` || approval !== `${directory}/approval.json`) throw new Error("GATE_WRITE_INVALID");
  const bytes = Object.fromEntries(await Promise.all(expected.map(async (name) => [name, await deps.readBound(root, `${directory}/${name}`)])));
  const files = Object.fromEntries(Object.entries(bytes).map(([name, value]) => [name, parse(value)]));
  const rate = await deps.loadRateAuthority?.(candidateCommit);
  const current = await deps.loadAmendmentAuthority?.(candidateCommit), manifestAuthority = files["manifest.json"].authority;
  const promptPath = `${root}/output/customer-defect-triage/${manifestAuthority?.a2PromptArtifact?.path}`;
  const [promptBytes, prompt] = await Promise.all([deps.readBound(root, promptPath), evidence?.A2?.artifacts?.find(({ path }) => path === promptPath)]);
  const manifest = files["manifest.json"];
  if (!rate || !validFinalV2Package({ files, rate }) || !current?.authority || !matchingSeal(current.authority, version) || !matchingSeal(manifestAuthority, version)
    || canonicalJson(manifestAuthority) !== canonicalJson(current.authority)) throw new Error("REAL_E2_INVALID");
  if (manifestAuthority.candidateCommit !== candidateCommit || manifestAuthority.candidateTree !== candidateTree
    || manifestAuthority.amendment.seal.sha256 !== amendmentSealSha256
    || prompt?.sha256 !== manifestAuthority.a2PromptArtifact.sha256 || !validA2Binding(parse(promptBytes), manifest, promptBytes)) throw new Error("REAL_E2_INVALID");
  const verificationSha256 = sha256(bytes["verification.json"]), approvalSha256 = sha256(bytes["approval.json"]);
  if (evidence?.E2?.artifacts?.[0]?.sha256 !== verificationSha256 || evidence?.E2?.artifacts?.[1]?.sha256 !== approvalSha256) throw new Error("REAL_E2_INVALID");
  const payload = { candidateCommit, candidateTree,
    artifacts: Object.fromEntries(Object.entries(bytes).map(([name, value]) => [name, { bytes: value, sha256: sha256(value) }])),
    identifiers: { attemptId: files["verification.json"].attemptId } };
  if (!(await deps.verifyRealAuthority?.(payload))) throw new Error("REAL_E2_EXTERNAL_AUTHORITY_INVALID");
  return Object.freeze({ verificationSha256, approvalSha256 });
};
