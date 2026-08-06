import { describe, expect, it } from 'vitest'
import { decidePhase5aSeedRecovery } from '../../lib/reviewLoop/phase5aSeedRecovery.mjs'

describe('decidePhase5aSeedRecovery', () => {
  it('absent seed + absent review -> generate and dispatch reviewer', () => {
    expect(decidePhase5aSeedRecovery({
      seedPairStatus: 'absent',
      reviewTriadStatus: 'absent',
    })).toEqual({
      action: 'generate_dispatch_reviewer',
      archiveSeeds: false,
      archiveReview: false,
    })
  })

  it('valid seed only -> reuse seed and dispatch reviewer', () => {
    expect(decidePhase5aSeedRecovery({
      seedPairStatus: 'complete_valid',
      reviewTriadStatus: 'absent',
    })).toEqual({
      action: 'reuse_dispatch_reviewer',
      archiveSeeds: false,
      archiveReview: false,
    })
  })

  it('valid seed + complete hydrated triad -> skip reviewer and continue refactor', () => {
    expect(decidePhase5aSeedRecovery({
      seedPairStatus: 'complete_valid',
      reviewTriadStatus: 'complete',
      hydrationStatus: 'valid',
    })).toEqual({
      action: 'skip_reviewer_continue_refactor',
      archiveSeeds: false,
      archiveReview: false,
    })
  })

  it('missing seed with occupied review outputs -> archive review then regenerate', () => {
    expect(decidePhase5aSeedRecovery({
      seedPairStatus: 'absent',
      reviewTriadStatus: 'partial',
    })).toEqual({
      action: 'archive_regenerate_redispatch',
      archiveSeeds: false,
      archiveReview: true,
    })
  })

  it('partial seed -> archive seed fragment and occupied review artifacts', () => {
    expect(decidePhase5aSeedRecovery({
      seedPairStatus: 'partial',
      reviewTriadStatus: 'partial',
    })).toEqual({
      action: 'archive_regenerate_redispatch',
      archiveSeeds: true,
      archiveReview: true,
    })
  })

  it('digest-invalid seed -> archive seed and any occupied review artifacts', () => {
    expect(decidePhase5aSeedRecovery({
      seedPairStatus: 'digest_invalid',
      reviewTriadStatus: 'absent',
    })).toEqual({
      action: 'archive_regenerate_redispatch',
      archiveSeeds: true,
      archiveReview: false,
    })
  })

  it('complete seed + partial review triad -> archive both and redispatch', () => {
    expect(decidePhase5aSeedRecovery({
      seedPairStatus: 'complete_valid',
      reviewTriadStatus: 'partial',
    })).toEqual({
      action: 'archive_regenerate_redispatch',
      archiveSeeds: true,
      archiveReview: true,
    })
  })

  it('complete triad with invalid hydration -> archive and regenerate without refactor', () => {
    expect(decidePhase5aSeedRecovery({
      seedPairStatus: 'complete_valid',
      reviewTriadStatus: 'complete',
      hydrationStatus: 'invalid',
    })).toEqual({
      action: 'archive_regenerate_redispatch',
      archiveSeeds: true,
      archiveReview: true,
    })
  })
})
