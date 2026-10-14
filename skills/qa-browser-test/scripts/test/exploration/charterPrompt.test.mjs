import { describe, expect, it } from 'vitest'
import { buildCharterPrompt } from '../../lib/exploration/charterPrompt.mjs'
import { charter } from './fixtures/charterValidationFixtures.mjs'

describe('exploration charter executor prompt', () => {
  it('instructs exploration executor to use receipted action gateway for every browser command', () => {
    const input = charter()
    const runDir = '/runs/run-1'
    const prompt = buildCharterPrompt(input, { runDir, generation: 1 })
    const actionPath = `${runDir}/auxiliary/${input.charter_id}/attempts/1/actions/action-<permit-sequence>.json`

    expect(prompt).toContain(`run-exploration-action ${runDir} --aux-id ${input.charter_id} --generation 1 --action-argv-file ${actionPath}`)
    expect(prompt).toContain('exactly one JSON argv array')
    expect(prompt).toContain('including observations')
    expect(prompt).toContain(`record-checkpoint ${runDir}`)
    expect(prompt).toContain('control_response.json')
    expect(prompt).toContain('before every action')
    expect(prompt).toContain('12 permits')
    expect(prompt).toContain('deadline')
    expect(prompt).toContain('stop_safe')
    expect(prompt).toContain('no planned coverage credit')
    expect(prompt).not.toMatch(/\bplaywright-cli\b|\beval\b|\brun-code\b/)
  })

  it.each([
    [{ runDir: '', generation: 1 }],
    [{ runDir: '/runs/run-1', generation: 0 }],
    [{ runDir: '/runs/run-1', generation: 2 }],
    [undefined],
  ])('fails closed when executor identity is unavailable %#', (context) => {
    const prompt = buildCharterPrompt(charter(), context)
    expect(prompt).toContain('STOP_SAFE')
    expect(prompt).not.toContain('run-exploration-action')
  })
})
