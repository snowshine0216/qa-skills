// I/O boundary for <data dir>/delivery-releases.jsonl (SPEC-feature-delivery §3.1): append-only, one
// JSON line per change ({ at, action, release }). Reading and the replay live in
// readers/delivery/inputsRead.mjs and lib/delivery/releases.mjs.
import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { RELEASES_FILE } from '../readers/delivery/inputsRead.mjs'

export const appendReleaseChange = (dataDir, line) => {
  mkdirSync(dataDir, { recursive: true })
  appendFileSync(join(dataDir, RELEASES_FILE), `${JSON.stringify(line)}\n`, 'utf8')
}
