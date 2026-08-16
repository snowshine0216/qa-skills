import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'

export const evidenceSha256 = (value) => sha256(canonicalJson(value))
