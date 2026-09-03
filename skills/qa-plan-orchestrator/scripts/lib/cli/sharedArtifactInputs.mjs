// PURE: the run-dir artifacts that MORE THAN ONE phase reads, declared by every
// phase that reads them rather than only by the phase that wrote them.
//
// coverage_spine.json rendered in the trace as touched by a single phase —
// phase2_5, the phase that writes it — on a run where the phase-3 risk gate, the
// fixture feasibility gate, 4a/4b prompt construction, 4c, phase-6
// post-validation and phase-7 finalization all read it. The reach was real and
// the DECLARATION was missing, which is the same defect shape Stage 3 closed for
// phase 1's outputs.
//
// Split out of phaseDeclaredIo.mjs for the module-size ratchet; the table lives
// with the reasoning that justifies it.
//
// EVERY ENTRY CITES ITS READ SITE, and the citation is data rather than a
// comment: `readSite` is a module under scripts/lib/, `via` is the loader it
// calls, and test/cli/sharedArtifactReadSites.test.mjs walks both on disk. A
// declaration that cannot name a module which really reaches the file is the
// guessed path phaseDeclaredIo.mjs's header refuses.
//
// EVERY ENTRY IS OPTIONAL, and that is a measured claim, not caution. Each
// reader degrades on absence by explicit contract — loadCoverageSpine and
// loadCoverageSpineOrThrow both return `{}` for an absent file (pre-Milestone-④
// runs have no spine at all), the phase5a advisory writer try/catches its own
// readFile, phase5b's reconciliation is existsSync-guarded, and phase7 reads the
// objects manifest with a `null` default. Declaring any of them REQUIRED would
// report the ordinary shape of such a run as a missing input.
import { join } from 'node:path'

const spine = (readSite, via, viaModule) => ({
  file: 'coverage_spine.json', declared: false, readSite, via, viaModule,
})

const LEDGER_MAPPING = 'spine/coverageLedgerMapping.mjs'

export const SHARED_ARTIFACT_READS = Object.freeze({
  // overlayLiveSpine reads the live spine before overlaying accepted
  // applicability and writing it back.
  phase_clarification: [spine('clarification/overlayIo.mjs', null, null)],

  // seedLedgerFromSpine turns spine rows into ledger candidates, and the
  // priority budget counts its dimension values. The phase-3 risk gate
  // (postValidate/phase3RiskGate.mjs:135) reads it again for the supported
  // coordinate universe.
  phase3: [spine('postValidate/postValidatePhase3.mjs', 'loadCoverageSpineOrThrow', LEDGER_MAPPING)],

  // The per-shard candidate-count estimate reads `dimensions[]` before
  // dispatch. The 4a prompt then orders the subagent to select every
  // `Applies to:` token and every `Iterates:` value VERBATIM from this file
  // (phaseDescriptions/phase4aScenarioSections.mjs:20, :30), so it is an input
  // to the phase whichever drafting mode is stamped.
  phase4a: [spine('spawn/spawnPhase4a.mjs', 'loadCoverageSpine', LEDGER_MAPPING)],

  // Node reads nothing here: buildPhase4bDescription:89 points the grouping
  // subagent at the file so new stub scenarios carry a real platform_matrix
  // coordinate. A file a phase hands to its subagent is an input of that phase
  // — the rule qa-browser-test's repro_report stage settled (PR #506).
  phase4b: [spine('phaseDescriptions/phase4b.mjs', null, null)],

  // The per-value spine-coverage validator and the mapping table both need the
  // spine; spawn/spawnPhase4c.mjs:40 also names it in the compression prompt.
  phase4c: [spine('postValidate/postValidatePhase4c.mjs', 'loadCoverageSpine', LEDGER_MAPPING)],

  // writeCollapseEvidenceAdvisories readFiles the spine to score collapse
  // evidence topicality before the review prompt is built, and the fixture
  // feasibility gate (postValidate/fixtureFeasibilityGate.mjs:149, reached from
  // postValidatePhase5a.mjs:47) reads it again to type the dimensions.
  phase5a: [spine('promptDrafting/phaseAgentBuilders.mjs', null, null)],

  // The spine-coverage and off-menu vocabulary validators are appended only
  // when `spine.platform_matrix` exists — the read decides the gate.
  phase6: [spine('postValidate/postValidatePhase6.mjs', 'loadCoverageSpine', LEDGER_MAPPING)],

  // assertEquivalenceResolved re-runs 5a's equivalence gate at the promotion
  // boundary and isParityCapabilityRun classifies the run from the same file;
  // final/refineEvidenceManifest.mjs:70 hashes it into the refine baseline.
  //
  // objects_to_create.json is read back through `readJson(objectsPath, null)`
  // after emitObjectsManifest — resolveObjectsManifest returns the manifest for
  // the contract's fixture bindings. Declared `in` and not `out` deliberately:
  // a plan that genuinely needs no fixtures writes nothing, and an `out` row
  // would turn that legitimate outcome into a permanent missing_declared_artifact.
  phase7: [
    spine('execution/executionContractEmission.mjs', 'loadCoverageSpine', LEDGER_MAPPING),
    {
      file: 'objects_to_create.json',
      declared: false,
      readSite: 'execution/executionContractEmission.mjs',
      via: null,
      viaModule: null,
    },
  ],

  // loadFeatureContextBundle readOptionalFiles the PRIOR run's audit as
  // background context, and resolveAuditJson (xfAudit/dispatchXfAuditor.mjs:27)
  // reads the same path to decide resume-or-dispatch.
  phase4_5: [{
    file: 'xf_audit.json',
    declared: false,
    readSite: 'xfAudit/loadXfFeatureContext.mjs',
    via: null,
    viaModule: null,
  }],

  // runPhase5bReconciliation reads the audit to reconcile review-overridden
  // patterns; it skips when the file is absent, which is every run with the XF
  // audit disabled.
  phase5b: [{
    file: 'xf_audit.json',
    declared: false,
    readSite: 'runPhase5bReconciliation.mjs',
    via: null,
    viaModule: null,
  }],
})

/**
 * Pure: `[{ path, declared }]` for the shared run-dir artifacts `phaseId` reads.
 * A phase that reads none of them declares none.
 */
export function sharedArtifactInputs(phaseId, runDir) {
  return (SHARED_ARTIFACT_READS[phaseId] ?? [])
    .map((entry) => ({ path: join(runDir, entry.file), declared: entry.declared }))
}
