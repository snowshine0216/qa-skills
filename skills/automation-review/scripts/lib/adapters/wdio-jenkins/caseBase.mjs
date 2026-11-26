// Shared Case scaffolding: identity, build links, console evidence, and the
// spec-source fields (resolved by resolve/*, or unresolved with the reason). Pure.
// The console-excerpt evidence entry is added by consoleRedaction.mjs (the redacted copy).
import { API_VERSION, caseId, caseKey, derived, isResolved, resolved, unresolved } from '../../../../../../lib/qa-review/index.mjs'
import { messageOf } from './excerpt.mjs'
import { consoleSource } from './parse/lines.mjs'

export const ADAPTER_ID = 'wdio-jenkins'
export const NEED_SPEC = 'need spec source (not read yet)'

const withSlash = (url) => (url.endsWith('/') ? url : `${url}/`)
const isoSeconds = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')

export const buildLinks = (build) => {
  const url = withSlash(build.url)
  return { number: build.number, url, consoleUrl: `${url}console`, consoleTextUrl: `${url}consoleText`, timestamp: isoSeconds(build.timestamp) }
}

// Fields the spec sources give: account.user, project, object, open URL, actions,
// expected; actual until the console's failure message replaces it (actualOf).
// `reason` overrides NEED_SPEC (job-level cases).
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

// `actual` quotes the console (source `console:L<n>`), so the contract exempts it from the placeholder
// rule and the text stays exactly as printed, `UserContext.<anonymous>` included (rendered escaped).

/**
 * The observed Actual: the last attempt's first failure message (trimmed, redacted,
 * at most 500 chars) with its console line; null when that attempt has no message.
 * A judge-written Actual (prose) replaces it later.
 */
export const actualOf = (attempts) => {
  const message = attempts?.at(-1)?.messages?.[0]
  const text = messageOf(String(message?.text ?? '').trim()).trim()
  return text ? resolved(text, consoleSource(message.line)) : null
}

/** The console's CI password standing in for the spec account's password: its source says so. */
export const ciPasswordFallback = (f) => (isResolved(f) ? resolved(f.value, 'derived:account.ciPassword', { secret: true }) : f)

// Optional spec-source parts: password (from the spec's login), open URL, evidence, judge refs, and
// the hand check's setup / cleanup steps (SPEC-hand-check F1 shape (b)) with the account the setup
// call passes (F1d: { user, password }, the password a secret field; packets never copy it), and the
// literal values the actions take from constants (F1f: [{ expr, value: Field }]).
const specExtras = (spec) => ({
  ...(spec.specRefs ? { specRefs: spec.specRefs } : {}),
  ...(spec.setup ? { setup: spec.setup } : {}),
  ...(spec.cleanup ? { cleanup: spec.cleanup } : {}),
  ...(spec.setupAccount ? { setupAccount: spec.setupAccount } : {}),
  ...(spec.stepValues ? { stepValues: spec.stepValues } : {}),
})

// The console's CI and web-server passwords stay on the case as secret fields even when the spec
// has its own login password, so every secret value of the job is known (scrubbed from text).
const consoleSecrets = (env) => ({
  ...(isResolved(env.password) ? { ciPassword: env.password } : {}),
  ...(isResolved(env.webServerPassword) ? { webServerPassword: env.webServerPassword } : {}),
})

const accountOf = (spec, env) => ({
  user: spec.user, password: spec.password ?? ciPasswordFallback(env.password), ciUser: env.ciUser, webServerUser: env.webServerUser, ...consoleSecrets(env),
})

// The pipeline (profile.pipeline, else the profile id) and its view on every case (SPEC D1); absent only without a profile.
const pipelineOf = (context) => {
  const pipeline = context.profile?.pipeline ?? context.profile?.id
  return pipeline ? { pipeline } : {}
}

/** Assemble a Case from identity, env fields, spec fields and console-derived parts. */
export const assembleCase = ({ raw, context, tcId, build, env, spec, title, specPath, excerpt, attempts, actual, signature }) => {
  const key = caseKey(ADAPTER_ID, raw.job, tcId)
  return {
    apiVersion: API_VERSION,
    kind: 'Case',
    caseId: caseId(context.runId, key),
    caseKey: key,
    tcId,
    job: raw.job,
    source: raw.source,
    view: raw.source,
    ...pipelineOf(context),
    build,
    title,
    spec: specPath,
    account: accountOf(spec, env),
    baseUrl: env.baseUrl,
    project: spec.project,
    object: spec.object,
    openUrl: spec.openUrl ?? openUrlOf(env.baseUrl, spec.project, spec.object),
    server: { libraryVersion: env.libraryVersion, iServerVersion: env.iServerVersion },
    testRepo: { repo: env.repo, commit: env.commit },
    actions: spec.actions,
    expected: spec.expected,
    actual: actual ?? spec.actual,
    excerpt,
    attempts,
    signals: [],
    signature,
    cluster: `${raw.job}#${build.number}:${signature}`,
    evidence: [...(spec.evidence ?? [])],
    decision: null,
    prose: null,
    hand: null,
    ...specExtras(spec),
  }
}
