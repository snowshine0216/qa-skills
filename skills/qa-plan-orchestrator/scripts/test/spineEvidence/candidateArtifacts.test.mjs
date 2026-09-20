import { describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateSpineSourceCandidateArtifacts } from '../../lib/spineEvidence/candidateArtifacts.mjs'

describe('validateSpineSourceCandidateArtifacts', () => {
  it('rejects a strict run when every required family candidate ledger is missing', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qpo-candidates-'))
    try {
      const failures = await validateSpineSourceCandidateArtifacts(runDir, ['jira', 'github'])
      expect(failures).toEqual([
        expect.stringContaining('jira'),
        expect.stringContaining('github'),
      ])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('preserves legacy compatibility when no source families are required', async () => {
    expect(await validateSpineSourceCandidateArtifacts('/missing', [])).toEqual([])
  })
})
