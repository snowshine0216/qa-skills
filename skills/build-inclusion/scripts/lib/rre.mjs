// Pure: exact npm pins (web-dossier -> @mstr/react-report-editor, and RRE ->
// its own packages) -> `v<version>` git tags.

export const RRE_PACKAGE_JSON = 'production/src/react/package.json'
export const RRE_REPO = 'mstr-modules/react-report-editor'
const RRE_PACKAGE = '@mstr/react-report-editor'
const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export function exactPin(packageJsonText, name) {
  const pkg = parseJson(packageJsonText)
  if (!pkg) return { error: 'package.json is not valid JSON' }
  const spec = pkg.dependencies?.[name] ?? pkg.devDependencies?.[name]
  if (!spec) return { error: `${name} is not a dependency` }
  if (!EXACT_VERSION.test(spec)) return { error: `range "${spec}" is not an exact pin` }
  return { version: spec }
}

export const rrePin = (packageJsonText) => exactPin(packageJsonText, RRE_PACKAGE)

export const rreTag = (version) => `v${version}`
