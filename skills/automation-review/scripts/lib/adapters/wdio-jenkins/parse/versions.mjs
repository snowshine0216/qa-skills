// Library / iServer versions with their console source line. Pure.
// Order: LIBRARY_VERSION= / ISERVER_VERSION=, then "... version is: x.y" lines; the product build
// (--save2DB.buildNumber) is the iServer fallback only. Absent → null. A bare `0` is not a version.
import { toLines, stripWorker, consoleSource } from './lines.mjs'
import { parseEnvLine } from './envLine.mjs'

const DOTTED = String.raw`(\d+(?:\.\d+)+)`
const ENV_VAR = {
  library: new RegExp(String.raw`\bLIBRARY_VERSION=["']?${DOTTED}`),
  iserver: new RegExp(String.raw`\bI_?SERVER_VERSION=["']?${DOTTED}`),
}
const VERSION_LINE = {
  library: new RegExp(String.raw`^Library version(?: is)?:?\s*${DOTTED}\b`, 'i'),
  iserver: new RegExp(String.raw`^(?:iServer|I-Server|Intelligence Server) version(?: is)?:?\s*${DOTTED}\b`, 'i'),
}

const version = (value, line, kind) => ({ value, source: consoleSource(line), kind })

const firstMatch = (lines, re, kind) => {
  const index = lines.findIndex((text) => re.test(text))
  return index < 0 ? null : version(re.exec(lines[index])[1], index + 1, kind)
}

const fromProductBuild = (env) =>
  env?.productBuild && new RegExp(`^${DOTTED}$`).test(env.productBuild)
    ? version(env.productBuild, env.line, 'product-build')
    : null

const explicit = (lines, which) =>
  firstMatch(lines, ENV_VAR[which], 'env-var') ?? firstMatch(lines, VERSION_LINE[which], 'version-line')

// The Library web build and the product (iServer) build are different numbers: the product build
// is only ever an iServer fallback, never a Library value.
const pick = (lines, env, which) =>
  which === 'library' ? explicit(lines, which) : explicit(lines, which) ?? fromProductBuild(env)

/** @returns {{ library: Version|null, iserver: Version|null }} */
export const parseVersions = (raw) => {
  const lines = toLines(raw).map(stripWorker)
  const env = parseEnvLine(lines)
  return { library: pick(lines, env, 'library'), iserver: pick(lines, env, 'iserver') }
}
