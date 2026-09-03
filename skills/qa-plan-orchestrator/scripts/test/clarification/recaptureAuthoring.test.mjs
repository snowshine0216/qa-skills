import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/workflowState/runStateIO.mjs', () => ({
  loadState: vi.fn(),
}))
vi.mock('../../lib/evidence/operatorExtraKeys.mjs', () => ({
  isFrozenBoundTask: vi.fn(() => false),
}))
vi.mock('../../lib/refine/redispatchStaleSourceEvidence.mjs', () => ({
  redispatchStaleSourceEvidence: vi.fn(async () => {}),
}))
vi.mock('../../lib/artifact/artifactLookup.mjs', () => ({
  writeArtifactLookup: vi.fn(async () => {}),
}))
vi.mock('../../lib/featureRouting/decisionContext.mjs', () => ({
  resolveDecisionContext: vi.fn(),
}))
vi.mock('../../lib/refine/resolveRefineSpine.mjs', () => ({
  resolveRefineSpine: vi.fn(async () => {}),
}))

import { writeArtifactLookup } from '../../lib/artifact/artifactLookup.mjs'
import { recaptureAuthoringEvidence } from '../../lib/clarification/recaptureAuthoring.mjs'
import { isFrozenBoundTask } from '../../lib/evidence/operatorExtraKeys.mjs'
import { resolveDecisionContext } from '../../lib/featureRouting/decisionContext.mjs'
import { redispatchStaleSourceEvidence } from '../../lib/refine/redispatchStaleSourceEvidence.mjs'
import { resolveRefineSpine } from '../../lib/refine/resolveRefineSpine.mjs'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'

describe('recaptureAuthoringEvidence', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    loadState.mockResolvedValue({ task: {}, run: {} })
    isFrozenBoundTask.mockReturnValue(false)
    redispatchStaleSourceEvidence.mockResolvedValue({})
    writeArtifactLookup.mockResolvedValue('/tmp/lookup.md')
    resolveDecisionContext.mockResolvedValue({
      ok: false,
      haltText: 'HALT_ROUTING_UNCONFIRMED\nPHASE: phase2_5',
    })
  })

  it('throws the routing halt instead of treating a miss as recapture success', async () => {
    await expect(recaptureAuthoringEvidence({
      featureId: 'WIDGET-1',
      runDir: '/tmp/unused',
      env: {},
    })).rejects.toMatchObject({
      code: 5,
      message: expect.stringContaining('HALT_ROUTING_UNCONFIRMED'),
    })
    expect(resolveRefineSpine).not.toHaveBeenCalled()
  })
})
