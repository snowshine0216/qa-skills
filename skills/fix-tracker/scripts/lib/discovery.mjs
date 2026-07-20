// skills/fix-tracker/scripts/lib/discovery.mjs

// Pure: top-level version from a package.json string
export function parsePackageVersion(text) {
  return JSON.parse(text).version ?? null
}

// Pure: a dependency's declared version range (deps or devDeps), else null
export function parseDepVersion(text, pkgName) {
  const pkg = JSON.parse(text)
  return pkg.dependencies?.[pkgName] ?? pkg.devDependencies?.[pkgName] ?? null
}

// Pure: strip a single leading range operator, then opaque equality
function stripRange(range) {
  return range.replace(/^(\^|~|>=|<=|>|<|=)/, '')
}
export function versionMatch(depRange, publishedVersion) {
  return stripRange(depRange) === publishedVersion
}

// Pure: from a unified diff, the -/+ values that change "<pkgName>": "..."
export function parseDiffDepBump(diffText, pkgName) {
  const esc = pkgName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const line = new RegExp(`^([-+])\\s*"${esc}"\\s*:\\s*"([^"]+)"`, 'gm')
  let from = null
  let to = null
  for (const m of diffText.matchAll(line)) {
    if (m[1] === '-') from = m[2]
    else if (m[1] === '+') to = m[2]
  }
  return from !== null && to !== null ? { from, to } : null
}

// Pure: parse svc-corp-jira-reader comment lines into structured PR events
const MERGED = /Pull request merged into (\S+) by (\S+):\s*(https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+))/
const CREATED = /New pull request created by (\S+) for (\S+):\s*(https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+))/
export function parseBotComments(text) {
  const out = []
  for (const raw of text.split('\n')) {
    const mm = raw.match(MERGED)
    if (mm) {
      out.push({ action: 'merged', user: mm[2], branch: mm[1], repo: `${mm[4]}/${mm[5]}`, number: Number(mm[6]), url: mm[3] })
      continue
    }
    const cm = raw.match(CREATED)
    if (cm) {
      out.push({ action: 'created', user: cm[1], branch: cm[2], repo: `${cm[4]}/${cm[5]}`, number: Number(cm[6]), url: cm[3] })
    }
  }
  return out
}

// Pure: parse "update <module> version from X to Y"
export function parseAutoBumpCommitMessage(message, moduleName) {
  const esc = moduleName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = message.match(new RegExp(`update ${esc} version from (\\S+) to (\\S+)`))
  return m ? { from: m[1], to: m[2] } : null
}

// Pure: flatten a build's actions[] hudson.model.ParametersAction parameters into a
// { name: value } map. Real mstr_internal builds carry APPLICATION_VERSION and friends
// here (no EnvInject plugin / injectedEnvVars sub-API on these jobs — confirmed live).
function buildParameters(build) {
  const params = {}
  for (const action of build.actions ?? []) {
    if (action._class !== 'hudson.model.ParametersAction') continue
    for (const p of action.parameters ?? []) params[p.name] = p.value
  }
  return params
}

// Pure (§13, resolved against live mstr_internal; B7 — provenance): war version —
// prefer the real ParametersAction APPLICATION_VERSION, then the legacy envMap shape
// (EnvInject-style, kept as a fallback source in case a future job exposes
// injectedEnvVars), then BUILD_TAG. Returns { value, source } rather than a bare
// string: a BUILD_TAG fallback is config drift (the job is misconfigured — no real
// APPLICATION_VERSION was ever set) and must be distinguishable from a real
// APPLICATION_VERSION on the board, not silently collapsed to the same shape.
export function parseApplicationVersion(buildJson) {
  const b = JSON.parse(buildJson)
  const fromParams = buildParameters(b).APPLICATION_VERSION
  if (fromParams) return { value: fromParams, source: 'params' }
  const env = b.envMap ?? {}
  if (env.APPLICATION_VERSION) return { value: env.APPLICATION_VERSION, source: 'envMap' }
  return { value: env.BUILD_TAG ?? null, source: 'build_tag' }
}

const WEB_DOSSIER_REPOSITORY = 'web-dossier'

// Pure: strip ANSI escape sequences (e.g. the trailing `\x1b[0m` reset that live image
// builds append inside the METRICS_DOCKER value, before its closing `]`).
function stripAnsi(text) {
  return text.replace(/\x1b\[[0-9;]*m/g, '')
}

// Pure: parse METRICS_DOCKER's JSON-array-string value into candidate entries. Tries a
// clean parse first, then a parse after stripping ANSI residue (the common live-build
// pollution — a single reset code inline). Returns null, not [], when still unparseable
// (e.g. genuine Jenkins log noise around the array) or when the parse succeeds but isn't
// an array (e.g. METRICS_DOCKER is the valid JSON "{}") so the caller knows to fall back
// to the scoped regex extractor instead of silently treating "can't parse" as "no
// entries" — matching the pre-Task-6 behavior where a non-array parse evaluated to
// undefined and fell through to the description/displayName fallbacks.
function parseDockerCandidates(metricsDocker) {
  try {
    const parsed = JSON.parse(metricsDocker)
    if (Array.isArray(parsed)) return parsed
  } catch { /* fall through to ANSI-stripped attempt */ }
  try {
    const parsed = JSON.parse(stripAnsi(metricsDocker))
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

// Pure: the candidate entry whose repository matches, or null.
function selectByRepository(candidates, repository) {
  return candidates.find((c) => c?.DOCKER_BUILD_REPOSITORY === repository) ?? null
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

// Pure: regex fallback for METRICS_DOCKER strings too polluted to parse as JSON even
// after stripping ANSI (e.g. extra log text around the array). Scoped to a single
// `{...}` object that itself identifies the target repository — never the first
// generic DOCKER_BUILD_TAG match in the string, which may belong to another image
// (ARM/cgr variants ship alongside the real web-dossier entry). The scoping is
// unchanged: a span is considered only if it names the repository, and the tag is read
// from that same span, so a tag can never be borrowed from a neighbouring object.
function extractTagByScopedRegex(metricsDocker, repository) {
  const escRepo = repository.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const repoTest = new RegExp(`"DOCKER_BUILD_REPOSITORY"\\s*:\\s*"${escRepo}"`)
  const spans = tightestNamingSpans(balancedObjectSpans(metricsDocker), repoTest)
  for (const raw of spans) {
    const tagMatch = stripAnsi(raw).match(/"DOCKER_BUILD_TAG"\s*:\s*"([^"]+)"/)
    if (tagMatch) return tagMatch[1]
  }
  return null
}

// Pure: the web-dossier DOCKER_BUILD_TAG from a raw METRICS_DOCKER value, or null.
function extractWebDossierTag(metricsDocker) {
  const candidates = parseDockerCandidates(metricsDocker)
  if (candidates) return selectByRepository(candidates, WEB_DOSSIER_REPOSITORY)?.DOCKER_BUILD_TAG ?? null
  return extractTagByScopedRegex(metricsDocker, WEB_DOSSIER_REPOSITORY)
}

// Pure (§13, resolved against live mstr_internal; Task 6 — selected by repository
// identity, not array position): docker tag — prefer the real METRICS_DOCKER
// ParametersAction value's embedded DOCKER_BUILD_TAG for the web-dossier repository,
// then fall back to the placeholder displayName/description "tag:" shape.
export function parseDockerTag(dockerBuildJson) {
  const b = typeof dockerBuildJson === 'string' ? JSON.parse(dockerBuildJson) : dockerBuildJson
  const metricsDocker = buildParameters(b).METRICS_DOCKER
  if (metricsDocker) {
    const tag = extractWebDossierTag(metricsDocker)
    if (tag) return tag
  }
  const fromDesc = b.description?.match(/tag:\s*\S+:(\S+)/)
  if (fromDesc) return fromDesc[1]
  const fromName = b.displayName?.match(/web-dossier:(\S+)/)
  if (fromName) return fromName[1]
  return null
}
