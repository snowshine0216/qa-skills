import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runFindingsSync } from '../lib/findingsSyncRunner.mjs'

function makeFakeCli(dir, payload, exitCode = 0) {
  const cli = join(dir, 'fake-strategy-test-run')
  writeFileSync(cli, `#!/bin/sh\necho '${JSON.stringify(payload)}'\nexit ${exitCode}\n`, 'utf8')
  chmodSync(cli, 0o755)
  return cli
}

describe('findingsSyncRunner', () => {
  let tmp
  beforeEach(() => { tmp = mkdtempSync(join(tmpdir(), 'fsr-')) })
  afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

  it('parses {ok, applied_files, already_promoted} from --json stdout', async () => {
    const cli = makeFakeCli(tmp, { ok: true, synced: 2, applied_files: ['skills/strategy-test/a.md'], already_promoted: ['skills/strategy-test/b.md'] })
    const result = await runFindingsSync({ cli, strategyTestRunDir: '/st', repoRoot: '/repo' })
    expect(result.ok).toBe(true)
    expect(result.syncedFiles).toEqual(['skills/strategy-test/a.md'])
    expect(result.alreadyPromoted).toEqual(['skills/strategy-test/b.md'])
  })

  it('returns ok:false + syncedFiles:[] when sync-findings exits non-zero', async () => {
    const cli = makeFakeCli(tmp, { ok: false, error_code: 'CONSOLIDATION_FAILED', message: 'boom' }, 1)
    const result = await runFindingsSync({ cli, strategyTestRunDir: '/st', repoRoot: '/repo' })
    expect(result.ok).toBe(false)
    expect(result.syncedFiles).toEqual([])
    expect(result.error).toMatchObject({ error_code: 'CONSOLIDATION_FAILED' })
  })

  it('throws when JSON output is malformed', async () => {
    const cli = join(tmp, 'malformed-cli')
    writeFileSync(cli, `#!/bin/sh\necho 'not json'\nexit 0\n`, 'utf8')
    chmodSync(cli, 0o755)
    await expect(runFindingsSync({ cli, strategyTestRunDir: '/st', repoRoot: '/repo' })).rejects.toThrow(/SYNC_FINDINGS_BAD_JSON/)
  })

  it('throws SYNC_FINDINGS_SPAWN_ERROR when the CLI binary does not exist', async () => {
    const cli = join(tmp, 'no-such-binary')
    await expect(runFindingsSync({ cli, strategyTestRunDir: '/st', repoRoot: '/repo' })).rejects.toThrow(/SYNC_FINDINGS_SPAWN_ERROR/)
  })

  it('throws SYNC_FINDINGS_KILLED when terminated by a non-SIGTERM signal', async () => {
    const cli = join(tmp, 'sigkill-cli')
    writeFileSync(cli, `#!/bin/sh\nkill -9 $$\n`, 'utf8')
    chmodSync(cli, 0o755)
    await expect(runFindingsSync({ cli, strategyTestRunDir: '/st', repoRoot: '/repo' })).rejects.toThrow(/SYNC_FINDINGS_KILLED/)
  })
})
