// I/O edge: the ai-missed label write, one `bash jira-label.sh add-ai-missed <KEY>` per call.
// Shares client.mjs's invoker, so the timeout and the exit-code map match the reads.
// write(key) → { ok: true, code: null } | { ok: false, code } and never throws.
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { JIRA_CALL_TIMEOUT_MS, createInvoker, runScript } from './client.mjs'

export const LABEL_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'jira-label.sh')

export const createLabelWriter = ({ scriptPath = LABEL_SCRIPT, run = runScript, timeoutMs = JIRA_CALL_TIMEOUT_MS } = {}) => {
  const invoker = createInvoker({ scriptPath, run, timeoutMs })
  return {
    write: async (key) => {
      try {
        const result = await invoker.invoke(['add-ai-missed', key])
        return result.ok ? { ok: true, code: null } : { ok: false, code: result.code }
      } catch {
        return { ok: false, code: 'RUNTIME' }
      }
    },
  }
}
