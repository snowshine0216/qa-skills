// `escape-codes` — write a spawn manifest asking an agent to propose an escape codebook
// (SPEC-stage-3 §5). I/O edge: reads the corrected ledger, writes one manifest; run.mjs prints
// `SPAWN_MANIFEST: <path>` and stops. The orchestrator dispatches it; no agent is run from here.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadLedger } from './statusCommand.mjs'
import { CODEBOOK_PATH } from './codebookFile.mjs'
import { buildEscapeCodesManifest, confirmedEscapes, guidanceFor } from './escapeCodesManifest.mjs'
import { CODEBOOK_TARGET } from '../metrics/codebook.mjs'

const todayInShanghai = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())

export const escapeCodesCommand = (paths, _args = [], { today = todayInShanghai, codebookPath = CODEBOOK_PATH } = {}) => {
  const escapes = confirmedEscapes(loadLedger(paths).rows)
  const dir = join(paths.dir, 'escape-codes', today())
  const manifest = buildEscapeCodesManifest({ escapes, dir, codebookPath })
  const spawnManifest = join(dir, 'manifest.json')
  mkdirSync(dir, { recursive: true })
  writeFileSync(spawnManifest, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  return {
    exitCode: 0, spawnManifest, proposal: join(dir, 'proposal.md'),
    escapes: escapes.length, target: CODEBOOK_TARGET, guidance: guidanceFor(escapes.length), next: manifest.resumeHint,
  }
}
