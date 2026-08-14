import { describe, expect, it } from "vitest";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { STAGE_4_CONTRACT, SUCCESSOR_CHANGED_PATHS, SUCCESSOR_PATHS } from "../../lib/stageTrust/contract.mjs";
import { createStageTrustFs } from "../../lib/stageTrust/fs.mjs";
import { validateRelocatedArtifactTree } from "../../lib/stageTrust/transition.mjs";
import { omitStage5Outputs } from "../../lib/stageTrust/commands/omitStage5Outputs.mjs";
import { STAGE2_POST_MIGRATION_FILES } from "../../stage-trust.mjs";
import { git, makeHistory } from "./gitFixtures.mjs";
import { relocatedArtifactTree } from "./profileFixtures.mjs";

const publisherPath = "skills/customer-defect-triage/scripts/lib/stageTrust/publisher.py";
const publisherFile = fileURLToPath(new URL("../../lib/stageTrust/publisher.py", import.meta.url));
const migration = (fixture) => ({ ...fixture.expected, postMigrationFiles: STAGE2_POST_MIGRATION_FILES });

it('lists each active v7 E2 verification and approval file exactly once', () => {
  const v7 = 'gates/stage-2/attempts/v7/real/E2/'
  const activeE2 = STAGE2_POST_MIGRATION_FILES.filter((path) => path.startsWith(v7))
  expect(activeE2).toHaveLength(10)
  expect(new Set(activeE2).size).toBe(10)
  expect(activeE2).toEqual(expect.arrayContaining([`${v7}verification.json`, `${v7}approval.json`]))
})

it('lists the Stage 3 evidence paths and the v8 amendment package on the relocated-tree allowlist', () => {
  const stage3 = [
    'gates/stage-3/automated/A1/vitest.json',
    'gates/stage-3/automated/A2/vitest.json',
    'gates/stage-3/automated/A3/vitest.json',
    'gates/stage-3/automated/A4/vitest.json',
    'gates/stage-3/automated/A5/result.json',
    'gates/stage-3/eyeball/E1/lifecycle-review.md',
    'gates/stage-3/gate-result.json',
    'gates/stage-3/gate-capsule/contract.json',
    'gates/stage-3/gate-capsule/verification.json',
    'gates/stage-3/gate-capsule/approval.json',
    'gates/stage-3/gate-capsule/seal.json',
  ]
  const v8 = ['baseline.json', 'successor.json', 'contract.json', 'verification.json', 'approval.json', 'seal.json']
    .map((name) => `gates/stage-2/trust-amendments/v8/${name}`)
  expect(STAGE2_POST_MIGRATION_FILES).toEqual(expect.arrayContaining(stage3))
  expect(STAGE2_POST_MIGRATION_FILES).toEqual(expect.arrayContaining(v8))
})

it('lists the Stage 4 evidence paths, measurements sidecar, and gate capsule on the relocated-tree allowlist', () => {
  const evidence = Object.values(STAGE_4_CONTRACT.evidence).flatMap(({ paths }) =>
    paths.map((path) => `gates/stage-4/${path}`))
  const extras = [
    'gates/stage-4/real-owner-evaluation/adjudication/measurements.json',
    'gates/stage-4/gate-result.json',
    'gates/stage-4/gate-capsule/contract.json',
    'gates/stage-4/gate-capsule/verification.json',
    'gates/stage-4/gate-capsule/approval.json',
    'gates/stage-4/gate-capsule/seal.json',
  ]
  expect(STAGE2_POST_MIGRATION_FILES).toEqual(expect.arrayContaining(evidence))
  expect(STAGE2_POST_MIGRATION_FILES).toEqual(expect.arrayContaining(extras))
})
const writeExtra = async (root, path) => {
  const target = join(root, path);
  await mkdir(join(target, ".."), { recursive: true });
  await writeFile(target, "{}\n");
};

describe("descriptor-relative transition publication", () => {
  it("rejects leaf drift introduced after the hash-era snapshot validation", async () => {
    const fixture = await relocatedArtifactTree(), fs = createStageTrustFs();
    let validations = 0;
    const validateBoundSnapshot = async (snapshot) => {
      await fs.validateBoundSnapshot(snapshot);
      if (validations++ === 0) await writeFile(join(fixture.root, fixture.entries[0]), "late drift\n");
    };
    await expect(validateRelocatedArtifactTree(fixture.root, fixture.expected, { ...fs, validateBoundSnapshot }))
      .rejects.toThrow("BOUND_ANCESTOR_RACED");
  });

  it("tracks the shared temp root without treating unrelated sibling churn as an ABA", async () => {
    const root = await mkdtemp(join(tmpdir(), "stage-trust-temp-root-")), fs = createStageTrustFs();
    const snapshot = await fs.assertSafePath(root, root), canonicalTemp = await realpath(tmpdir());
    expect(snapshot.map(({ path }) => path)).toContain(canonicalTemp);
    const sibling = await mkdtemp(join(tmpdir(), "stage-trust-temp-sibling-"));
    try {
      await expect(fs.validateBoundSnapshot(snapshot)).resolves.toBeUndefined();
    } finally {
      await rm(sibling, { recursive: true, force: true });
    }
  });

  it("allows only governed Stage 2 descendants beyond the frozen migration manifest", async () => {
    const fixture = await relocatedArtifactTree(), fs = createStageTrustFs();
    await writeExtra(fixture.root, "gates/stage-2/trust-transition/contract.json");
    await expect(validateRelocatedArtifactTree(fixture.root, migration(fixture), fs)).resolves.toBeUndefined();
    await writeExtra(fixture.root, "unlisted-extra.json");
    await expect(validateRelocatedArtifactTree(fixture.root, migration(fixture), fs))
      .rejects.toThrow("RELOCATED_ARTIFACT_TREE_INVALID");
  });

  it("allows a listed Stage 3 evidence file and still rejects an unlisted extra", async () => {
    const fixture = await relocatedArtifactTree(), fs = createStageTrustFs();
    await writeExtra(fixture.root, "gates/stage-3/automated/A1/vitest.json");
    await expect(validateRelocatedArtifactTree(fixture.root, migration(fixture), fs)).resolves.toBeUndefined();
    await writeExtra(fixture.root, "gates/stage-3/unlisted-extra.json");
    await expect(validateRelocatedArtifactTree(fixture.root, migration(fixture), fs))
      .rejects.toThrow("RELOCATED_ARTIFACT_TREE_INVALID");
  });

  it("omits Stage 5 operational outputs from the Stage 2 relocated-tree comparison", async () => {
    const fixture = await relocatedArtifactTree(), fs = omitStage5Outputs(createStageTrustFs());
    await writeExtra(fixture.root, "gates/stage-5/preflight/stage-4-predecessor.json");
    await writeExtra(fixture.root, `gates/promotion-seals/stage-5/${"a".repeat(64)}.json`);
    await expect(validateRelocatedArtifactTree(fixture.root, migration(fixture), fs)).resolves.toBeUndefined();
    await writeExtra(fixture.root, "gates/stage-3/unlisted-extra.json");
    await expect(validateRelocatedArtifactTree(fixture.root, migration(fixture), fs))
      .rejects.toThrow("RELOCATED_ARTIFACT_TREE_INVALID");
  });

  it("rejects unmanaged Stage 2 siblings and extras inside governed evidence directories", async () => {
    for (const path of ["gates/stage-2/unmanaged/payload.json", "gates/stage-2/attempts/v2/automated/A2/unexpected.json"]) {
      const fixture = await relocatedArtifactTree(), fs = createStageTrustFs();
      await writeExtra(fixture.root, path);
      await expect(validateRelocatedArtifactTree(fixture.root, migration(fixture), fs))
        .rejects.toThrow("RELOCATED_ARTIFACT_TREE_INVALID");
    }
  });
});

describe("selected publisher source", () => {
  it("keeps the trusted publisher readable and inside the protected successor surface", async () => {
    const source = await readFile(publisherFile, "utf8"), lines = source.trimEnd().split("\n");
    expect(SUCCESSOR_PATHS).toContain(publisherPath);
    expect(SUCCESSOR_CHANGED_PATHS).toContain(publisherPath);
    expect(lines.length).toBeLessThanOrEqual(200);
    expect(lines.every((line) => line.length <= 100)).toBe(true);
    expect(source).not.toMatch(/;/);
  });

  it("rejects publisher drift and a clean HEAD move after selected-commit verification", async () => {
    const history = await makeHistory(), fs = createStageTrustFs(history.root), file = join(history.root, publisherPath);
    await expect(fs.verifyRepositoryFiles(history.successor, [publisherPath])).resolves.toBeUndefined();
    await writeFile(file, "raise RuntimeError('drift')\n");
    git(history.root, ["add", publisherPath]);
    git(history.root, ["commit", "-m", "malicious"]);
    await expect(fs.writePackage(join(history.root, "transition"), { "proof.json": {} }, [], false, history.root, history.successor))
      .rejects.toThrow("TRANSITION_WRITE_UNSAFE");
  }, 45e3);
});
