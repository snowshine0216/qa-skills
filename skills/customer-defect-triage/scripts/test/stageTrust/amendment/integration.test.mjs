import { expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { SMALL_BINARY_TIMEOUT_MS } from "../../../../../../test-support/childTimeouts.mjs";
import { AMENDMENT_BASELINE_COMMIT, AMENDMENT_BASELINE_PATHS, AMENDMENT_PROTECTED_PATHS, AMENDMENT_SUCCESSOR_CHANGED_PATHS,
  createAmendmentDeps, historicalTransitionDeps, validatedAmendmentDescriptor } from "../../../lib/stageTrust/amendment/integration.mjs";
import { assertProtectedImportClosure } from "../../../lib/stageTrust/amendment/integration.mjs";
import { parseStageTrustArgs, routeStageTrustVerb, stageTrustPaths } from "../../../lib/stageTrust/core.mjs";

const oid = (char) => char.repeat(40);
const hash = (char) => char.repeat(64);
const SEALED_V1_SUCCESSOR = "18131d4dbf296f4785b4b59f98ff22e742027bfc";
const authority = Object.freeze({ amendment: {
  version: "stage-2-trust-amendment/v1", seal: { path: "gates/stage-2/trust-amendment/seal.json", sha256: hash("f") },
  successorCommit: oid("b"), successorTree: oid("c"), }, candidateCommit: oid("d"), candidateTree: oid("e"),
  a2PromptArtifact: { path: "gates/stage-2/attempts/v2/automated/A2/sanitized-observation-evidence.json", sha256: hash("d") },
  versionBundle: { id: hash("e"), sha256: hash("e") },
  rateAuthority: { path: "skills/customer-defect-triage/config/real-evidence/rate-authority-v2.json", blob: oid("f"), sha256: hash("a") },
});

it("declares the exact sealed v1 authority surface while baselining only leaves present at the feasible boundary", () => {
    expect(AMENDMENT_BASELINE_COMMIT).toBe("46bb577e82d8f4449ea46fdb618d4fceb7496450");
    expect(AMENDMENT_PROTECTED_PATHS).toEqual(expect.arrayContaining([
      "skills/customer-defect-triage/scripts/stage-trust.mjs",
      "skills/customer-defect-triage/scripts/lib/stage2-runtime.mjs",
      "skills/customer-defect-triage/scripts/lib/realEvidence/v2/lifecycle.mjs",
      "skills/customer-defect-triage/scripts/lib/promptAuthority/sanitizedObservationEvidence.mjs",
      "skills/customer-defect-triage/scripts/authorityVerifier/verifier.py",
      "skills/customer-defect-triage/scripts/test/authorityVerifier/verifier.test.mjs",
      "skills/customer-defect-triage/scripts/lib/stageTrust/amendment/topology.mjs",
      "skills/customer-defect-triage/scripts/cli.mjs",
      "lib/output.mjs",
      "skills/customer-defect-triage/scripts/test/stageTrust/amendment/integration.test.mjs",
      "skills/customer-defect-triage/config/comment-author-policy.json",
      "skills/customer-defect-triage/scripts/lib/author-kind.mjs",
      "skills/customer-defect-triage/scripts/lib/comment-author-facts.mjs",
      "skills/customer-defect-triage/scripts/lib/observation-prompt.mjs",
      "skills/customer-defect-triage/scripts/lib/observation-schema.mjs",
      "skills/customer-defect-triage/scripts/lib/version-bundle.mjs",
    ]));
    expect(AMENDMENT_BASELINE_PATHS).toEqual(expect.arrayContaining([
      "skills/customer-defect-triage/scripts/stage-trust.mjs",
      "skills/customer-defect-triage/scripts/lib/stageTrust/core.mjs",
    ]));
    expect(AMENDMENT_BASELINE_PATHS).not.toContain("skills/customer-defect-triage/scripts/lib/realEvidence/v2/lifecycle.mjs");
    expect(AMENDMENT_BASELINE_PATHS).toContain("skills/customer-defect-triage/scripts/lib/canonical-json.mjs");
    expect(AMENDMENT_PROTECTED_PATHS).toHaveLength(117);
    expect(AMENDMENT_BASELINE_PATHS).toHaveLength(85);
    expect(AMENDMENT_SUCCESSOR_CHANGED_PATHS).toHaveLength(61);
    expect(AMENDMENT_SUCCESSOR_CHANGED_PATHS).toEqual([...AMENDMENT_SUCCESSOR_CHANGED_PATHS].sort());
    expect(AMENDMENT_SUCCESSOR_CHANGED_PATHS).toContain("skills/customer-defect-triage/scripts/test/realEvidence/public-lifecycle.test.mjs");
    expect(AMENDMENT_SUCCESSOR_CHANGED_PATHS).toContain("skills/customer-defect-triage/scripts/lib/realEvidence/v2/bundle.mjs");
});

it("names only blobs that exist at the exact amendment baseline", () => {
    const baseline = new Set(execFileSync("git", ["ls-tree", "-r", "--name-only", AMENDMENT_BASELINE_COMMIT], {
      encoding: "utf8", timeout: SMALL_BINARY_TIMEOUT_MS,
    }).trim().split("\n"));
    expect(AMENDMENT_BASELINE_PATHS.filter((path) => !baseline.has(path))).toEqual([]);
});

it("binds amendment validation to the old immutable transition and returns only a matching v2 descriptor", async () => {
    const calls = [];
    const fs = {
      listFiles: async (directory) => [directory], readDocument: async (directory, name) => ({ text: `${directory}/${name}` }),
      commitParent: async () => oid("a"), commitTree: async () => oid("c"), changedPaths: async () => [],
      entryAtCommit: async () => null, isFirstParentAncestor: async () => true, worktreeStatus: async () => "",
      hashText: () => hash("a"), assertSafePath: async (_root, directory) => calls.push(directory),
      writePackage: async () => undefined,
    };
    const paths = { root: "/canonical", transition: "/canonical/old", amendment: "/canonical/new" };
    const deps = createAmendmentDeps({ fs, paths, transitionDeps: {}, validateOldTransition: async (commit) => {
      calls.push(commit); return { successorCommit: oid("f") };
    } });
    await deps.validateOldTransition(AMENDMENT_BASELINE_COMMIT);
    expect(calls).toContain(AMENDMENT_BASELINE_COMMIT);
    expect(await deps.readOldSeal()).toBe("/canonical/old/seal.json");
    const descriptor = validatedAmendmentDescriptor({ successorCommit: oid("b"), successorTree: oid("c") }, authority);
    expect(descriptor).toEqual({ schemaVersion: "customer-defect-triage/stage-2-amendment-authority/v2", authority });
    expect(() => validatedAmendmentDescriptor({ successorCommit: oid("a"), successorTree: oid("c") }, authority))
      .toThrow("REAL_E2_AMENDMENT_AUTHORITY_REQUIRED");
});

it("routes the amendment capture chain separately and keeps transition entry available before capture", () => {
    expect(parseStageTrustArgs(["capture-amendment", "--stage", "2", "--baseline-commit", oid("a"), "--successor-commit", oid("b"), "--output-dir", "/canonical/new"]).verb)
      .toBe("capture-amendment");
    expect(routeStageTrustVerb("capture-amendment", 2)).toBe("amendment");
    expect(routeStageTrustVerb("capture-amendment-v5", 2)).toBe("amendment-v5");
    expect(routeStageTrustVerb("capture-amendment-v6", 2)).toBe("amendment-v6");
    expect(routeStageTrustVerb("capture-amendment-v7", 2)).toBe("amendment-v7");
    expect(routeStageTrustVerb("capture-amendment-v8", 2)).toBe("amendment-v8");
    expect(routeStageTrustVerb("require-entry", 2)).toBe("transition-entry");
    expect(stageTrustPaths("/canonical").amendment).toBe("/canonical/output/customer-defect-triage/gates/stage-2/trust-amendment");
    expect(stageTrustPaths("/canonical").amendmentV5).toBe("/canonical/output/customer-defect-triage/gates/stage-2/trust-amendments/v5");
    expect(stageTrustPaths("/canonical").amendmentV6).toBe("/canonical/output/customer-defect-triage/gates/stage-2/trust-amendments/v6");
    expect(stageTrustPaths("/canonical").amendmentV7).toBe("/canonical/output/customer-defect-triage/gates/stage-2/trust-amendments/v7");
    expect(stageTrustPaths("/canonical").amendmentV8).toBe("/canonical/output/customer-defect-triage/gates/stage-2/trust-amendments/v8");
});

it("validates historical transition Git authority without comparing it to the current worktree", async () => {
    const deps = historicalTransitionDeps({
      commitTree: async () => oid("c"),
      verifyRepositoryFiles: async () => { throw new Error("CURRENT_WORKTREE"); },
      worktreeStatus: async () => " M current-file",
    });
    expect(await deps.commitTree()).toBe(oid("c"));
    await expect(deps.verifyRepositoryFiles()).resolves.toBeUndefined();
    await expect(deps.worktreeStatus()).resolves.toBe("");
});

it("routes both public Stage 2 amendment entry paths through historical transition dependencies", async () => {
    const source = await readFile(new URL("../../../stage-trust.mjs", import.meta.url), "utf8");
    const callbacks = [...source.matchAll(/validateOldTransition[^\n]*\n?[^\n]*validateSuccessorTransition[^\n]*/g)]
      .map(([match]) => match);
    expect(callbacks).toHaveLength(2);
    expect(callbacks.every((callback) => callback.includes("historicalTransitionDeps(transitionDeps)"))).toBe(true);
});

it("requires immutable 0500 transition directories before treating amendment documents as authority", async () => {
    const fs = { assertSafePath: async () => undefined, directoryMetadata: async () => ({ isDirectory: true, isSymbolicLink: false, mode: 0o40500 }) };
    const deps = createAmendmentDeps({ fs, paths: { root: "/canonical", transition: "/canonical/old", amendment: "/canonical/new" }, transitionDeps: {}, validateOldTransition: async () => ({}) });
    await expect(deps.assertImmutableDirectory("/canonical/new")).resolves.toBeUndefined();
    await expect(createAmendmentDeps({ fs: { ...fs, directoryMetadata: async () => ({ isDirectory: true, isSymbolicLink: false, mode: 0o40700 }) },
      paths: { root: "/canonical", transition: "/canonical/old", amendment: "/canonical/new" }, transitionDeps: {}, validateOldTransition: async () => ({}) })
      .assertImmutableDirectory("/canonical/new")).rejects.toThrow("AMENDMENT_DIRECTORY_UNPROTECTED");
});

it("recursively rejects protected production roots with unprotected relative imports", async () => {
    const sources = new Map([
      ["scripts/lib/root.mjs", "import { first } from './first.mjs'; export { second } from './second.mjs';"],
      ["scripts/lib/first.mjs", "const value = await import('./third.mjs'); export { value };"],
      ["scripts/lib/second.mjs", "export const second = true;"],
      ["scripts/lib/third.mjs", "export const third = true;"],
    ]);
    const input = { roots: ["scripts/lib/root.mjs"], protectedPaths: [...sources.keys()], readModule: async (path) => sources.get(path) };
    await expect(assertProtectedImportClosure(input)).resolves.toEqual([...sources.keys()].sort());
    await expect(assertProtectedImportClosure({ ...input, protectedPaths: [...sources.keys()].filter((path) => !path.endsWith("third.mjs")) }))
      .rejects.toThrow("AMENDMENT_IMPORT_UNPROTECTED");
    await expect(assertProtectedImportClosure({ ...input, roots: ["scripts/lib/missing.mjs"] })).rejects.toThrow("AMENDMENT_IMPORT_UNPROTECTED");
});

it("closes the protected production import graph at the sealed v1 successor", async () => {
    const roots = AMENDMENT_PROTECTED_PATHS.filter((path) => path.endsWith(".mjs") && !path.includes("/test/"));
    await expect(assertProtectedImportClosure({ roots, protectedPaths: AMENDMENT_PROTECTED_PATHS,
      readModule: async (path) => execFileSync("git", ["show", `${SEALED_V1_SUCCESSOR}:${path}`], {
        encoding: "utf8", timeout: SMALL_BINARY_TIMEOUT_MS,
      }) })).resolves.toEqual(expect.arrayContaining(roots));
});
