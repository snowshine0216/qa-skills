// Pure: web-dossier's exact @mstr/react-report-editor pin -> RRE git tag.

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

export function rrePin(packageJsonText) {
  const pkg = parseJson(packageJsonText)
  if (!pkg) return { error: 'package.json is not valid JSON' }
  const spec = pkg.dependencies?.[RRE_PACKAGE] ?? pkg.devDependencies?.[RRE_PACKAGE]
  if (!spec) return { error: `${RRE_PACKAGE} is not a dependency` }
  if (!EXACT_VERSION.test(spec)) return { error: `range "${spec}" is not an exact pin` }
  return { version: spec }
}

export const rreTag = (version) => `v${version}`
