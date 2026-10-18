import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { digestBytes } from '../../../../../lib/q4-workflow/evidence/codec.mjs'

// Draft-only RCA owner home. Jira and publication effects are hard-suppressed.
export function createDraftOnlyRcaOwner(root) {
  if (typeof root !== 'string' || !root.trim()) throw new Error('INVALID_OPTIONS')
  mkdirSync(root, { recursive: true })
  return {
    effects: { jira: false, publication: false },
    async draft({ issueKey, episodeId, body, dispatchKey }) {
      const dir = join(root, issueKey, episodeId.replaceAll(':', '_'))
      mkdirSync(dir, { recursive: true })
      const path = join(dir, 'short-rca.md')
      const metaPath = join(dir, 'dispatch.json')
      if (existsSync(metaPath)) {
        const prior = JSON.parse(readFileSync(metaPath, 'utf8'))
        if (prior.dispatchKey === dispatchKey) {
          return { path, digest: prior.digest, revision: prior.revision, replay: true, effects: { jira: 0, publication: 0 } }
        }
      }
      writeFileSync(path, body)
      const digest = digestBytes(body)
      const revision = `rca-${digest.slice(0, 12)}`
      writeFileSync(metaPath, JSON.stringify({ dispatchKey, digest, revision, review: 'unreviewed' }))
      return { path, digest, revision, replay: false, effects: { jira: 0, publication: 0 } }
    },
  }
}
