import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sha256 } from '../../../lib/dashboard/source.mjs'
export const at = '2026-10-29T16:00:00Z'
export const row = (tc, change = {}) => ({ tc, specFile: 'specs/synthetic.js', class: 'script', outcome: 'not-fixed', reason: 'owner-declined', note: 'SYNTHETIC consumer demonstration', at, ...change })
export function artifact(root, id = 'supplied', rows = [row('TC-1')], change = {}) {
  const data = { schema: 'qa-progress-supplied-script-outcomes/v1', job: 'synthetic-job', build: 10,
    observedAt: '2026-10-30T04:00:00Z', synthetic: true, outcomes: rows, ...change }
  const bytes = JSON.stringify(data)
  writeFileSync(join(root, `${id}.json`), bytes)
  return { id, type: 'script-job-outcomes', path: `${id}.json`, sha256: sha256(bytes) }
}
export function proof(root, tc = 'TC-fixed', changes = {}) {
  const runs = [1, 2, 3].map(n => {
    const fact = { id: `execution-${n}`, job: 'synthetic-job', build: 10, candidateRevision: 'candidate-A', tc,
      specFile: 'specs/synthetic.js', at: '2026-10-29T15:00:00Z', result: 'pass', retries: 0, visibleFailures: 0, ...changes }
    const bytes = JSON.stringify(fact), path = `${tc}-run-${n}.json`
    writeFileSync(join(root, path), bytes)
    return { ...fact, evidence: { path, sha256: sha256(bytes) } }
  })
  return { candidateRevision: 'candidate-A', runs }
}
