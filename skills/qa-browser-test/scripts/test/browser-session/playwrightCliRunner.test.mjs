import { describe, expect, it, vi } from 'vitest'
import { runPlaywrightCli } from '../../lib/browser-session/playwrightCliRunner.mjs'

describe('runPlaywrightCli', () => {
  it('threads an explicit cwd to the process boundary', async () => {
    const spawn = vi.fn(() => ({ status: 0, stdout: '', stderr: '' }))
    await runPlaywrightCli(['list'], { cwd: '/checkout', spawn })
    expect(spawn).toHaveBeenCalledWith('playwright-cli', ['list'], { encoding: 'utf8', cwd: '/checkout' })
  })
})
