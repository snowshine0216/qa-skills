import { explorationObservationDigest } from '../../../lib/exploration/charters.mjs'

export const sha = (token) => token.repeat(64)
export const authority = {
  aux_id: `aux-${sha('1')}`, requirement_ids: ['R3', 'R4'],
  run_id: 'run-1', proposal_digest: sha('5'),
  generation: 1, source_fingerprint: sha('6'),
  scope: { environment_build: 'build-17', account: 'mstr1', prerequisite_ids: ['fixture-7'] },
  reset_epoch: 3,
  lineage: { seed_id: 'seed-risk-save', parent_charter_id: null, depth: 0,
    followup_count: 0 },
  base_plan_digest: sha('2'), base_manifest_digest: sha('3'),
  risk_source: { ref: 'requirements/BCIN-9446#risk-save', sha256: sha('4') },
  prerequisite_ids: ['fixture-7'],
  fixture_lease: { lease_id: 'lease-9', fixture_id: 'dossier-save',
    account: 'mstr1', reset_epoch: 3 },
}

export const charter = (overrides = {}) => ({
  schema_version: 'qbt-exploration/v1', charter_id: authority.aux_id,
  run_id: authority.run_id, proposal_digest: authority.proposal_digest,
  generation: authority.generation, source_fingerprint: authority.source_fingerprint,
  scope: authority.scope, reset_epoch: authority.reset_epoch, lineage: authority.lineage,
  base_plan_digest: authority.base_plan_digest, base_manifest_digest: authority.base_manifest_digest,
  parent_requirement_ids: authority.requirement_ids,
  risk: { description: 'Saved selection may be stale after reopen',
    source_ref: authority.risk_source.ref, source_sha256: authority.risk_source.sha256 },
  hypothesis: { statement: 'Reopening loses a non-default saved selection',
    falsifier: 'The same non-default selection remains after a clean reopen' },
  oracle: { description: 'Reopened selection equals the value persisted before close',
    source_ref: 'spec/save-reopen.md#persistence', independent: true,
    metric: { kind: 'row_count_upper_bound', limit: 10 } },
  alternatives: [
    { id: 'save-not-persisted', explanation: 'Save did not persist the selection' },
    { id: 'reopen-cache', explanation: 'Reopen showed a stale cached selection' },
  ],
  prerequisite_ids: authority.prerequisite_ids, fixture_lease: authority.fixture_lease,
  reset_recipe: { starting_state: 'Default dossier with clean session',
    steps: ['Reset fixture', 'Open dossier', 'Select a non-default value'] },
  allowed_actions: [
    { id: 'repeat-four-rows', description: 'Repeat with four available rows', cost_seconds: 20,
      distinguishes: ['save-not-persisted'] },
    { id: 'load-eleven-rows', description: 'Load eleven rows, save, and reopen', cost_seconds: 35,
      distinguishes: ['save-not-persisted', 'reopen-cache'], relation: 'surrounding' },
    { id: 'full-rebuild', description: 'Rebuild the dossier fixture', cost_seconds: 120,
      distinguishes: ['save-not-persisted', 'reopen-cache'], relation: 'direct' },
  ],
  budget: { max_seconds: 300, max_actions: 12 },
  stop_conditions: { max_no_information: 2, max_followups: 2, max_depth: 2 },
  expected_evidence: ['before-save screenshot', 'after-reopen row-count receipt'],
  depth: 0, followup_count: 0, ...overrides,
})

export const trusted = (...rows) => rows.map((row) => explorationObservationDigest(row, charter()))
