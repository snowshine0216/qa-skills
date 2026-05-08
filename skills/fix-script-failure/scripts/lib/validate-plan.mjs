// Defensive JSON validator for fix_plan_raw.json.
// Re-encodes raw 0x00-0x1F bytes inside JSON string literals to their
// proper escape sequences so the output survives strict JSON re-parse
// (jq -c | jq .) downstream.

/**
 * Scan `input` (a JSON text) with a small state machine and escape any raw
 * control characters (0x00–0x1F, excluding 0x09 tab) that appear inside
 * JSON string literals. Returns the cleaned text and a count of replacements.
 *
 * @param {string} input
 * @returns {{ cleaned: string, count: number }}
 */
export function cleanControlChars(input) {
  let out = ''
  let count = 0
  let inString = false
  let afterEscape = false

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    const code = ch.charCodeAt(0)

    if (!inString) {
      out += ch
      if (ch === '"') inString = true
      continue
    }

    // inString === true
    if (afterEscape) {
      out += ch
      afterEscape = false
      continue
    }
    if (ch === '\\') {
      out += ch
      afterEscape = true
      continue
    }
    if (ch === '"') {
      out += ch
      inString = false
      continue
    }
    if (code === 0x09) { out += ch; continue }   // tab whitelist
    if (code === 0x0A) { out += '\\n'; count++; continue }
    if (code === 0x0D) { out += '\\r'; count++; continue }
    if (code === 0x08) { out += '\\b'; count++; continue }
    if (code === 0x0C) { out += '\\f'; count++; continue }
    if (code < 0x20) {
      out += '\\u' + code.toString(16).padStart(4, '0')
      count++
      continue
    }
    out += ch
  }

  return { cleaned: out, count }
}

const STRING_FIELDS = [
  'errorType', 'strategy', 'targetFile', 'locatorSnippet',
  'oldValue', 'newValue', 'rationale',
]

/**
 * Validate that `plan` contains all required fields with the correct types.
 *
 * @param {object} plan
 * @returns {{ ok: boolean, error?: string }}
 */
export function validateContract(plan) {
  for (const f of STRING_FIELDS) {
    if (!(f in plan)) return { ok: false, error: `missing required field: ${f}` }
    if (typeof plan[f] !== 'string') return { ok: false, error: `field ${f} must be string, got ${typeof plan[f]}` }
  }
  if (!('confidence' in plan)) return { ok: false, error: 'missing required field: confidence' }
  if (typeof plan.confidence !== 'number') return { ok: false, error: `field confidence must be number, got ${typeof plan.confidence}` }
  return { ok: true }
}

// CLI entry point — only runs when executed directly (not when imported as a module).
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

function main(argv) {
  const path = argv[2]
  if (!path) {
    process.stderr.write('Usage: validate-plan.mjs <fix_plan_raw.json>\n')
    process.exit(2)
  }

  const raw = readFileSync(path, 'utf8')
  const { cleaned, count } = cleanControlChars(raw)

  let parsed
  try {
    parsed = JSON.parse(cleaned)
  } catch (err) {
    process.stderr.write(`[validate-plan] JSON parse error after clean: ${err.message}\n`)
    process.exit(1)
  }

  const contract = validateContract(parsed)
  if (!contract.ok) {
    process.stderr.write(`[validate-plan] contract violation: ${contract.error}\n`)
    process.exit(1)
  }

  const reEmitted = JSON.stringify(parsed, null, 2) + '\n'
  const tmp = `${path}.tmp`
  writeFileSync(tmp, reEmitted, 'utf8')
  renameSync(tmp, path)

  if (count > 0) {
    process.stderr.write(`[validate-plan] re-encoded ${count} control char(s) inside string fields\n`)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv)
}
