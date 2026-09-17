import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { describe, expect, test, vi } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const execFileAsync = promisify(execFile)
const cli = 'tools/cdt-recovery/scripts/check.mjs'
const contractUrl = new URL('../../../../docs/plans/customer-defect-trends-recovery/execution-contract.json', import.meta.url)
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

describe('stage evidence gate hook', () => {
  test('automated evidence is non-recursive and uses exact discovered test identities', () => {
    const contract = JSON.parse(readFileSync(contractUrl, 'utf8'))
    const rows = Object.fromEntries(contract.stages['0'].automated.map(row => [row.id, row]))
    expect(Object.keys(rows)).toEqual(['A0.1', 'A0.2', 'A0.3', 'A0.4', 'A0.5'])
    expect(rows['A0.2'].argv.join(' ')).not.toContain('tools/cdt-recovery/scripts/check.mjs --stage 0')
    expect(rows['A0.2'].expectedTests).toEqual(['canonical literal invocation reaches the gate and returns its typed schema'])
    expect(rows['A0.4'].argv).toEqual(['node', '--test',
      'skills/implementation-plan/tests/*.test.mjs', 'skills/stage-done/tests/*.test.mjs'])
    expect(rows['A0.4'].expectedTests).toEqual(expect.arrayContaining([
      'accepts a concrete item while requiring semantic review',
      'implement executes one approved active packet and stops without committing',
      'pure validator recomputes every artifact, prompt, input, and provenance hash',
      'requires ordered acceptance gate checkpoint merge handoff and stop',
    ]))
    for (const row of Object.values(rows)) {
      expect(row.expectedTests.every(name => name.includes(' '))).toBe(true)
    }
  })

  test('canonical literal invocation reaches the gate and returns its typed schema', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cdt-gate-hook-red-'))
    try {
      await expect(execFileAsync(process.execPath, [cli, '--stage', '0', '--contract', join(root, 'missing-contract.json'),
        '--receipt', join(root, 'missing-receipt.json'), '--evidence-root', root], {
        cwd: process.cwd(), timeout: NODE_TIMEOUT_MS,
      }))
        .rejects.toMatchObject({ code: 2, stdout: expect.stringContaining('"schema":"cdt-stage-gate-result/v1"') })
    } finally { await rm(root, { recursive: true, force: true }) }
  })

  test('accepts canonical and legacy receipt spellings and rejects ambiguous arguments', async () => {
    const { parseGateArguments } = await import('../../scripts/check.mjs')
    const expected = { stage: '0', contract: 'contract.json', receipts: 'receipt.json', evidenceRoot: 'evidence' }
    expect(parseGateArguments(['--stage', '0', '--contract', 'contract.json', '--receipt', 'receipt.json', '--evidence-root', 'evidence'])).toEqual(expected)
    expect(parseGateArguments(['--stage', '0', '--contract', 'contract.json', '--receipts', 'receipt.json', '--evidence-root', 'evidence'])).toEqual(expected)
    expect(parseGateArguments(['--stage', '0', '--receipt', 'one', '--receipts', 'two'])).toBeNull()
    expect(parseGateArguments(['--stage', '0', '--stage', '1'])).toBeNull()
    expect(parseGateArguments(['--stage'])).toBeNull()
    expect(parseGateArguments(['--stage', '0', '--unknown', 'value'])).toBeNull()
  })

  test('emits exact ready fields and validated digests', async () => {
    const { runGateHook } = await import('../../scripts/check.mjs')
    const contractBytes = Buffer.from(JSON.stringify({ approvedPlan: { sha256: 'a'.repeat(64) } }))
    const receiptBytes = Buffer.from(JSON.stringify({ packetDigest: 'b'.repeat(64), approval: { evidenceDigest: 'c'.repeat(64) },
      personalInstallationDigest: 'f'.repeat(64), rootSessionId: 'receipt-injection', handoffPath: 'receipt/handoff.md' }))
    const write = vi.fn()
    const checked = { exitCode: 0, output: { issues: [] } }
    Object.defineProperty(checked, 'gateContext', { value: { packetValid: true, packetDigest: 'b'.repeat(64), installationValid: true,
      personalInstallationDigest: 'd'.repeat(64), packet: { personalInstallationDigest: 'd'.repeat(64),
        rootSessionId: 'root-A', sessionIdentityAssurance: 'host-provided', freshSessionUserRef: null,
        sessionObservabilityLimit: null, handoffPath: 'docs/handoffs/recovery.md', transitionReceiptPath: 'evidence/transition.json' } } })
    const result = await runGateHook({
      argv: ['--stage', '0', '--contract', 'contract.json', '--receipt', 'receipt.json', '--evidence-root', 'evidence'],
      run: vi.fn(async () => checked),
      readBytes: vi.fn(async path => path === 'contract.json' ? contractBytes : receiptBytes),
      write,
    })
    expect(result).toEqual({ exitCode: 0, output: { schema: 'cdt-stage-gate-result/v1', status: 'ready',
      stageId: '0', gate: 'stage-evidence', planSha256: 'a'.repeat(64), packetSha256: 'b'.repeat(64),
      evidenceSha256: 'c'.repeat(64),
      contractSha256: hash(contractBytes), personalInstallationDigest: 'd'.repeat(64), rootSessionId: 'root-A',
      sessionIdentityAssurance: 'host-provided', freshSessionUserRef: null, sessionObservabilityLimit: null,
      handoffPath: 'docs/handoffs/recovery.md', transitionReceiptPath: 'evidence/transition.json',
      acceptedLimitations: [], issues: [] } })
    expect(write).toHaveBeenCalledWith(result.output)
  })

  test('blocks with null packet digest when packet validation disagrees', async () => {
    const { runGateHook } = await import('../../scripts/check.mjs')
    const contractBytes = Buffer.from(JSON.stringify({ approvedPlan: { sha256: 'a'.repeat(64) } }))
    const receiptBytes = Buffer.from(JSON.stringify({ packetDigest: 'b'.repeat(64), personalInstallationDigest: 'd'.repeat(64),
      rootSessionId: 'receipt-injection', sessionIdentityAssurance: 'operator-attested', freshSessionUserRef: 'user-message:fake',
      sessionObservabilityLimit: 'fake', handoffPath: 'receipt/handoff.md', transitionReceiptPath: 'receipt/transition.json' }))
    const issue = { code: 'PACKET_DIGEST_MISMATCH', requirementId: 'R15', evidenceId: 'dispatch-packet', expected: 'c', actual: 'b' }
    const checked = { exitCode: 4, output: { issues: [issue] } }
    Object.defineProperty(checked, 'gateContext', { value: { packetValid: false, packetDigest: 'c'.repeat(64), installationValid: false,
      personalInstallationDigest: 'd'.repeat(64), packet: { rootSessionId: 'unvalidated' } } })
    const result = await runGateHook({ argv: ['--stage', '0', '--contract', 'contract.json', '--receipt', 'receipt.json'],
      run: async () => checked, readBytes: async path => path === 'contract.json' ? contractBytes : receiptBytes, write: () => {} })
    expect(result.output).toEqual(expect.objectContaining({ schema: 'cdt-stage-gate-result/v1', status: 'blocked',
      planSha256: 'a'.repeat(64), packetSha256: null, evidenceSha256: null,
      contractSha256: hash(contractBytes), personalInstallationDigest: null, rootSessionId: null,
      sessionIdentityAssurance: null, freshSessionUserRef: null, sessionObservabilityLimit: null,
      handoffPath: null, transitionReceiptPath: null, issues: [issue] }))
  })

  test('preserves operator-attested null semantics from the validated packet', async () => {
    const { createGateResult } = await import('../../scripts/lib/evidence/gateResult.mjs')
    const packetDigest = 'b'.repeat(64); const installationDigest = 'd'.repeat(64)
    const output = createGateResult({ stageId: '0', exitCode: 0, issues: [],
      contract: { approvedPlan: { sha256: 'a'.repeat(64) } }, contractBytes: Buffer.from('contract'),
      receipt: { packetDigest, approval: { evidenceDigest: 'c'.repeat(64) } },
      packetValidation: { packetValid: true, packetDigest, installationValid: true,
        personalInstallationDigest: installationDigest, packet: { personalInstallationDigest: installationDigest,
          rootSessionId: null, sessionIdentityAssurance: 'operator-attested', freshSessionUserRef: 'user-message:fresh-root',
          sessionObservabilityLimit: 'host root-session identity unavailable', handoffPath: 'docs/handoff.md',
          transitionReceiptPath: 'evidence/transition.json' } } })
    expect(output).toMatchObject({ status: 'ready', personalInstallationDigest: installationDigest,
      rootSessionId: null, sessionIdentityAssurance: 'operator-attested', freshSessionUserRef: 'user-message:fresh-root',
      sessionObservabilityLimit: 'host root-session identity unavailable', acceptedLimitations: [] })
  })

  test('gate hook emits only validated canonical accepted limitations from runCheck context', async () => {
    const { runCheck, runGateHook } = await import('../../scripts/check.mjs')
    const accepted = { decisionId: 'A7.2', stageId: '7', evidenceId: 'A7.2', technicalStatus: 'failed',
      decisionSha256: 'd'.repeat(64), sourceAttemptSha256s: ['1'.repeat(64)],
      requiredTestsProofSha256s: ['2'.repeat(64), '3'.repeat(64)], rawIssueDigest: '4'.repeat(64) }
    const spoof = { ...accepted, evidenceId: 'A7.4' }
    const contract = { approvedPlan: { sha256: 'a'.repeat(64) }, requirementBaseline: { sourcePath: 'requirements.md' },
      stages: { 7: { id: '7' } } }
    const receipt = { packetDigest: 'b'.repeat(64), acceptedLimitations: [spoof] }
    const contractBytes = Buffer.from(JSON.stringify(contract)); const receiptBytes = Buffer.from(JSON.stringify(receipt))
    const outcomes = [{ valid: false, issues: [{ code: 'OPEN_STAGE7_LEDGER', evidenceId: 'R15' }] }]
    Object.defineProperty(outcomes, 'acceptedLimitations', { value: [accepted] })
    const run = options => runCheck({ ...options,
      readJson: async path => path === 'contract.json' ? contract : receipt,
      readText: async () => 'requirements', evaluate: async () => outcomes, write: () => {} })
    const result = await runGateHook({ argv: ['--stage', '7', '--contract', 'contract.json', '--receipt', 'receipt.json'],
      run, readBytes: async path => path === 'contract.json' ? contractBytes : receiptBytes, write: () => {} })
    expect(result.output).toMatchObject({ status: 'blocked', acceptedLimitations: [accepted],
      issues: [expect.objectContaining({ code: 'OPEN_STAGE7_LEDGER' })] })
    expect(result.output.acceptedLimitations).not.toContainEqual(spoof)
  })

  test('forwards the explicit evidence root into the read-only checker', async () => {
    const { runGateHook } = await import('../../scripts/check.mjs')
    const checked = { exitCode: 2, output: { issues: [{ code: 'MISSING_CONTRACT' }] } }
    const run = vi.fn(async () => checked)
    await runGateHook({ argv: ['--stage', '0', '--contract', 'contract.json', '--receipt', 'receipt.json', '--evidence-root', '/tmp/evidence'],
      run, readBytes: async () => { throw new Error('missing') }, write: () => {} })
    expect(run).toHaveBeenCalledWith(expect.objectContaining({
      argv: ['--stage', '0', '--contract', 'contract.json', '--receipt', 'receipt.json', '--evidence-root', '/tmp/evidence'],
      evidenceRoot: '/tmp/evidence',
    }))
  })
})
