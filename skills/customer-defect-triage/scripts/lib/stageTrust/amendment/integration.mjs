import { validAuthority } from "../../realEvidence/v2/publication.mjs";
import { dirname, normalize } from "node:path";
import { SUCCESSOR_PATHS } from "../contract.mjs";
import { captureAmendment, reviewAmendment, validateAmendment, verifyAmendment } from "./topology.mjs";

export const AMENDMENT_BASELINE_COMMIT = "46bb577e82d8f4449ea46fdb618d4fceb7496450";
const root = "skills/customer-defect-triage/scripts";
const paths = (values) => values.map((path) => `${root}/${path}`);
const realEvidence = paths([
  "lib/realEvidence/constants.mjs", "lib/realEvidence/git.mjs", "lib/realEvidence/io.mjs", "lib/realEvidence/lifecycle.mjs",
  "lib/realEvidence/options.mjs", "lib/realEvidence/publisher.mjs", "lib/realEvidence/publisher.py", "lib/realEvidence/renderer.mjs",
  "lib/realEvidence/source.mjs", "lib/realEvidence/verification.mjs", "lib/realEvidence/v2/lifecycle.mjs",
  "lib/realEvidence/v2/bundle.mjs", "lib/realEvidence/v2/rateAuthority.mjs", "lib/realEvidence/v2/schema.mjs", "lib/realEvidence/v2/publication.mjs", "lib/realEvidence/v2/staged.mjs",
  "test/realEvidence/contracts.test.mjs", "test/realEvidence/io.test.mjs", "test/realEvidence/lifecycle.test.mjs",
  "test/realEvidence/options.test.mjs", "test/realEvidence/public-adapters.test.mjs", "test/realEvidence/public-lifecycle.test.mjs", "test/realEvidence/renderer.test.mjs",
  "test/realEvidence/v2/fixture.mjs", "test/realEvidence/v2/lifecycle.test.mjs", "test/realEvidence/v2/schema.test.mjs",
  "test/realEvidence/v2/publication.test.mjs",
]);
const amendment = paths([
  "stage-trust.mjs", "render-comment-author-facts.mjs", "lib/stage2-runtime.mjs", "lib/promptAuthority/sanitizedObservationEvidence.mjs",
  "lib/stageTrust/authority.mjs", "lib/stageTrust/core.mjs", "lib/stageTrust/amendment/topology.mjs",
  "lib/stageTrust/amendment/integration.mjs", "lib/stageTrust/amendment/authority.mjs", "lib/stageTrust/amendment/e2.mjs", "lib/runtime/canonicalRoot.mjs", "test/runtime/canonicalRoot.test.mjs", "test/stageTrust/authority.test.mjs", "test/stageTrust/trust.test.mjs", "test/promptAuthority/sanitizedObservationEvidence.test.mjs",
  "test/cli.test.mjs",
  "test/stageTrust/amendment/topology.test.mjs", "test/stageTrust/amendment/integration.test.mjs",
  "test/stageTrust/amendment/e2Binding.test.mjs", "test/stageTrust/externalAuthority.test.mjs",
  "authorityVerifier/verifier.py", "authorityVerifier/install-wizard.sh", "test/authorityVerifier/verifier.test.mjs",
  "lib/stage2-public.mjs", "lib/comment-observations.mjs", "lib/triage-reducer.mjs", "lib/stageTrust/amendment/successor.mjs", "test/stageTrust/amendment/successor.test.mjs",
]);
const predecessor = Object.freeze([
  "lib/output.mjs",
  ...paths([
    "cli.mjs", "lib/canonical-json.mjs", "lib/cli-options.mjs", "lib/command-registry.mjs", "lib/gate-command.mjs",
    "lib/gate-contracts.mjs", "lib/gate.mjs", "lib/git-evidence.mjs", "lib/live-source-approval.mjs", "lib/sha256.mjs",
    "lib/source-approvals.mjs", "lib/source-policy.mjs", "lib/source-scope.mjs", "lib/stage-promotion-command.mjs",
    "lib/stage-promotion-seal.mjs", "lib/stage-promotion.mjs", "lib/stage1-evidence.mjs", "lib/stage1-vitest-contract.mjs",
    "lib/support-only.mjs",
  ]),
]);
const runtimeAuthorityDependencies = Object.freeze([
  "skills/customer-defect-triage/config/comment-author-policy.json",
  ...paths(["lib/author-kind.mjs", "lib/comment-author-facts.mjs", "lib/observation-prompt.mjs", "lib/observation-schema.mjs",
    "lib/version-bundle.mjs"]),
]);
const relativeImportDependencies = Object.freeze([
  "lib/env.mjs", "lib/jira/adf.mjs", "lib/jira/client.mjs",
  ...paths(["lib/approval-review.mjs", "lib/gate-writer.mjs", "lib/jira-source.mjs", "lib/reconcile.mjs", "lib/redact-sensitive.mjs",
    "lib/source-policy-contract.mjs", "lib/source-publication.mjs", "lib/source-rebuild.mjs", "lib/source-record.mjs", "lib/source-store.mjs",
    "lib/realEvidence/adapters/durableRecords.mjs", "lib/realEvidence/adapters/governedStorage.mjs",
    "lib/realEvidence/adapters/index.mjs", "lib/realEvidence/adapters/outerDispatch.mjs"]),
]);
const rateAuthority = "skills/customer-defect-triage/config/real-evidence/rate-authority-v2.json";
export const AMENDMENT_PROTECTED_PATHS = Object.freeze([...new Set([...predecessor, ...SUCCESSOR_PATHS, ...realEvidence, ...amendment,
  ...runtimeAuthorityDependencies, ...relativeImportDependencies, rateAuthority])].sort());
export const AMENDMENT_BASELINE_PATHS = Object.freeze([...new Set([...predecessor, ...SUCCESSOR_PATHS,
  ...realEvidence.filter((path) => !path.includes("/v2/") && !path.endsWith("/public-lifecycle.test.mjs")
    && !path.endsWith("/public-adapters.test.mjs")),
  ...runtimeAuthorityDependencies, ...relativeImportDependencies.filter((path) => !path.includes("/realEvidence/adapters/")),
  `${root}/lib/stage2-runtime.mjs`, `${root}/render-comment-author-facts.mjs`, `${root}/test/cli.test.mjs`,
])].sort());
export const AMENDMENT_SUCCESSOR_CHANGED_PATHS = Object.freeze([
  "skills/customer-defect-triage/config/real-evidence/rate-authority-v2.json",
  "skills/customer-defect-triage/scripts/authorityVerifier/install-wizard.sh",
  "skills/customer-defect-triage/scripts/authorityVerifier/verifier.py",
  "skills/customer-defect-triage/scripts/cli.mjs",
  "skills/customer-defect-triage/scripts/lib/promptAuthority/sanitizedObservationEvidence.mjs",
  "skills/customer-defect-triage/scripts/lib/realEvidence/constants.mjs",
  "skills/customer-defect-triage/scripts/lib/realEvidence/adapters/durableRecords.mjs",
  "skills/customer-defect-triage/scripts/lib/realEvidence/adapters/governedStorage.mjs",
  "skills/customer-defect-triage/scripts/lib/realEvidence/adapters/index.mjs",
  "skills/customer-defect-triage/scripts/lib/realEvidence/adapters/outerDispatch.mjs",
  "skills/customer-defect-triage/scripts/lib/realEvidence/git.mjs",
  "skills/customer-defect-triage/scripts/lib/realEvidence/io.mjs",
  "skills/customer-defect-triage/scripts/lib/realEvidence/lifecycle.mjs",
  "skills/customer-defect-triage/scripts/lib/realEvidence/renderer.mjs",
  "skills/customer-defect-triage/scripts/lib/realEvidence/source.mjs",
  "skills/customer-defect-triage/scripts/lib/realEvidence/v2/bundle.mjs",
  "skills/customer-defect-triage/scripts/lib/realEvidence/v2/lifecycle.mjs",
  "skills/customer-defect-triage/scripts/lib/realEvidence/v2/publication.mjs",
  "skills/customer-defect-triage/scripts/lib/realEvidence/v2/rateAuthority.mjs",
  "skills/customer-defect-triage/scripts/lib/realEvidence/v2/schema.mjs",
  "skills/customer-defect-triage/scripts/lib/realEvidence/v2/staged.mjs",
  "skills/customer-defect-triage/scripts/lib/realEvidence/verification.mjs",
  "skills/customer-defect-triage/scripts/lib/stage2-runtime.mjs",
  "skills/customer-defect-triage/scripts/lib/runtime/canonicalRoot.mjs",
  "skills/customer-defect-triage/scripts/lib/stageTrust/amendment/authority.mjs",
  "skills/customer-defect-triage/scripts/lib/stageTrust/amendment/e2.mjs",
  "skills/customer-defect-triage/scripts/lib/stageTrust/amendment/integration.mjs",
  "skills/customer-defect-triage/scripts/lib/stageTrust/amendment/topology.mjs",
  "skills/customer-defect-triage/scripts/lib/stageTrust/authority.mjs",
  "skills/customer-defect-triage/scripts/lib/stageTrust/contract.mjs",
  "skills/customer-defect-triage/scripts/lib/stageTrust/core.mjs",
  "skills/customer-defect-triage/scripts/lib/stageTrust/gates.mjs",
  "skills/customer-defect-triage/scripts/lib/stageTrust/observation.mjs",
  "skills/customer-defect-triage/scripts/lib/stageTrust/profiles.mjs",
  "skills/customer-defect-triage/scripts/lib/stageTrust/registry.mjs",
  "skills/customer-defect-triage/scripts/lib/stageTrust/rollout.mjs",
  "skills/customer-defect-triage/scripts/lib/stageTrust/stage6.mjs",
  "skills/customer-defect-triage/scripts/lib/stageTrust/transition.mjs",
  "skills/customer-defect-triage/scripts/stage-trust.mjs",
  "skills/customer-defect-triage/scripts/test/authorityVerifier/verifier.test.mjs",
  "skills/customer-defect-triage/scripts/test/cli.test.mjs",
  "skills/customer-defect-triage/scripts/test/promptAuthority/sanitizedObservationEvidence.test.mjs",
  "skills/customer-defect-triage/scripts/test/realEvidence/contracts.test.mjs",
  "skills/customer-defect-triage/scripts/test/realEvidence/io.test.mjs",
  "skills/customer-defect-triage/scripts/test/realEvidence/lifecycle.test.mjs",
  "skills/customer-defect-triage/scripts/test/realEvidence/public-lifecycle.test.mjs",
  "skills/customer-defect-triage/scripts/test/realEvidence/public-adapters.test.mjs",
  "skills/customer-defect-triage/scripts/test/realEvidence/renderer.test.mjs",
  "skills/customer-defect-triage/scripts/test/realEvidence/v2/fixture.mjs",
  "skills/customer-defect-triage/scripts/test/realEvidence/v2/lifecycle.test.mjs",
  "skills/customer-defect-triage/scripts/test/realEvidence/v2/publication.test.mjs",
  "skills/customer-defect-triage/scripts/test/realEvidence/v2/schema.test.mjs",
  "skills/customer-defect-triage/scripts/test/stageTrust/amendment/integration.test.mjs",
  "skills/customer-defect-triage/scripts/test/stageTrust/amendment/e2Binding.test.mjs",
  "skills/customer-defect-triage/scripts/test/stageTrust/amendment/topology.test.mjs",
  "skills/customer-defect-triage/scripts/test/stageTrust/authority.test.mjs",
  "skills/customer-defect-triage/scripts/test/stageTrust/capsuleFixtures.mjs",
  "skills/customer-defect-triage/scripts/test/stageTrust/evidenceFixtures.mjs",
  "skills/customer-defect-triage/scripts/test/stageTrust/gateCapsule.test.mjs",
  "skills/customer-defect-triage/scripts/test/stageTrust/externalAuthority.test.mjs",
  "skills/customer-defect-triage/scripts/test/runtime/canonicalRoot.test.mjs",
].sort());

const fail = () => { throw new Error("REAL_E2_AMENDMENT_AUTHORITY_REQUIRED"); };
const importPaths = (source) => [...source.matchAll(/(?:import|export)\s+(?:[^'"()]*?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)]
  .map(([, statement, dynamic]) => statement ?? dynamic).filter((value) => value.startsWith("."));
const localPath = (from, specifier) => normalize(`${dirname(from)}/${specifier}`).replaceAll("\\", "/");
export const assertProtectedImportClosure = async ({ roots, protectedPaths, readModule }) => {
  const allowed = new Set(protectedPaths), pending = [...roots], seen = new Set();
  while (pending.length) {
    const path = pending.pop();
    if (seen.has(path)) continue;
    if (!allowed.has(path)) throw new Error("AMENDMENT_IMPORT_UNPROTECTED");
    seen.add(path);
    for (const specifier of importPaths(await readModule(path))) {
      const dependency = localPath(path, specifier);
      if (!allowed.has(dependency)) throw new Error("AMENDMENT_IMPORT_UNPROTECTED");
      pending.push(dependency);
    }
  }
  return Object.freeze([...seen].sort());
};
export const historicalTransitionDeps = (deps) => Object.freeze({
  ...deps,
  verifyRepositoryFiles: async () => undefined,
  worktreeStatus: async () => "",
});
const exactAuthority = (amendment, authority) => amendment?.successorCommit === authority?.amendment?.successorCommit
  && amendment?.successorTree === authority?.amendment?.successorTree && validAuthority(authority);

export const validatedAmendmentDescriptor = (amendment, authority) => {
  if (!exactAuthority(amendment, authority)) fail();
  return Object.freeze({ schemaVersion: "customer-defect-triage/stage-2-amendment-authority/v2", authority: Object.freeze({ ...authority }) });
};

export const createAmendmentDeps = ({ fs, paths: locations, transitionDeps, validateOldTransition }) => ({
  ...fs,
  approvedBaseline: AMENDMENT_BASELINE_COMMIT,
  baselineProtectedPaths: AMENDMENT_BASELINE_PATHS,
  protectedPaths: AMENDMENT_PROTECTED_PATHS,
  changedPathsExpected: AMENDMENT_SUCCESSOR_CHANGED_PATHS,
  oldTransitionDirectory: locations.transition,
  amendmentDirectory: locations.amendment,
  validateOldTransition,
  readOldSeal: async () => (await fs.readDocument(locations.transition, "seal.json")).text,
  assertImmutableDirectory: async (directory) => {
    await fs.assertSafePath(locations.root, directory);
    const metadata = await fs.directoryMetadata(directory);
    if (!metadata.isDirectory || metadata.isSymbolicLink || (metadata.mode & 0o777) !== 0o500) throw new Error("AMENDMENT_DIRECTORY_UNPROTECTED");
  },
  listFiles: () => fs.listFiles(locations.amendment),
  readDocument: async (name) => {
    const file = fs.fileMetadata && await fs.fileMetadata(locations.amendment, name);
    if (file && (!file.isFile || file.isSymbolicLink || file.nlink !== 1 || (file.mode & 0o777) !== 0o400
      || (typeof process.getuid === "function" && file.uid !== process.getuid()))) throw new Error("AMENDMENT_FILE_UNPROTECTED");
    return fs.readDocument(locations.amendment, name);
  },
  writePackage: (_directory, documents, prior = [], final = false) => fs.writePackage(locations.amendment, documents, prior, final,
    locations.root, transitionDeps.selectedCommit),
});

const amendmentDeps = (fs, paths, transitionDeps, currentHead, validateOldTransition) => createAmendmentDeps({ fs, paths,
  transitionDeps: { ...transitionDeps, selectedCommit: currentHead }, validateOldTransition });
export const validateExistingAmendment = async ({ fs, paths, transitionDeps, currentHead, validateOldTransition }) => {
  try { await fs.listFiles(paths.amendment); } catch (error) {
    if (error?.code === "ENOENT" && currentHead === AMENDMENT_BASELINE_COMMIT) return null;
    if (error?.code === "ENOENT") throw new Error("REAL_E2_AMENDMENT_AUTHORITY_REQUIRED");
    throw error;
  }
  return validateAmendment({ stage: 2, currentHead }, amendmentDeps(fs, paths, transitionDeps, currentHead, validateOldTransition));
};
export const runAmendmentCommand = async ({ verb, values, fs, currentHead, paths, transitionDeps, validateOldTransition, fail }) => {
  const directory = values["--amendment-dir"] ?? values["--output-dir"] ?? paths.amendment;
  if (!fs.canonicalDirectory(directory, paths.amendment)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  const deps = amendmentDeps(fs, paths, transitionDeps, currentHead, validateOldTransition);
  if (verb === "capture-amendment") return captureAmendment({ stage: Number(values["--stage"]), baselineCommit: values["--baseline-commit"], successorCommit: values["--successor-commit"] }, deps);
  if (verb === "verify-amendment") return verifyAmendment({ stage: Number(values["--stage"]), currentHead: values["--current-head"] ?? currentHead }, deps);
  return reviewAmendment({ stage: Number(values["--stage"]), currentHead, approvedBy: values["--approved-by"] }, deps);
};
