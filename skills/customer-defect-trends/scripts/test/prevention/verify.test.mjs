import { describe, expect, it } from 'vitest'
import { approveAction } from '../../lib/prevention/approval.mjs'
import {
  verifyAction,
  verifyDetection,
  verifyEvidenceRepair,
  verifyProcessControl,
} from '../../lib/prevention/verify.mjs'
import { approvalInput, freeze, trendsProposal } from './fixtures/proposal.mjs'
import {
  detectionReplay,
  processRehearsal,
  repairRestoration,
} from './fixtures/replay.mjs'

const snapshot = (value) => JSON.stringify(value)

const approvedFrom = (overrides) => {
  const proposal = trendsProposal(overrides)
  return freeze(approveAction({
    proposal,
    approval: approvalInput(proposal),
  }).action)
}

const laterAdoption = freeze({
  status: 'verified',
  kind: 'control-adoption',
  reason: null,
  adopted: true,
})

describe('prevention verification', () => {
  it('QNT-14 Detection replay, process rehearsal, and evidence repair use distinct gates; a model assertion cannot pass', () => {
    const detectionAction = approvedFrom()
    const executionAction = approvedFrom({
      actionType: 'execution-selection',
      supportedGap: { id: 'gap-exec', kind: 'execution-selection' },
      intendedCheck: { checkId: 'chk-1', kind: 'process-rehearsal' },
    })
    const signalAction = approvedFrom({
      actionType: 'signal-handling',
      supportedGap: { id: 'gap-signal', kind: 'signal-handling' },
      intendedCheck: { checkId: 'chk-1', kind: 'process-rehearsal' },
    })
    const repairAction = approvedFrom({
      actionType: 'evidence-repair',
      supportedGap: { id: 'gap-repair', kind: 'evidence-repair' },
      intendedCheck: { checkId: 'chk-repair', kind: 'evidence-repair' },
    })
    const replay = detectionReplay()
    const rehearsal = processRehearsal()
    const signalRehearsal = processRehearsal({
      kind: 'signal-handling',
      previouslyMissedCheckSelected: false,
      adverseSignalReachedDecision: true,
    })
    const restoration = repairRestoration()
    const replayBefore = snapshot(replay)
    const rehearsalBefore = snapshot(rehearsal)
    const signalBefore = snapshot(signalRehearsal)
    const restorationBefore = snapshot(restoration)
    const detectionBefore = snapshot(detectionAction)
    const executionBefore = snapshot(executionAction)
    const signalActionBefore = snapshot(signalAction)
    const repairBefore = snapshot(repairAction)
    const adoptionBefore = snapshot(laterAdoption)

    expect(verifyDetection({ action: detectionAction, replay })).toEqual({
      status: 'verified',
      kind: 'detection-replay',
      reason: null,
      preventsDefects: null,
      identities: {
        faulty: replay.faulty,
        corrected: replay.corrected,
        checkId: 'chk-1',
      },
    })
    expect(verifyDetection({
      action: freeze({ ...detectionAction, state: 'implemented' }),
      replay: detectionReplay({
        faulty: { result: 'detected' },
        corrected: { result: 'passed' },
      }),
    }).status).toBe('verified')

    expect(verifyDetection({
      action: detectionAction,
      implemented: true,
    })).toEqual({
      status: 'blocked',
      kind: 'detection-replay',
      reason: 'completion-is-not-verification',
    })
    expect(verifyDetection({
      action: detectionAction,
      replay: detectionReplay({ source: 'model-assertion' }),
    })).toEqual({
      status: 'blocked',
      kind: 'detection-replay',
      reason: 'model-assertion-not-proof',
    })
    expect(verifyDetection({
      action: detectionAction,
      replay: detectionReplay({ faulty: { artifactId: null } }),
    })).toMatchObject({
      status: 'blocked',
      kind: 'detection-replay',
      reason: 'replay-prerequisites-missing',
    })
    expect(verifyDetection({
      action: detectionAction,
      replay: detectionReplay({ corrected: { digest: null } }),
    })).toMatchObject({
      status: 'blocked',
      kind: 'detection-replay',
      reason: 'replay-prerequisites-missing',
    })
    expect(verifyDetection({
      action: detectionAction,
      replay: detectionReplay({ faulty: { checkId: null } }),
    })).toMatchObject({
      status: 'blocked',
      kind: 'detection-replay',
      reason: 'replay-prerequisites-missing',
    })
    expect(verifyDetection({
      action: detectionAction,
      replay: detectionReplay({ corrected: { checkId: 'chk-other' } }),
    })).toMatchObject({
      status: 'blocked',
      kind: 'detection-replay',
      reason: 'replay-prerequisites-missing',
    })
    expect(verifyDetection({
      action: detectionAction,
      replay: detectionReplay({ corrected: { digest: 'digest-faulty' } }),
    })).toMatchObject({
      status: 'blocked',
      kind: 'detection-replay',
      reason: 'replay-prerequisites-missing',
    })
    expect(verifyDetection({
      action: detectionAction,
      replay: detectionReplay({ faulty: { result: 'pass' } }),
    })).toMatchObject({
      status: 'inconclusive',
      kind: 'detection-replay',
      reason: 'replay-did-not-discriminate',
    })
    expect(verifyDetection({
      action: detectionAction,
      replay: detectionReplay({
        faulty: { result: 'pass' },
        corrected: { result: 'fail' },
      }),
    })).toMatchObject({
      status: 'inconclusive',
      kind: 'detection-replay',
      reason: 'replay-did-not-discriminate',
    })
    expect(verifyDetection({
      action: detectionAction,
      replay: detectionReplay({
        faulty: { result: 'failed' },
        corrected: { result: 'failed' },
      }),
    })).toMatchObject({
      status: 'inconclusive',
      kind: 'detection-replay',
      reason: 'replay-did-not-discriminate',
    })

    expect(verifyProcessControl({
      action: executionAction,
      rehearsal,
      adoption: null,
    })).toEqual({
      status: 'verified',
      kind: 'process-rehearsal',
      reason: null,
      adoptionSeparate: true,
    })
    const adoptedVerification = verifyProcessControl({
      action: executionAction,
      rehearsal,
      adoption: laterAdoption,
    })
    expect(adoptedVerification).toEqual({
      status: 'verified',
      kind: 'process-rehearsal',
      reason: null,
      adoptionSeparate: true,
    })
    expect(adoptedVerification).not.toMatchObject({ kind: 'control-adoption' })
    expect(verifyProcessControl({
      action: executionAction,
      adoption: laterAdoption,
    })).toMatchObject({
      status: 'blocked',
      kind: 'process-rehearsal',
      reason: 'rehearsal-prerequisites-missing',
    })
    expect(verifyProcessControl({
      action: executionAction,
      rehearsal: processRehearsal({ previouslyMissedCheckSelected: false }),
      adoption: laterAdoption,
    })).toMatchObject({
      status: 'inconclusive',
      kind: 'process-rehearsal',
      reason: 'rehearsal-did-not-demonstrate',
    })
    expect(verifyProcessControl({
      action: executionAction,
      implemented: true,
    })).toMatchObject({
      status: 'blocked',
      kind: 'process-rehearsal',
      reason: 'completion-is-not-verification',
    })
    expect(verifyProcessControl({
      action: executionAction,
      rehearsal: processRehearsal({ source: 'model-assertion' }),
    })).toMatchObject({
      status: 'blocked',
      kind: 'process-rehearsal',
      reason: 'model-assertion-not-proof',
    })
    expect(verifyProcessControl({
      action: executionAction,
      rehearsal: processRehearsal({ identities: { checkId: null } }),
    })).toMatchObject({
      status: 'blocked',
      kind: 'process-rehearsal',
      reason: 'rehearsal-prerequisites-missing',
    })

    expect(verifyProcessControl({
      action: signalAction,
      rehearsal: signalRehearsal,
    })).toMatchObject({
      status: 'verified',
      kind: 'process-rehearsal',
      adoptionSeparate: true,
    })
    expect(verifyProcessControl({
      action: signalAction,
      rehearsal: processRehearsal({
        kind: 'signal-handling',
        adverseSignalReachedDecision: false,
      }),
    })).toMatchObject({
      status: 'inconclusive',
      kind: 'process-rehearsal',
      reason: 'rehearsal-did-not-demonstrate',
    })

    const repaired = verifyEvidenceRepair({ action: repairAction, restoration })
    expect(repaired).toEqual({
      status: 'verified',
      kind: 'evidence-repair',
      reason: null,
      preventsDefects: false,
    })
    expect(repaired).not.toHaveProperty('effectiveness')
    expect(repaired.kind).not.toBe('detection-replay')
    expect(repaired.kind).not.toBe('process-rehearsal')
    expect(verifyEvidenceRepair({
      action: repairAction,
      restoration: repairRestoration({ completenessRestored: false }),
    })).toMatchObject({
      status: 'inconclusive',
      kind: 'evidence-repair',
      reason: 'repair-incomplete',
    })
    expect(verifyEvidenceRepair({ action: repairAction })).toMatchObject({
      status: 'blocked',
      kind: 'evidence-repair',
      reason: 'repair-prerequisites-missing',
    })
    expect(verifyEvidenceRepair({
      action: repairAction,
      implemented: true,
    })).toMatchObject({
      status: 'blocked',
      kind: 'evidence-repair',
      reason: 'completion-is-not-verification',
    })
    expect(verifyEvidenceRepair({
      action: repairAction,
      restoration: repairRestoration({ scope: null }),
    }).kind).toBe('evidence-repair')

    const unapproved = trendsProposal()
    const unapprovedBefore = snapshot(unapproved)
    expect(verifyDetection({ action: unapproved, replay })).toEqual({
      status: 'blocked',
      kind: 'detection-replay',
      reason: 'approval-required',
    })
    expect(verifyProcessControl({ action: trendsProposal({ actionType: 'execution-selection' }), rehearsal }))
      .toMatchObject({
        status: 'blocked',
        kind: 'process-rehearsal',
        reason: 'approval-required',
      })
    expect(verifyEvidenceRepair({
      action: trendsProposal({ actionType: 'evidence-repair' }),
      restoration,
    })).toMatchObject({
      status: 'blocked',
      kind: 'evidence-repair',
      reason: 'approval-required',
    })

    expect(verifyAction({ action: detectionAction, replay }).kind).toBe('detection-replay')
    expect(verifyAction({ action: executionAction, rehearsal }).kind).toBe('process-rehearsal')
    expect(verifyAction({ action: signalAction, rehearsal: signalRehearsal }).kind).toBe('process-rehearsal')
    expect(verifyAction({ action: repairAction, restoration }).kind).toBe('evidence-repair')
    expect(verifyAction({
      action: freeze({ ...detectionAction, actionType: 'not-a-type' }),
      replay,
    })).toEqual({
      status: 'blocked',
      reason: 'unknown-action-type',
    })

    expect(snapshot(replay)).toBe(replayBefore)
    expect(snapshot(rehearsal)).toBe(rehearsalBefore)
    expect(snapshot(signalRehearsal)).toBe(signalBefore)
    expect(snapshot(restoration)).toBe(restorationBefore)
    expect(snapshot(detectionAction)).toBe(detectionBefore)
    expect(snapshot(executionAction)).toBe(executionBefore)
    expect(snapshot(signalAction)).toBe(signalActionBefore)
    expect(snapshot(repairAction)).toBe(repairBefore)
    expect(snapshot(laterAdoption)).toBe(adoptionBefore)
    expect(snapshot(unapproved)).toBe(unapprovedBefore)
  })
})
