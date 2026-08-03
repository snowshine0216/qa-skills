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
})
