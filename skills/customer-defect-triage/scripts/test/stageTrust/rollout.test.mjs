import { expect, it } from "vitest";
import { runtimeFs } from "../../stage-trust.mjs";
import { validateEvidenceProfiles } from "../../lib/stageTrust/rollout.mjs";
import { oid, tree } from "./profileFixtures.mjs";
import { vitestReport } from "./evidenceFixtures.mjs";

it("propagates repositoryRoot through production evidence validation and fails when omitted", async () => {
  const fs = runtimeFs();
  const report = JSON.stringify(vitestReport("stage2-a1-tests", process.cwd()));
  const contract = { evidence: { A1: { profile: "stage2-a1-tests", paths: ["automated/A1/vitest.json"] } } };
  const evidence = { A1: { profile: "stage2-a1-tests", artifacts: [{ path: "/safe/automated/A1/vitest.json", sha256: fs.hashText(report) }] } };
  const deps = { ...fs, safeRoot: "/safe", readBound: async () => report };
  await expect(validateEvidenceProfiles(evidence, contract, deps, oid, tree)).resolves.toEqual({ A1: [report] });
  await expect(validateEvidenceProfiles(evidence, contract, { ...deps, repositoryRoot: undefined }, oid, tree)).rejects.toThrow("EVIDENCE_PROFILE_INVALID");
});
