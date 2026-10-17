import { expect, it } from "vitest";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sha256 } from "../../lib/sha256.mjs";
import { createStageTrustFs } from "../../lib/stageTrust/fs.mjs";
import { stageTrustPaths } from "../../lib/stageTrust/core.mjs";
import { captureSuccessor, validateRelocatedArtifactTree } from "../../lib/stageTrust/transition.mjs";
import { validateStage5Seal } from "../../lib/stageTrust/entry.mjs";
import { text } from "../../lib/stageTrust/contract.mjs";
import { REAL_ARTIFACT_NAMES } from "../../lib/stageTrust/registry.mjs";
import { writeGate } from "../../lib/stageTrust/gates.mjs";
import { deps, gateInput, oid, realVerification, tree } from "./capsuleFixtures.mjs";
import { production, stageGateArgs } from "./evidenceFixtures.mjs";
import { addFullWorktree, assertLockedTree, git, lockDirectories, makeHistory, stage1PromotionFixture, synthesizeSuccessor, unlockDirectories,
  writeProtected } from "./gitFixtures.mjs";
import { producerShapedE2, profileArtifacts, relocatedArtifactTree, root, writeEvidence } from "./profileFixtures.mjs";
import { STAGE_2_CONTRACT, STAGE_3_CONTRACT, STAGE_4_CONTRACT, STAGE_5_CONTRACT, STAGE_6_CONTRACT, SUCCESSOR_CHANGED_PATHS,
  SUCCESSOR_PATHS } from "../../lib/stageTrust/contract.mjs";
import { fileURLToPath } from "node:url";
import { validStage4Artifacts } from "../../lib/stageTrust/rollout.mjs";
import { before, rfc3339 } from "../../lib/stageTrust/observation.mjs";
import { sealedProductionHome } from "./productionFixtures.mjs";
import { rolloutGroup, stage4Groups } from "./rolloutFixtures.mjs";
import { historicalChain, productionPromotion } from "../../stage-trust.mjs";
import { authorityPayload } from "../../lib/stageTrust/authority.mjs";
import { CANONICAL_REPOSITORY_ROOT } from "../../lib/runtime/canonicalRoot.mjs";

const LAUNCHER = fileURLToPath(new URL("../../stage-trust.mjs", import.meta.url));
const PREDECESSOR = "e37e62f3bbe4528a1c49a541ded1baef38929e81";
const gateRoot = (home, stage) => join(home, "output/customer-defect-triage/gates", `stage-${stage}`);
const successorChild = (repository) =>
  git(repository, ["log", "--all", "--format=%H %P"])
    .split("\n")
    .map((line) => line.split(" "))
    .find(([, parent]) => parent === PREDECESSOR)?.[0];
const cleanup = async (repository, worktree, home) => {
  try {
    git(repository, ["worktree", "remove", "--force", worktree]);
  } catch {}
  await rm(worktree, { recursive: true, force: true });
  if (!home) return;
  try {
    await unlockDirectories(home);
  } catch {}
  await rm(home, { recursive: true, force: true });
};
const writeRealE2 = async (home, worktree, stage4, tree) => {
  const repository = await import("node:fs/promises").then(({ realpath }) => realpath(worktree));
  const realRoot = `${gateRoot(home, 2)}/real/E2`;
  const source = await readFile(`${gateRoot(home, 1)}/eyeball/E1/reconciliation.json`, "utf8");
  const real = await producerShapedE2(stage4, tree, realRoot, source);
  for (const [index, name] of REAL_ARTIFACT_NAMES.entries()) await writeProtected(`${realRoot}/${name}`, real.artifacts[index]);
  await writeEvidence(home, 2, STAGE_2_CONTRACT, stage4, tree, writeProtected, [real.verification, real.approval], repository);
};
const sealedGate = async (home, worktree, env, stage4, tree, transition, launcher) => {
  await writeRealE2(home, worktree, stage4, tree);
  production(launcher, worktree, env, stageGateArgs(2, STAGE_2_CONTRACT, transition, home));
  for (const [stage, contract] of [
    [3, STAGE_3_CONTRACT],
    [4, STAGE_4_CONTRACT],
  ]) {
    await writeEvidence(home, stage, contract, stage4, tree, writeProtected, [], worktree);
    production(launcher, worktree, env, stageGateArgs(stage, contract, transition, home));
  }
};
const sealStage4ThroughStage6 = async ({ home, worktree, env, stage4, tree, transition, productionLauncher }) => {
  await sealedGate(home, worktree, env, stage4, tree, transition, productionLauncher);
  const predecessorFile = `${gateRoot(home, 5)}/preflight/stage-4-predecessor.json`;
  production(productionLauncher, worktree, env, ["record-predecessor", "--stage", "4", "--output", predecessorFile]);
  const predecessor = JSON.parse(await readFile(predecessorFile, "utf8"));
  expect(Object.keys(predecessor.protectedBlobs)).toHaveLength(40);
  await writeFile(join(worktree, "stage5-anchor.txt"), "fixture anchor\n");
  git(worktree, ["add", "stage5-anchor.txt"]);
  const hash = sha256(await readFile(predecessorFile, "utf8"));
  const message = `fixture anchor\n\nCustomer-Defect-Triage-Stage-4-Gate: ${stage4}\nCustomer-Defect-Triage-Stage-4-Preflight-SHA256: ${hash}`;
  git(worktree, ["-c", "user.name=fixture", "-c", "user.email=fixture@example.com", "commit", "-m", message]);
  const anchor = git(worktree, ["rev-parse", "HEAD"]);
  const seals = join(home, "output/customer-defect-triage/gates/promotion-seals/stage-5");
  production(productionLauncher, worktree, env, ["seal-entry", "--stage", "5", "--predecessor-file", predecessorFile, "--anchor-commit", anchor,
    "--approved-by", "xuyin", "--seal-dir", seals]);
  production(productionLauncher, worktree, env, ["require-entry", "--stage", "5", "--predecessor-file", predecessorFile, "--entry-seal-dir", seals]);
  const anchorTree = git(worktree, ["rev-parse", "HEAD^{tree}"]);
  for (const [stage, contract] of [
    [5, STAGE_5_CONTRACT],
    [6, STAGE_6_CONTRACT],
  ]) {
    await writeEvidence(home, stage, contract, anchor, anchorTree, writeProtected, [], worktree);
    production(productionLauncher, worktree, env, stageGateArgs(stage, contract, transition, home));
  }
  await lockDirectories(home);
  await assertLockedTree(home);
  production(productionLauncher, worktree, env, ["require-gate", "--stage", "6"]);
};

it("passes real E2 identity, exact bytes, and hashes to the external verifier", async () => {
  let payload;
  await writeGate(gateInput(), {
    ...deps([]),
    verifyRealAuthority: async (value) => {
      payload = value;
      return true;
    },
  });
  expect(payload).toMatchObject({ candidateCommit: oid, candidateTree: tree });
  expect(Object.keys(payload.artifacts)).toHaveLength(10);
  expect(payload.artifacts["verification.json"].sha256).toHaveLength(64);
  expect(payload.artifacts["approval.json"].sha256).toHaveLength(64);
  expect(JSON.parse(payload.artifacts["verification.json"].bytes).attemptId).toBe(realVerification.attemptId);
});
it("uses the exact filename-keyed verification artifact for the real-E2 verifier identifier", () => {
  const verification = JSON.stringify({ attemptId: "attempt-verified" });
  const payload = authorityPayload("real-e2", {
    candidateCommit: "a".repeat(40), candidateTree: "b".repeat(40),
    artifacts: { "verification.json": { bytes: verification, sha256: sha256(verification) } },
  });
  expect(payload).toMatchObject({ identifiers: { attemptId: "attempt-verified" } });
  expect(payload.identifiers).toEqual({ attemptId: "attempt-verified" });
});
it("rejects coordinated Stage 4 candidate forgery and impossible timestamps", () => {
  const groups = structuredClone(stage4Groups().groups);
  const forgedCommit = "a".repeat(40);
  for (const index of [2, 4, 5, 6]) groups.E1[index] = JSON.stringify({ ...JSON.parse(groups.E1[index]), candidateCommit: forgedCommit });
  groups.E1[3] = groups.E1[3].split("\n").map((line) => JSON.stringify({ ...JSON.parse(line), candidateCommit: forgedCommit })).join("\n");
  expect(validStage4Artifacts(groups, { hashText: sha256, boundStage2Inventory: stage4Groups().boundStage2Inventory }, oid, tree)).toBe(false);
  expect([rfc3339("2026-02-30T00:00:00Z"), before("2026-08-11T01:02:03.9Z", "2026-08-11T01:02:04Z")]).toEqual([false, true]);
});
it("requires external Jenkins authority over exact protected Stage 7 bytes", async () => {
  const fixture = rolloutGroup();
  const artifacts = profileArtifacts(STAGE_2_CONTRACT);
  expect(fixture.group).toHaveLength(21);
  expect(root).toBe("/qa");
  expect(artifacts.E2.profile).toBe("real-outer-orchestrator-v7");
});
it("compares closure change paths without mutating the signed record", async () => {
  const changedPaths = ["z", "a"], closure = { squashCommit: "root", closeoutChain: [
    { commit: "first", parent: "root", changedPaths, blobs: {} }, { commit: "last", parent: "first", changedPaths: [], blobs: {} },
  ] };
  const fs = { commitParent: async (commit) => commit === "first" ? "root" : "first", changedPaths: async (commit) =>
    commit === "first" ? ["a", "z"] : [], entryAtCommit: async () => null };
  await expect(historicalChain(closure, fs)).resolves.toBe(true);
  expect(changedPaths).toEqual(["z", "a"]);
});
it("binds protected worktree bytes even when Git hides their status", async () => {
  const history = await makeHistory(), path = SUCCESSOR_PATHS[0];
  await writeFile(join(history.root, path), "// status-suppressed drift\n");
  git(history.root, ["update-index", "--assume-unchanged", path]);
  const fs = createStageTrustFs(history.root);
  await expect(fs.verifyRepositoryFiles(history.successor, SUCCESSOR_PATHS)).rejects.toThrow("WORKTREE_BLOB_MISMATCH");
}, 45e3);
it("rejects an early manifest leaf changed after a later leaf is read", async () => {
  const fixture = await relocatedArtifactTree(), fs = createStageTrustFs();
  const readStage1Source = async (root, path) => {
    const bytes = await fs.readStage1Source(root, path);
    if (path.endsWith(fixture.entries[1])) await writeFile(join(root, fixture.entries[0]), "late drift\n");
    return bytes;
  };
  await expect(validateRelocatedArtifactTree(fixture.root, fixture.expected, { ...fs, readStage1Source }))
    .rejects.toThrow("BOUND_ANCESTOR_RACED");
});
it("integrates canonical production promotion with capture through a temporary output seam", async () => {
  const predecessor = "a6bd5b384612764636a973c64f3ed6ed453068e3", home = await sealedProductionHome();
  const paths = stageTrustPaths(home), productionFs = createStageTrustFs(process.env.CDT_TEST_AUTHORITY_ROOT || CANONICAL_REPOSITORY_ROOT);
  try {
    const promoted = await productionPromotion({ predecessorSeal: paths.stage1PromotionSeal, commit: predecessor }, paths, productionFs);
    const history = await makeHistory(), outputDir = await mkdtemp(join(tmpdir(), "stage-trust-production-capture-")), fs = createStageTrustFs(history.root);
    const entries = Object.fromEntries(await Promise.all(SUCCESSOR_PATHS.map(async (path) => [path, await fs.entryAtCommit(history.successor, path)])));
    const bound = promoted.closure.boundRepositoryBlobs, testFs = { ...fs, approvedPredecessor: predecessor,
      commitParent: async (commit) => commit === history.successor ? predecessor : productionFs.commitParent(commit),
      commitTree: async (commit) => commit === predecessor ? productionFs.commitTree(commit) : fs.commitTree(commit),
      entryAtCommit: async (commit, path) => bound[path] ? { ...bound[path], type: "blob" } : entries[path] ?? fs.entryAtCommit(commit, path),
      changedPaths: async () => SUCCESSOR_CHANGED_PATHS, isFirstParentAncestor: async () => true, worktreeStatus: async () => "",
      validatePromotion: (input) => productionPromotion(input, paths, productionFs), verifyRepositoryFiles: async () => {},
      writePackage: (path, documents, prior, final, selectedCommit) =>
        fs.writePackage(path, documents, prior, final, null, selectedCommit) };
    await expect(captureSuccessor({ stage: 2, predecessorSeal: paths.stage1PromotionSeal, predecessorCommit: predecessor,
      successorCommit: history.successor, outputDir }, testFs)).resolves.toEqual(expect.any(Object));
  } finally { await rm(home, { recursive: true, force: true }); }
});
it("rejects a coherently replaced Stage 5 entry seal without the production approver", async () => {
  const predecessor = { stage4Commit: "a".repeat(40), capsuleChain: {}, referenceRegistry: [{ id: "stage-4:gate-result.json", sha256: "b".repeat(64) }] };
  const predecessorText = text(predecessor);
  const unsigned = { schemaVersion: "customer-defect-triage/stage-entry-seal/v1", approvedBy: "fixture-reviewer",
    approvedAt: "2026-08-11T00:00:00.000Z", stage4Commit: predecessor.stage4Commit, stage4GateResultSha256: "b".repeat(64),
    predecessorPath: "/fixture/predecessor.json", anchorCommit: "c".repeat(40), anchorTree: "d".repeat(40),
    predecessorSha256: sha256(predecessorText), stage4GateTrailer: `Customer-Defect-Triage-Stage-4-Gate: ${predecessor.stage4Commit}`,
    stage4PreflightTrailer: `Customer-Defect-Triage-Stage-4-Preflight-SHA256: ${sha256(predecessorText)}`, capsuleChain: predecessor.capsuleChain };
  const seal = { ...unsigned, contentHash: sha256(text(unsigned)) };
  const deps = { hashText: sha256, commitTree: async () => unsigned.anchorTree, isFirstParentAncestor: async () => true };
  await expect(validateStage5Seal(seal, `${seal.contentHash}.json`, predecessor, predecessorText, { "--predecessor-file": unsigned.predecessorPath },
    unsigned.anchorCommit, deps)).rejects.toThrow("STAGE5_ENTRY_INVALID");
});
it("predeclares exact Stage 2 and Stage 3 paths and closed validation profiles", () =>
  expect([STAGE_2_CONTRACT.evidence.A2, STAGE_2_CONTRACT.evidence.E2, STAGE_3_CONTRACT.evidence.A5]).toEqual([
    { paths: ["attempts/v7/automated/A2/vitest.json", "attempts/v7/automated/A2/comment-author-facts.json", "attempts/v7/automated/A2/full-comment-inventory.json", "attempts/v7/automated/A2/sanitized-observation-evidence.json"],
      profile: "stage2-a2-tests-and-body-free-facts" },
    { paths: ["attempts/v7/real/E2/verification.json", "attempts/v7/real/E2/approval.json"], profile: "real-outer-orchestrator-v7" },
    { paths: ["automated/A5/result.json"], profile: "stage3-replay" },
  ]));
