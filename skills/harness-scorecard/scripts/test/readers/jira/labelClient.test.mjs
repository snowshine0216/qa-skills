// labelClient: one `bash <script> add-ai-missed <KEY>` per write. A fake script records its args
// and exits with a chosen code; nothing reaches Jira.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { LABEL_SCRIPT, createLabelWriter } from '../../../lib/readers/jira/labelClient.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'hs-label-client-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const fakeScript = (exitCode, stdout = '{"ok":true,"key":"BCIN-7","label":"ai-missed"}') => {
  const path = join(dir, 'fake-label.sh')
  writeFileSync(path, `printf '%s\\n' "$*" >> "${join(dir, 'args.log')}"\nprintf '%s' '${stdout}'\nexit ${exitCode}\n`)
  return path
}
const calls = () => readFileSync(join(dir, 'args.log'), 'utf8').trim().split('\n')

describe('createLabelWriter (fake script)', () => {
  it('defaults to jira-label.sh next to jira-read.sh', () => {
    expect(LABEL_SCRIPT).toMatch(/harness-scorecard\/scripts\/jira-label\.sh$/)
  })

  it('exit 0 → ok, code null; the only args are the verb and the key', async () => {
    const writer = createLabelWriter({ scriptPath: fakeScript(0), timeoutMs: BASH_TIMEOUT_MS })
    expect(await writer.write('BCIN-7')).toEqual({ ok: true, code: null })
    expect(calls()).toEqual(['add-ai-missed BCIN-7'])
  })

  it('exit 3 → AUTH, never throws', async () => {
    const writer = createLabelWriter({ scriptPath: fakeScript(3, ''), timeoutMs: BASH_TIMEOUT_MS })
    expect(await writer.write('BCIN-7')).toEqual({ ok: false, code: 'AUTH' })
  })

  it('a runner that throws becomes RUNTIME', async () => {
    const writer = createLabelWriter({ run: async () => { throw new Error('boom') } })
    expect(await writer.write('BCIN-7')).toEqual({ ok: false, code: 'RUNTIME' })
  })
})
