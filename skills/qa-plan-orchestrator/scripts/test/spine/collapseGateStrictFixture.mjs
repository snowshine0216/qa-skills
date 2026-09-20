import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { deterministicObligationId } from '../../lib/spineEvidence/sourceObligations.mjs'

const json = (value) => `${JSON.stringify(value, null, 2)}\n`
const digest = (value) => createHash('sha256').update(value).digest('hex')

function sourceFixture(featureId) {
  const evidence = `# ${featureId} collapse fixture\n\nLibrary and Workstation Snapshot labels use different message IDs.\n`
  const source = {
    source_id: `jira:${featureId}`, path: `context/jira_issue_${featureId}.md`,
    sha256: digest(evidence), extraction_status: 'captured', reviewer_disposition: 'included',
  }
  const locator = 'line:3'
  const kind = 'interaction'
  const variant_key = 'cross-surface-message-identity'
  const obligation_id = deterministicObligationId({ source_id: source.source_id, locator, kind, variant_key })
  const obligation = {
    obligation_id, kind, variant_key,
    source_refs: [{ source_id: source.source_id, sha256: source.sha256, locator, quote: 'Library and Workstation Snapshot labels use different message IDs.' }],
    required_client_journey: { status: 'not_applicable', surfaces: [] },
  }
  return { evidence, source, obligation }
}

export function seedStrictSourceEvidence(runDir, featureId) {
  const context = join(runDir, 'context')
  const strict = sourceFixture(featureId)
  const manifestSource = { ...strict.source, source_family: 'jira' }
  const sourceManifest = {
    schema: 'qpo-spine-source-manifest/v1', feature_id: featureId, sources: [manifestSource],
  }
  const obligations = {
    schema: 'qpo-spine-source-obligations/v1', feature_id: featureId,
    source_manifest_sha256: digest(json(sourceManifest)), sources: [manifestSource], obligations: [strict.obligation],
  }
  writeFileSync(join(runDir, strict.source.path), strict.evidence)
  writeFileSync(join(context, 'spine_source_candidates_jira.json'), json({ sources: [strict.source], obligations: [strict.obligation] }))
  writeFileSync(join(context, 'spine_source_review.json'), json({
    feature_id: featureId, status: 'accepted', source_manifest_sha256: obligations.source_manifest_sha256,
    obligations_sha256: digest(json(obligations)),
    source_dispositions: [{ source_id: strict.source.source_id, disposition: 'accepted' }],
    missing_families: [], findings: [],
  }))
  writeFileSync(join(context, 'spine_obligation_bindings.json'), json({
    bindings: [{
      obligation_id: strict.obligation.obligation_id, disposition: 'represented',
      targets: [{ dimension_id: 'subscription-localization-strings', value: "Library type-dropdown 'Snapshot' (msg 5543)" }],
      evidence_refs: [`${strict.source.source_id}:${strict.obligation.source_refs[0].locator}`],
    }],
  }))
}
