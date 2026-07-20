// skills/fix-tracker/scripts/lib/dockerTagFallback.mjs
//
// Pure regex-fallback helpers for METRICS_DOCKER values too polluted to JSON.parse
// (extracted out of discovery.mjs to keep that module under the 200-line bar).

// Pure: strip ANSI escape sequences (e.g. the trailing `\x1b[0m` reset that live image
// builds append inside the METRICS_DOCKER value, before its closing `]`).
export function stripAnsi(text) {
  return text.replace(/\x1b\[[0-9;]*m/g, '')
}

// Pure: every BALANCED `{...}` span in the text, at every nesting depth.
//
// M4 (#374): this replaces a `\{[^{}]*\}` match, which by construction cannot span a
// nested object — so a web-dossier entry carrying any nested field (e.g.
// "DOCKER_BUILD_META":{...}) matched nothing and the whole fallback returned null. That
// degraded safely rather than returning a wrong tag, so it was robustness only.
//
// Every depth, not just the outermost: unbalanced brace noise in the surrounding log (a
// stray `{` that never closes) otherwise swallows the real entries into one giant span.
function balancedObjectSpans(text) {
  const spans = []
  const open = []
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '{') open.push(i)
    else if (text[i] === '}' && open.length > 0) spans.push(text.slice(open.pop(), i + 1))
  }
  return spans
}

// Pure: the TIGHTEST spans naming the repository — those that name it and do not contain
// a strictly smaller span that also names it.
//
// This is what preserves the scoping guarantee under a nesting-aware scan. A span that
// merely encloses the real entry (log noise, or the whole array under a stray brace) also
// "names" the repository, and reading a tag from it could borrow the tag of a NEIGHBOURING
// image — exactly the ARM/cgr mix-up the scoping exists to prevent. Dropping any span that
// contains a smaller naming one leaves only the real repository objects.
function tightestNamingSpans(spans, repoTest) {
  const naming = spans.filter((span) => repoTest.test(stripAnsi(span)))
  return naming.filter((span, i) => !naming.some(
    (other, j) => j !== i && other.length < span.length && span.includes(other),
  ))
}

// Pure: brace depth immediately BEFORE `index` within `text` (a naive scan — adequate
// here because `text` is already one balanced span, not the whole polluted document).
function braceDepthBefore(text, index) {
  let depth = 0
  for (let i = 0; i < index; i += 1) {
    if (text[i] === '{') depth += 1
    else if (text[i] === '}') depth -= 1
  }
  return depth
}

// Pure (N1, #374 re-review): DOCKER_BUILD_TAG value(s) that belong to `span`'s OWN top
// level (depth 1 — inside the span's own opening brace, not any nested child object it
// contains, such as a "prev" sibling that carries its own DOCKER_BUILD_TAG). This is
// what stops the fallback from borrowing a nested object's tag: a match found at a
// deeper depth is owned by that child object, not by the entry the span represents.
function ownTopLevelTagValues(span) {
  const clean = stripAnsi(span)
  const tagAt = /"DOCKER_BUILD_TAG"\s*:\s*"([^"]+)"/g
  const values = []
  for (const m of clean.matchAll(tagAt)) {
    if (braceDepthBefore(clean, m.index) === 1) values.push(m[1])
  }
  return values
}

// Pure: regex fallback for METRICS_DOCKER strings too polluted to parse as JSON even
// after stripping ANSI (e.g. extra log text around the array). Scoped to a single
// `{...}` object that itself identifies the target repository — never the first
// generic DOCKER_BUILD_TAG match in the string, which may belong to another image
// (ARM/cgr variants ship alongside the real web-dossier entry) OR to a nested object
// within the same entry (N1). The tag is read only from the matched span's own top
// level; if that is ambiguous (more than one same-level candidate) this fails safe with
// null rather than guessing, same as when no candidate is found.
export function extractTagByScopedRegex(metricsDocker, repository) {
  const escRepo = repository.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const repoTest = new RegExp(`"DOCKER_BUILD_REPOSITORY"\\s*:\\s*"${escRepo}"`)
  const spans = tightestNamingSpans(balancedObjectSpans(metricsDocker), repoTest)
  for (const raw of spans) {
    const values = ownTopLevelTagValues(raw)
    if (values.length === 1) return values[0]
    if (values.length > 1) return null
  }
  return null
}
