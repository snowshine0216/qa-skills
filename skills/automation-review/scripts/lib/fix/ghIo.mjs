// The one GitHub read of `run.sh fix-record` (SPEC-actions F5), I/O edge: `gh pr view <url> --json
// isDraft,url,headRefName` through the gh CLI on the caller's PATH (env.PATH; tests put a fake first).
// Read-only: fix-record never creates, edits, readies or merges a PR.
import { execFile as execFileCallback } from 'node:child_process'
import { promisify } from 'node:util'

const execFile = promisify(execFileCallback)
const TIMEOUT_MS = 60 * 1000

const firstLine = (error) => String(error.stderr || error.message || error).trim().split('\n')[0]

/** @returns {{ prView: (url) => Promise<{ ok: true, isDraft, url, headRefName } | { ok: false, reason }> }} */
export const createGhIo = ({ env = process.env } = {}) => ({
  prView: async (url) => {
    try {
      const { stdout } = await execFile('gh', ['pr', 'view', url, '--json', 'isDraft,url,headRefName'], { env, encoding: 'utf8', timeout: TIMEOUT_MS })
      const view = JSON.parse(stdout)
      return { ok: true, isDraft: view.isDraft === true, url: view.url, headRefName: view.headRefName }
    } catch (error) {
      return { ok: false, reason: firstLine(error) }
    }
  },
})
