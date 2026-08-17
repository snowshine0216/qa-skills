import { describe, expect, it } from 'vitest'
import { parseCampaignArgs } from '../../lib/campaign/cliArgs.mjs'

const campaign = { id: 'golden-backtest-v1', cases: ['QAT-9001'], lanes: ['unified'], laneTrialCount: () => 3, laneMaxTrialCount: () => 3 }

describe('parseCampaignArgs', () => {
  it('accepts each supported command with an explicit campaign', () => {
    for (const command of ['prepare', 'report']) {
      expect(parseCampaignArgs([command, '--campaign', campaign.id], campaign)).toMatchObject({ command, campaign: campaign.id })
    }
    expect(parseCampaignArgs(['verify', '--campaign', campaign.id, '--inputs-only'], campaign)).toMatchObject({ inputsOnly: true })
  })

  it('accepts a case-scoped preparation request only when both absolute attestations are supplied', () => {
    const argv = ['prepare', '--campaign', campaign.id, '--case', 'QAT-9001', '--capture-request', '/tmp/request.json', '--capture-authorization', '/tmp/authorization.json']
    expect(parseCampaignArgs(argv, campaign)).toMatchObject({
      command: 'prepare', campaign: campaign.id, caseId: 'QAT-9001',
      captureRequestPath: '/tmp/request.json', captureAuthorizationPath: '/tmp/authorization.json',
    })
    expect(() => parseCampaignArgs(argv.slice(0, -2), campaign)).toThrow(/capture-request/i)
    expect(() => parseCampaignArgs([...argv.slice(0, -1), 'relative.json'], campaign)).toThrow(/absolute/i)
  })

  it('requires the full identity, including attempt, for trial-scoped commands', () => {
    const argv = ['run', '--campaign', campaign.id, '--case', 'QAT-9001', '--lane', 'unified', '--trial', '1', '--attempt', '2']
    expect(parseCampaignArgs(argv, campaign)).toMatchObject({ identity: { case_id: 'QAT-9001', lane: 'unified', trial: 1, attempt: 2 } })
    for (const command of ['run', 'resume', 'evaluate', 'verify']) {
      expect(() => parseCampaignArgs([command, '--campaign', campaign.id, '--case', 'QAT-9001', '--lane', 'unified', '--trial', '1'], campaign)).toThrow(/attempt/i)
    }
  })

  it('refuses bare resume, run-all, unknown identities, and malformed numeric identities', () => {
    for (const argv of [
      ['resume', '--campaign', campaign.id],
      ['run', '--campaign', campaign.id],
      ['run', '--campaign', campaign.id, '--all'],
      ['run', '--campaign', campaign.id, '--case', 'OTHER', '--lane', 'unified', '--trial', '1', '--attempt', '1'],
      ['run', '--campaign', campaign.id, '--case', 'QAT-9001', '--lane', 'other', '--trial', '1', '--attempt', '1'],
      ['run', '--campaign', campaign.id, '--case', 'QAT-9001', '--lane', 'unified', '--trial', '0', '--attempt', '1'],
      ['run', '--campaign', campaign.id, '--case', 'QAT-9001', '--lane', 'unified', '--trial', '4', '--attempt', '1'],
      ['run', '--campaign', campaign.id, '--case', 'QAT-9001', '--lane', 'unified', '--trial', '1', '--attempt', 'next'],
    ]) expect(() => parseCampaignArgs(argv, campaign)).toThrow()
  })

  it('supports exact-only, case-scoped verify/report, and all three unified trials', () => {
    expect(parseCampaignArgs(['evaluate', '--campaign', campaign.id, '--case', 'QAT-9001', '--lane', 'unified', '--trial', '1', '--attempt', '1', '--exact-only'], campaign)).toMatchObject({ exactOnly: true })
    expect(parseCampaignArgs(['verify', '--campaign', campaign.id, '--case', 'QAT-9001'], campaign)).toMatchObject({ caseId: 'QAT-9001' })
    expect(parseCampaignArgs(['report', '--campaign', campaign.id, '--case', 'QAT-9001'], campaign)).toMatchObject({ caseId: 'QAT-9001' })
    expect(parseCampaignArgs(['run', '--campaign', campaign.id, '--case', 'QAT-9001', '--lane', 'unified', '--trial', '3', '--attempt', '1'], campaign).identity.trial).toBe(3)
  })

  it('parses an absolute parent receipt only for measured run and resume coordinates', () => {
    const argv = ['run', '--campaign', campaign.id, '--case', 'QAT-9001', '--lane', 'unified', '--trial', '1', '--attempt', '1', '--parent-receipt', '/receipts/attempt-1.json']
    expect(parseCampaignArgs(argv, campaign)).toMatchObject({ parentReceiptPath: '/receipts/attempt-1.json' })
    expect(() => parseCampaignArgs([...argv.slice(0, -1), 'relative.json'], campaign)).toThrow(/absolute/i)
  })

  it('accepts an absolute execution-gate assignment source only for run and resume', () => {
    const base = ['--campaign', campaign.id, '--case', 'QAT-9001', '--lane', 'unified', '--trial', '1', '--attempt', '1']
    expect(parseCampaignArgs(['resume', ...base, '--execution-gate-assignments-file', '/approved/gates.json'], campaign))
      .toMatchObject({ executionGateAssignmentsPath: '/approved/gates.json' })
    expect(() => parseCampaignArgs(['run', ...base, '--execution-gate-assignments-file', 'relative.json'], campaign)).toThrow(/absolute/i)
    expect(() => parseCampaignArgs(['evaluate', ...base, '--execution-gate-assignments-file', '/approved/gates.json'], campaign)).toThrow(/only for run or resume/i)
  })

  it('parses bind as an attempt-scoped five-tuple and refuses a missing attempt', () => {
    const identity = { case_id: 'QAT-9001', lane: 'unified', trial: 1, attempt: 2 }
    expect(parseCampaignArgs(['bind', '--campaign', campaign.id, '--case', 'QAT-9001', '--lane', 'unified', '--trial', '1', '--attempt', '2'], campaign))
      .toEqual({ command: 'bind', campaign: campaign.id, identity })
    expect(() => parseCampaignArgs(['bind', '--campaign', campaign.id, '--case', 'QAT-9001', '--lane', 'unified', '--trial', '1'], campaign)).toThrow(/attempt/i)
  })

  it('parses operator-close as a trial identity with no attempt key and refuses --attempt', () => {
    const parsed = parseCampaignArgs(['operator-close', '--campaign', campaign.id, '--case', 'QAT-9001', '--lane', 'unified', '--trial', '1'], campaign)
    expect(parsed).toEqual({ command: 'operator-close', campaign: campaign.id, identity: { case_id: 'QAT-9001', lane: 'unified', trial: 1 } })
    expect(Object.hasOwn(parsed.identity, 'attempt')).toBe(false)
    expect(() => parseCampaignArgs(['operator-close', '--campaign', campaign.id, '--case', 'QAT-9001', '--lane', 'unified', '--trial', '1', '--attempt', '1'], campaign)).toThrow(/attempt/i)
  })

  it('still treats --run-dir as an unknown flag', () => {
    expect(() => parseCampaignArgs(['bind', '--campaign', campaign.id, '--case', 'QAT-9001', '--lane', 'unified', '--trial', '1', '--attempt', '1', '--run-dir', '/tmp/run'], campaign)).toThrow(/unknown flag --run-dir/i)
    expect(() => parseCampaignArgs(['run', '--campaign', campaign.id, '--case', 'QAT-9001', '--lane', 'unified', '--trial', '1', '--attempt', '1', '--run-dir', '/tmp/run'], campaign)).toThrow(/unknown flag --run-dir/i)
  })
})
