// Shared Case scaffolding: identity, build links, console evidence, and the
// fields that stay unresolved until spec sources are read (T9). Pure.
import { createHash } from 'node:crypto'
import { API_VERSION, caseId, caseKey, derived, unresolved } from '../../../../../../lib/qa-review/index.mjs'

export const ADAPTER_ID = 'wdio-jenkins'
export const NEED_SPEC = 'need spec source (not read yet)'

const withSlash = (url) => (url.endsWith('/') ? url : `${url}/`)
const isoSeconds = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')

export const buildLinks = (build) => {
  const url = withSlash(build.url)
  return { number: build.number, url, consoleUrl: `${url}console`, consoleTextUrl: `${url}consoleText`, timestamp: isoSeconds(build.timestamp) }
}

export const consoleEvidence = (raw, build) =>
  raw.consolePath && typeof raw.consoleText === 'string'
    ? [{ kind: 'console-excerpt', path: raw.consolePath, url: build.consoleTextUrl, sha256: createHash('sha256').update(raw.consoleText).digest('hex') }]
    : []

// Fields the console cannot give: account.user, project, object, open URL,
// actions, expected, actual. `reason` overrides NEED_SPEC (job-level cases).
export const specFields = (reason = NEED_SPEC) => {
  const project = { name: unresolved(reason), guid: unresolved(reason) }
  const object = { name: unresolved(reason), guid: unresolved(reason) }
  return {
    project,
    object,
    actions: unresolved(reason),
    expected: unresolved(reason),
    actual: unresolved(reason === NEED_SPEC ? 'not extracted yet (judgment)' : reason),
    user: unresolved(reason),
  }
}

export const openUrlOf = (baseUrl, project, object) =>
  derived({ baseUrl, 'project.guid': project.guid, 'object.guid': object.guid }, (v) => `${v.baseUrl}app/${v['project.guid']}/${v['object.guid']}`)

/** Assemble a Case from identity, env fields, spec fields and console-derived parts. */
export const assembleCase = ({ raw, context, tcId, build, env, spec, title, specPath, excerpt, attempts, signature }) => {
  const key = caseKey(ADAPTER_ID, raw.job, tcId)
  return {
    apiVersion: API_VERSION,
    kind: 'Case',
    caseId: caseId(context.runId, key),
    caseKey: key,
    tcId,
    job: raw.job,
    source: raw.source,
    build,
    title,
    spec: specPath,
    account: { user: spec.user, password: env.password, ciUser: env.ciUser, webServerUser: env.webServerUser },
    baseUrl: env.baseUrl,
    project: spec.project,
    object: spec.object,
    openUrl: openUrlOf(env.baseUrl, spec.project, spec.object),
    server: { libraryVersion: env.libraryVersion, iServerVersion: env.iServerVersion },
    testRepo: { repo: env.repo, commit: env.commit },
    actions: spec.actions,
    expected: spec.expected,
    actual: spec.actual,
    excerpt,
    attempts,
    signals: [],
    signature,
    cluster: `${raw.job}#${build.number}:${signature}`,
    evidence: consoleEvidence(raw, build),
    decision: null,
    prose: null,
    hand: null,
  }
}
