// Pure probe-result JSON recovery + parsing (batch-6). Extracted out of
// uxAccessProbe.mjs, which re-exports parseProbeResult for back-compat (see
// its own comment) — this leaf carries no I/O, no env, no clock.
//
// The orchestrator loop writes a subagent's RESPONSE over its output_file (SKILL.md,
// "Resume / re-emit handshake"), so this text may arrive fenced, or as a JSON object with
// prose wrapped around it. Recover the object in both cases; anything with no object at all
// is a genuine probe-invalid. Recovery cannot manufacture a pass — the object still has to
// carry reached:true and real markers for decidePreflight to authenticate it.
const MAX_CANDIDATES = 50
const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

const stripFence = (raw) => raw.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '')

// Scans out each balanced, top-level {...} span. String-aware, so braces inside quoted
// bodyText don't skew the depth count. Each span is delimited by its OWN closing brace —
// anchoring candidates on the text's last '}' instead would mean only the final object could
// ever parse, silently hard-selecting it.
function extractObjectSpans(text) {
  const spans = []
  let depth = 0
  let start = -1
  let inStr = false
  let esc = false
  for (let i = 0; i < text.length && spans.length < MAX_CANDIDATES; i += 1) {
    const c = text[i]
    if (inStr) {
      if (esc) esc = false
      else if (c === '\\') esc = true
      else if (c === '"') inStr = false
      continue
    }
    if (c === '"') inStr = true
    else if (c === '{') { if (depth === 0) start = i; depth += 1 }
    else if (c === '}' && depth > 0) {
      depth -= 1
      if (depth === 0 && start !== -1) { spans.push(text.slice(start, i + 1)); start = -1 }
    }
  }
  return spans
}

// The prompt contracts "the JSON object alone", so the strict parse is the expected path.
// Recovery exists only because the orchestrator writes an agent's RESPONSE over output_file
// and agents fence or narrate. Recovery must never GUESS between objects: an agent that
// reports a login wall and then helpfully shows what an authenticated result would look like
// hands us two well-formed objects, and picking the wrong one passes the gate on a wall.
// Ambiguity therefore halts.
// Returns { parsed } | { error }.
function parseLoosely(text) {
  try {
    const direct = JSON.parse(stripFence(text))
    if (isPlainObject(direct)) return { parsed: direct }
  } catch { /* fall through to recovery */ }

  // Only objects that actually carry `reached` are probe results; prose braces, `{}`, and
  // quoted snippets are not, and must not displace the real one.
  const candidates = extractObjectSpans(text)
    .map((span) => { try { return JSON.parse(span) } catch { return undefined } })
    .filter((o) => isPlainObject(o) && Object.prototype.hasOwnProperty.call(o, 'reached'))

  if (candidates.length === 1) return { parsed: candidates[0] }
  if (candidates.length > 1) {
    return { error: `the agent emitted ${candidates.length} probe objects; the contract is one JSON object alone, and guessing between them could pass the gate on a login wall` }
  }
  return { error: `no JSON probe object in the agent's result (got: ${text.slice(0, 80)})` }
}

// Pure: probe-agent JSON text → { probe, failure }. A reached login wall is a PROBE, not a
// failure — decidePreflight is what calls it unauthenticated, and the halt renderer needs
// the distinction to print the right reason.
export function parseProbeResult(raw) {
  const text = String(raw || '').trim()
  if (!text) return { probe: null, failure: 'probe-empty: the probe agent wrote no result' }

  const { parsed, error } = parseLoosely(text)
  if (error) return { probe: null, failure: `probe-invalid: ${error}` }

  const tier = String(parsed.tier || 'unknown')

  // reached is checked FIRST so a wall the probe DID reach is diagnosed as a login wall
  // rather than "never reached" — but ONLY for a well-formed reached object. Both guards
  // below are load-bearing: without them a partial or self-contradictory object scores as
  // AUTHENTICATED, which silently builds a whole QA plan from a login wall (or from a page
  // that never rendered at all). That is the worst failure this module has.
  if (parsed.reached === true) {
    // The prompt contracts failure:null whenever reached is true, so a failure here means
    // the agent contradicted itself ("reached the page" + "the eval never ran"). Never
    // discard it and trust the markers it sits next to.
    if (parsed.failure) {
      return { probe: null, failure: `probe-invalid: ${tier} reported reached:true and a failure together — ${parsed.failure}` }
    }
    // The snippet ALWAYS returns all three markers, so an absent one means the agent did
    // not really run it. Coercing them (|| '' / Boolean(undefined)) would default two of
    // evaluateAuthMarkers' three login-wall markers to "not a wall".
    const wellFormed = typeof parsed.pathname === 'string'
      && typeof parsed.hasEmailInput === 'boolean'
      && typeof parsed.bodyText === 'string'
    if (!wellFormed) {
      return { probe: null, failure: `probe-invalid: ${tier} reported reached:true without the full marker set (pathname/hasEmailInput/bodyText)` }
    }
    return {
      probe: { pathname: parsed.pathname, hasEmailInput: parsed.hasEmailInput, bodyText: parsed.bodyText },
      failure: null,
    }
  }

  if (parsed.failure) return { probe: null, failure: `${tier}: ${parsed.failure}` }
  return { probe: null, failure: `${tier}: the probe never reached the design (reached=false, no cause given)` }
}
