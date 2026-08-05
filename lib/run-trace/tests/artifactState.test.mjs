import { describe, expect, it } from 'vitest'
import { projectArtifactState } from '../dashboard/artifactState.mjs'

describe('projectArtifactState', () => {
  it.each(['not_supplied', 'not_applicable', 'skipped'])(
    'does not hide a present stale artifact behind trace state %s',
    (artifactState) => {
      expect(projectArtifactState(
        { present: true, missing: false },
        { artifact_state: artifactState },
      )).toMatchObject({ artifact_state: 'present', artifact_state_conflict: true })
    },
  )

  it('projects an absent relocated source as relocated instead of missing required', () => {
    expect(projectArtifactState({
      present: false,
      missing: false,
      relocated_to: '/run/review.md.rejected-ts',
      relocation_present: true,
    })).toMatchObject({ artifact_state: 'relocated', missing: false })
  })

  it('keeps a dangling relocation pointer visible but classifies the promised output as missing', () => {
    expect(projectArtifactState({
      present: false,
      missing: true,
      relocated_to: '/run/review.md.rejected-ts',
      relocation_present: false,
    })).toMatchObject({ artifact_state: 'missing_required', missing: true })
  })
})
