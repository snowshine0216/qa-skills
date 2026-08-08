import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { main, recoveryEventFor } from '../lib/cmd-repair-review-journal.mjs'

describe('repair Review Center journal command', () => {
  it('returns conventional help and usage exit codes without touching repository state', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})

    await expect(main(['--help'])).resolves.toBe(0)
    await expect(main([])).resolves.toBe(1)
    expect(log.mock.calls.flat().join('\n')).toContain('repair-review-journal')
    expect(error.mock.calls.flat().join('\n')).toContain('--state-root is required')
    log.mockRestore()
    error.mockRestore()
  })

  it('derives one deterministic recovery event ID from the repair and validated journal', () => {
    const repair = { mode: 'quarantined-tail', original_quarantine_path: '/q/original', suffix_quarantine_path: '/q/suffix' }
    const events = [{ event_id: 'existing', event_hash: 'sha256:one' }]

    expect(recoveryEventFor(repair, events)).toEqual(recoveryEventFor(repair, events))
    expect(recoveryEventFor(repair, events).event_id).not.toBe(recoveryEventFor(repair, [...events, { event_id: 'next', event_hash: 'sha256:two' }]).event_id)
  })

  it('uses the recovery event ID frozen in a prepared repair operation', () => {
    const repair = { mode: 'quarantined-tail', recovery_event_id: `journal:repair:${'a'.repeat(64)}` }
    expect(recoveryEventFor(repair, [])).toMatchObject({ event_id: repair.recovery_event_id })
    expect(recoveryEventFor(repair, [{ event_id: 'later', event_hash: 'sha256:later' }])).toMatchObject({ event_id: repair.recovery_event_id })
  })

  it('is exposed through run.sh help and the dashboard operator README', async () => {
    const root = resolve(import.meta.dirname, '..', '..', '..')
    const [runScript, readme] = await Promise.all([
      readFile(resolve(root, 'skills/strategy-knowledge/scripts/run.sh'), 'utf8'),
      readFile(resolve(root, 'tools/knowledge-dashboard/README.md'), 'utf8'),
    ])
    expect(runScript).toContain('repair-review-journal)')
    expect(runScript).toContain('Repair/reconcile the Review Center journal')
    expect(readme).toContain('run.sh repair-review-journal --state-root')
    expect(readme).toContain('--replacement <validated-jsonl>')
  })
})
