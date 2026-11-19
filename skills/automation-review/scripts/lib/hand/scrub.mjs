// Secret scrubbing for the hand files (Checkpoint D 11), pure. judgment/scrub.mjs scrubStrings
// replaces every value of 4+ characters wherever it appears; a shorter password would garble text
// that way, so here it is also replaced as an exact whole token (not inside a longer run of letters
// or digits). Used for every file hand-resume writes from agent text: the kept output, the final
// record, and the results that reach HAND-REPORT, outcomes and run.json.
import { MIN_SECRET_LENGTH, SECRET_MARK, scrubStrings } from '../judgment/scrub.mjs'

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const tokenPattern = (shorts) => (shorts.length === 0
  ? null
  : new RegExp(`(?<![A-Za-z0-9])(?:${shorts.toSorted((a, b) => b.length - a.length).map(escape).join('|')})(?![A-Za-z0-9])`, 'g'))

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

const walkStrings = (value, fn) => {
  if (typeof value === 'string') return fn(value)
  if (Array.isArray(value)) return Object.freeze(value.map((v) => walkStrings(v, fn)))
  if (!isPlainObject(value)) return value
  return Object.freeze(Object.fromEntries(Object.entries(value).map(([k, v]) => [fn(k), walkStrings(v, fn)])))
}

/** A deep copy of `value` with every secret replaced: long ones anywhere, short ones as whole tokens. */
export const scrubHand = (value, secrets) => {
  const long = scrubStrings(value, secrets)
  const pattern = tokenPattern([...new Set(secrets)].filter((s) => typeof s === 'string' && s !== '' && s.length < MIN_SECRET_LENGTH))
  return pattern === null ? long : walkStrings(long, (s) => s.replace(pattern, SECRET_MARK))
}
