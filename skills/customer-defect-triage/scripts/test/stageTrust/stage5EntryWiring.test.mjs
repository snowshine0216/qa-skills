import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createStageTrustContexts } from "../../lib/stageTrust/commands/context.mjs";
import { entryAtProtectedBlob } from "../../lib/stageTrust/commands/entryAtProtectedBlob.mjs";
import { omitStage5Outputs } from "../../lib/stageTrust/commands/omitStage5Outputs.mjs";
import { SUCCESSOR_PATHS } from "../../lib/stageTrust/contract.mjs";
import { exactSuccessorBlobs } from "../../lib/stageTrust/entry.mjs";
import { schemaRecords, validateReferenceRegistry } from "../../lib/stageTrust/registry.mjs";
import { buildClosureRegistry } from "../../lib/stageTrust/transition.mjs";
import { sha256 } from "../../lib/sha256.mjs";
import { productionPromotion } from "../../stage-trust.mjs";

const approvedPredecessor = "a".repeat(40);
const descendantCommit = "c".repeat(40);
const root = "/tmp/stage-trust-stage5-wiring";
const gates = `${root}/output/customer-defect-triage/gates`;
const evidencePath = `${gates}/stage-2/automated/A2/sanitized-observation-evidence.json`;
const evidenceBody = JSON.stringify({
  authorPolicyPath: "skills/customer-defect-triage/config/comment-author-policy.json",
});
const evidenceRecord = {
  id: "stage-2:evidence:A2:0.json",
  kind: "evidence-artifact",
  path: evidencePath,
  sha256: sha256(evidenceBody),
  references: [],
};
const evidenceDeps = {
  safeRoot: root,
  commit: descendantCommit,
  hashText: sha256,
  readBound: async () => evidenceBody,
  entryAtCommit: async () => ({ oid: descendantCommit, mode: "100644" }),
};

const contexts = (productionPromotion) => createStageTrustContexts({
  fs: {},
  currentHead: descendantCommit,
  directory: `${root}/transition`,
  paths: {
    root,
    transition: `${root}/transition`,
    capsule: (stage) => `${gates}/stage-${stage}/gate-capsule`,
    stage5Predecessor: `${gates}/stage-5/preflight/stage-4-predecessor.json`,
  },
  approvedPredecessor,
  approvedStage1E1: {},
  productionPromotion,
});

describe("Stage 5 first-commit entry wiring", () => {
  it("remaps entryContext.productionPromotion commit to approvedPredecessor", async () => {
    const seen = [];
    const { entryContext, transitionDeps } = contexts(async (input) => {
      seen.push(input);
      return { remapped: input.commit };
    });
    await entryContext.productionPromotion({ commit: descendantCommit, predecessorSeal: `${gates}/stage-1/promotion/seal.json` });
    expect(seen).toEqual([expect.objectContaining({ commit: approvedPredecessor })]);
    expect(seen[0].commit).not.toBe(descendantCommit);
    await transitionDeps.validatePromotion({ commit: descendantCommit });
    expect(seen[1]).toEqual(expect.objectContaining({ commit: descendantCommit }));
  });

  it("skips evidence-artifact bodies so authorPolicyPath does not throw UNREGISTERED_REFERENCE", async () => {
    await expect(schemaRecords(root, [evidenceRecord], evidenceDeps)).resolves.toEqual([
      expect.objectContaining({ kind: "evidence-artifact", path: evidencePath }),
    ]);
    await expect(validateReferenceRegistry([evidenceRecord], [evidenceRecord], evidenceDeps))
      .resolves.toHaveLength(1);
  });

  it("drops Stage 5 predecessor and seal paths from the relocated-tree listing", async () => {
    const seal = `gates/promotion-seals/stage-5/${"b".repeat(64)}.json`;
    const wrapped = omitStage5Outputs({
      listBoundFiles: async () => ({ files: [
        "gates/stage-5/preflight/stage-4-predecessor.json", seal,
        "gates/stage-6/automated/A1/vitest.json", "unlisted-extra.json",
      ], snapshot: [] }),
    });
    await expect(wrapped.listBoundFiles(root)).resolves.toEqual({
      files: ["unlisted-extra.json"], snapshot: [],
    });
    expect(productionPromotion.toString()).toContain("omitStage5Outputs");
  });

  it("drops Stage 7 gate, runtime, and run paths from the relocated-tree listing", async () => {
    const wrapped = omitStage5Outputs({
      listBoundFiles: async () => ({ files: [
        "gates/stage-7/automated/A1/result.json",
        "runtime/version-bundles/promoted.json",
        "runs/run-2026-08-15T14/state.json",
        "unlisted-extra.json",
      ], snapshot: [] }),
    });
    await expect(wrapped.listBoundFiles(root)).resolves.toEqual({
      files: ["unlisted-extra.json"], snapshot: [],
    });
  });

  it("drops only the named top-level Stage 5 operational outputs", async () => {
    const wrapped = omitStage5Outputs({
      listBoundFiles: async () => ({ files: [
        "run-lease.json",
        "assignment/current.json",
        "run-lock/holder.json",
        "unlisted-extra.json",
      ], snapshot: [] }),
    });
    await expect(wrapped.listBoundFiles(root)).resolves.toEqual({
      files: ["unlisted-extra.json"], snapshot: [],
    });
  });

  it("accepts the Stage 2 amendment seal as a sibling authority root and still rejects a true orphan", async () => {
    const digest = "c".repeat(64);
    const record = (id, kind, path, references = []) => ({ id, kind, path, sha256: digest, references });
    const capsule = record("stage-4:capsule:seal.json", "capsule-document", `${gates}/stage-4/gate-capsule/seal.json`,
      ["stage-4:gate-result.json"]);
    const gate = record("stage-4:gate-result.json", "gate-result", `${gates}/stage-4/gate-result.json`);
    const amendment = record("stage-2:amendment-seal.json", "transition-seal", `${gates}/stage-2/trust-amendment/seal.json`);
    const forest = [capsule, gate, amendment];
    const orphan = record("orphan.json", "schema-reference", `${gates}/stage-4/orphan.json`);
    const registryDeps = { safeRoot: root, commit: descendantCommit, hashText: () => digest, readBound: async () => "{}",
      entryAtCommit: async () => ({ oid: descendantCommit, mode: "100644" }) };
    const gateCapsule = (stage) => ({ contract: {}, verification: { gateResultPath: `${gates}/stage-${stage}/gate-result.json`,
      gateResultSha256: digest, evidence: {} }, approval: {}, seal: {} });
    const closure = await buildClosureRegistry({ root, stages: [[2, gateCapsule(2)], [3, gateCapsule(3)], [4, gateCapsule(4)]],
      blobs: {}, deps: { hashText: () => digest, readBound: async () => "{}" } });
    expect(closure.roots).toEqual(["stage-4:capsule:seal.json", "stage-2:amendment-seal.json"]);
    await expect(validateReferenceRegistry(forest, forest, { ...registryDeps, rootIds: closure.roots })).resolves.toHaveLength(3);
    await expect(validateReferenceRegistry([...forest, orphan], [...forest, orphan], { ...registryDeps, rootIds: closure.roots }))
      .rejects.toThrow("ORPHAN_REFERENCE");
  });

  it("accepts a protected Stage 1 blob oid that differs at the Stage 4 tree and rejects a wrong recorded oid", async () => {
    const recorded = "cd4324ca57dfb1a891a2b09aa82282fa83917b3a";
    const stage4Oid = "4f12b8c146fc5f28f1de7af39dded5e698c7fd0b";
    const path = "skills/customer-defect-triage/scripts/cli.mjs";
    const blob = { id: `repository:${path}`, kind: "repository-blob", path, oid: recorded, mode: "100755", references: [] };
    const protectedBlobs = { [path]: { type: "blob", oid: recorded, mode: "100755" } };
    const lookup = async () => ({ oid: stage4Oid, mode: "100755" });
    const deps = { ...evidenceDeps, commit: "0450e975d1e8538a48e4e637506833a96df83cf3",
      entryAtCommit: entryAtProtectedBlob(protectedBlobs, lookup) };
    await expect(validateReferenceRegistry([blob], [blob], deps)).resolves.toHaveLength(1);
    await expect(validateReferenceRegistry([{ ...blob, oid: stage4Oid }], [{ ...blob, oid: stage4Oid }], deps))
      .rejects.toThrow("BOUND_HASH_MISMATCH");
    await expect(entryAtProtectedBlob({}, lookup)("0450e975d1e8538a48e4e637506833a96df83cf3", path))
      .resolves.toEqual({ oid: stage4Oid, mode: "100755" });
    const source = await readFile(fileURLToPath(new URL("../../lib/stageTrust/entry.mjs", import.meta.url)), "utf8");
    expect(source).toContain("entryAtProtectedBlob");
  });

  it("validates successor blobs at the Stage 4 commit and still pins bound docs to HEAD", async () => {
    const stage4 = "0450e975d1e8538a48e4e637506833a96df83cf3";
    const head = "aa74667c9428533e0169375a7be38f5a9489900c";
    const recorded = { oid: "a".repeat(40), mode: "100644", type: "blob" };
    const drifted = { oid: "b".repeat(40), mode: "100644", type: "blob" };
    const blobs = Object.fromEntries(SUCCESSOR_PATHS.map((path) => [path, recorded]));
    const seen = [];
    const fs = {
      entryAtCommit: async (commit, path) => {
        seen.push(commit);
        return commit === stage4 ? recorded : drifted;
      },
    };
    await expect(exactSuccessorBlobs(stage4, blobs, fs)).resolves.toBeUndefined();
    expect(new Set(seen)).toEqual(new Set([stage4]));
    await expect(exactSuccessorBlobs(head, blobs, fs)).rejects.toThrow("STAGE5_ENTRY_INVALID");
    const source = await readFile(fileURLToPath(new URL("../../lib/stageTrust/entry.mjs", import.meta.url)), "utf8");
    expect(source).toContain("exactSuccessorBlobs(predecessor.stage4Commit, predecessor.protectedBlobs, fs)");
    expect(source).toContain("exactBoundDocuments(currentHead, predecessor.boundDocuments, fs)");
    expect(source).toContain("exactContract(currentHead, predecessor.stage5Contract, fs)");
  });
});



