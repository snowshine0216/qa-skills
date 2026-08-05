const outputContract = (manifest) => [
  'Write every mandatory output declared by the call manifest.',
  `Embed this exact identity in each JSON output as artifact_identity: ${JSON.stringify(identityOf(manifest))}`,
  `Embed this exact first-line comment in each Markdown output: <!-- artifact_identity: ${JSON.stringify(identityOf(manifest))} -->`,
  'No generated field can select or skip a call. Do not choose, request, or suggest another stage.',
].join('\n')

const LEDGER = [
  'coverage_ledger.json must set coverage_ledger_schema_version: 1.',
  'Every ledger coordinate carries: coordinate_id, disposition, source_refs, risk_ids, scenario_ids, declared_interactions, boundary_values, execution_route, observable_oracle.',
  'Allowed dispositions are covered, not_applicable, deferred, blocked. P0/P1 cannot be deferred; not_applicable requires positive source evidence.',
  'matrix_coverage.json must set matrix_coverage_schema_version: 1 and list every deterministic matrix coordinate exactly once in coordinate_ids.',
].join('\n')

const AUDIT = [
  'Audit JSON must set audit_package_schema_version: 1 and use responsibility objects named coverage, xf, checkpoint, quality as assigned by this call.',
  'Each responsibility has status pass | blocking and findings[]. Audits report only and never edit the draft.',
  'Every finding has finding_id, severity, source_refs, ledger_refs, requested_change, and closure_checks.',
  'Allowed closure check types: scenario_exists | ledger_binding_exists | source_ref_exists | matrix_row_covered | journey_chain_exists | text_contains.',
  'checkpoint_review.json must set checkpoint_review_schema_version: 1 and publish_authorization: not_requested_benchmark.',
].join('\n')

const CONTRACTS = Object.freeze({
  coverage_spine: 'coverage_spine.json must set coverage_spine_schema_version: 1. Every authoritative coordinate has coordinate_id, risk_ids, source_refs, declared_interactions, and boundary_values.',
  coverage_package: LEDGER,
  coverage_ledger: LEDGER,
  canonical_draft: 'qa_plan_draft.md follows the committed boilerplate exactly. draft_validation.json must set draft_validation_schema_version: 1 and contain violations[].',
  unified_audit: AUDIT,
  coverage_xf_audit: `${AUDIT}\nThis file contains coverage and xf exactly once and no checkpoint or quality object.`,
  checkpoint_quality_audit: `${AUDIT}\nThis file contains checkpoint and quality exactly once and no coverage or xf object.`,
  final_refactor: [
    'Edit only the supplied draft to apply the complete audit package.',
    'finding_resolutions.json must set finding_resolutions_schema_version: 1 and map every finding_id to status resolved, final_plan_sections, and scenario_ids.',
    'final_validation.json must set final_validation_schema_version: 1 and contain violations[].',
    'The final candidate keeps exact canonical headings, source-family rows, stable scenario IDs, and the six-column Unicode-arrow Journey Synthesis Table.',
    'Benchmark publish_authorization remains not_requested_benchmark; never publish or notify.',
  ].join('\n'),
})

const identityOf = (manifest) => Object.fromEntries([
  'profile_id', 'profile_revision', 'cohort_generation', 'profile_sha256',
  'trial_id', 'sequence_index', 'responsibility',
].map((field) => [field, manifest[field]]))

export function buildGenerationPrompt({ basePrompt, manifest }) {
  const inputs = manifest.input_paths.map((row) => `- ${join(manifest.run_dir, row.path)}${row.family ? ` family:${row.family}` : ''} sha256:${row.sha256}`).join('\n')
  const outputs = manifest.output_paths.map((path) => `- ${join(manifest.run_dir, path)}`).join('\n')
  const sourceIntake = manifest.input_paths.some((row) => row.family) ? [
    'All listed source artifacts are required intake. Consume every listed source artifact and disposition its evidence in the declared outputs.',
    'Visually inspect every listed Figma PNG at its exact file path before dispositioning its evidence.',
  ].join('\n') : null
  return [
    basePrompt,
    `Pinned responsibility: ${manifest.responsibility} (${manifest.sequence_index + 1}/${manifest.call_budget}).`,
    `Read these exact absolute inputs:\n${inputs}`,
    sourceIntake,
    `Write these exact absolute mandatory outputs:\n${outputs}`,
    `Responsibility contract:\n${CONTRACTS[manifest.responsibility]}`,
    outputContract(manifest),
  ].filter(Boolean).join('\n\n')
}
import { join } from 'node:path'
