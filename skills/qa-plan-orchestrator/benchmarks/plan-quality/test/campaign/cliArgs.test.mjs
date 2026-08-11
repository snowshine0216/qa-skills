import { describe, expect, it } from 'vitest'
import { parseCampaignArgs } from '../../lib/campaign/cliArgs.mjs'

const campaign = { id: 'golden-backtest-v1', cases: ['BCVE-6124'], lanes: ['cutoff_clean', 'design_shadow'], laneTrialCount: lane => lane === 'cutoff_clean' ? 3 : 1, laneMaxTrialCount: () => 3 }

describe('parseCampaignArgs', () => {
  it('accepts each supported command with an explicit campaign', () => {
    for (const command of ['prepare', 'report']) {
      expect(parseCampaignArgs([command, '--campaign', campaign.id], campaign)).toMatchObject({ command, campaign: campaign.id })
    }
    expect(parseCampaignArgs(['verify', '--campaign', campaign.id, '--inputs-only'], campaign)).toMatchObject({ inputsOnly: true })
  })

  it('accepts a case-scoped preparation request only when both absolute attestations are supplied', () => {
    const argv = ['prepare', '--campaign', campaign.id, '--case', 'BCVE-6124', '--capture-request', '/tmp/request.json', '--capture-authorization', '/tmp/authorization.json']
    expect(parseCampaignArgs(argv, campaign)).toMatchObject({
      command: 'prepare', campaign: campaign.id, caseId: 'BCVE-6124',
      captureRequestPath: '/tmp/request.json', captureAuthorizationPath: '/tmp/authorization.json',
    })
    expect(() => parseCampaignArgs(argv.slice(0, -2), campaign)).toThrow(/capture-request/i)
    expect(() => parseCampaignArgs([...argv.slice(0, -1), 'relative.json'], campaign)).toThrow(/absolute/i)
  })

  it('requires the full identity, including attempt, for trial-scoped commands', () => {
    const argv = ['run', '--campaign', campaign.id, '--case', 'BCVE-6124', '--lane', 'cutoff_clean', '--trial', '1', '--attempt', '2']
    expect(parseCampaignArgs(argv, campaign)).toMatchObject({ identity: { case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 2 } })
    for (const command of ['run', 'resume', 'evaluate', 'verify']) {
      expect(() => parseCampaignArgs([command, '--campaign', campaign.id, '--case', 'BCVE-6124', '--lane', 'cutoff_clean', '--trial', '1'], campaign)).toThrow(/attempt/i)
    }
  })

  it('refuses bare resume, run-all, unknown identities, and malformed numeric identities', () => {
    for (const argv of [
      ['resume', '--campaign', campaign.id],
      ['run', '--campaign', campaign.id],
      ['run', '--campaign', campaign.id, '--all'],
      ['run', '--campaign', campaign.id, '--case', 'OTHER', '--lane', 'cutoff_clean', '--trial', '1', '--attempt', '1'],
      ['run', '--campaign', campaign.id, '--case', 'BCVE-6124', '--lane', 'other', '--trial', '1', '--attempt', '1'],
      ['run', '--campaign', campaign.id, '--case', 'BCVE-6124', '--lane', 'cutoff_clean', '--trial', '0', '--attempt', '1'],
      ['run', '--campaign', campaign.id, '--case', 'BCVE-6124', '--lane', 'cutoff_clean', '--trial', '4', '--attempt', '1'],
      ['run', '--campaign', campaign.id, '--case', 'BCVE-6124', '--lane', 'cutoff_clean', '--trial', '1', '--attempt', 'next'],
    ]) expect(() => parseCampaignArgs(argv, campaign)).toThrow()
  })

  it('supports exact-only, case-scoped verify/report, and escalated shadow trials', () => {
    expect(parseCampaignArgs(['evaluate', '--campaign', campaign.id, '--case', 'BCVE-6124', '--lane', 'cutoff_clean', '--trial', '1', '--attempt', '1', '--exact-only'], campaign)).toMatchObject({ exactOnly: true })
    expect(parseCampaignArgs(['verify', '--campaign', campaign.id, '--case', 'BCVE-6124'], campaign)).toMatchObject({ caseId: 'BCVE-6124' })
    expect(parseCampaignArgs(['report', '--campaign', campaign.id, '--case', 'BCVE-6124'], campaign)).toMatchObject({ caseId: 'BCVE-6124' })
    expect(parseCampaignArgs(['run', '--campaign', campaign.id, '--case', 'BCVE-6124', '--lane', 'design_shadow', '--trial', '3', '--attempt', '1'], campaign).identity.trial).toBe(3)
  })

  it('parses an absolute parent receipt only for measured run and resume coordinates', () => {
    const argv = ['run', '--campaign', campaign.id, '--case', 'BCVE-6124', '--lane', 'cutoff_clean', '--trial', '1', '--attempt', '1', '--parent-receipt', '/receipts/attempt-1.json']
    expect(parseCampaignArgs(argv, campaign)).toMatchObject({ parentReceiptPath: '/receipts/attempt-1.json' })
    expect(() => parseCampaignArgs([...argv.slice(0, -1), 'relative.json'], campaign)).toThrow(/absolute/i)
  })
})
