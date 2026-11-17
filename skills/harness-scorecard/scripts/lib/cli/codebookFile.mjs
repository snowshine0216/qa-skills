// Reads the signed escape codebook from this repo (I/O edge). The codebook is committed next to
// the answer key, so it is resolved from the running code's checkout, not the data root.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { codebookOrNull } from '../metrics/codebook.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
export const CODEBOOK_PATH = join(REPO_ROOT, 'docs', '2026-11-14-claim-ledger', 'escape-codebook.md')

// → the signed codebook, or null when the file is missing, unsigned or has no codes.
export const readCodebook = (path = CODEBOOK_PATH) => (existsSync(path) ? codebookOrNull(readFileSync(path, 'utf8')) : null)
