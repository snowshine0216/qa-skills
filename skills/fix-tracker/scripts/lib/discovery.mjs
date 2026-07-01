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

// Pure (§13, resolved against live mstr_internal): docker tag — prefer the real
// METRICS_DOCKER ParametersAction value's embedded DOCKER_BUILD_TAG, then fall back to
// the placeholder displayName/description "tag:" shape.
export function parseDockerTag(dockerBuildJson) {
  const b = typeof dockerBuildJson === 'string' ? JSON.parse(dockerBuildJson) : dockerBuildJson
  const metricsDocker = buildParameters(b).METRICS_DOCKER
  if (metricsDocker) {
    // METRICS_DOCKER is a JSON array string, but live image builds ship it with ANSI
    // escape residue (a trailing `\x1b[0m` before the closing `]`) that makes JSON.parse
    // throw. Prefer a clean parse (exact entries[0]); on failure, extract the first
    // DOCKER_BUILD_TAG directly with a regex, which is tolerant of that pollution.
    try {
      const tag = JSON.parse(metricsDocker)[0]?.DOCKER_BUILD_TAG
      if (tag) return tag
    } catch { /* polluted JSON — fall through to regex extraction */ }
    const m = metricsDocker.match(/"DOCKER_BUILD_TAG"\s*:\s*"([^"]+)"/)
    if (m) return m[1]
  }
  const fromDesc = b.description?.match(/tag:\s*\S+:(\S+)/)
  if (fromDesc) return fromDesc[1]
  const fromName = b.displayName?.match(/web-dossier:(\S+)/)
  if (fromName) return fromName[1]
  return null
}
