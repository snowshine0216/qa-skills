// Spec-source resolution for one TC: account, project, object, open URL, actions (with the literal
// values they take from constants: F1f), expected, the Library home open path of a script that opens
// its object by name (F1h decision 3), judge refs, spec-source evidence and, for a custom app the script creates over REST
// first, the hand check's setup / cleanup steps (SPEC-hand-check F1 shape (b)). Pure over raw.specSources
// ({ commit, sha8, files: { [repoPath]: { text, file, sha256 } }, missing, error }).
import { isResolved, unresolved } from '../../../../../../../lib/qa-review/index.mjs'
import { ciPasswordFallback } from '../caseBase.mjs'
import { resolveAccount } from './account.mjs'
import { resolveActions } from './actions.mjs'
import { buildProgram, caseContext } from './context.mjs'
import { libraryHomeName, libraryHomeUrl } from './libraryHome.mjs'
import { resolveObjects } from './objects.mjs'
import { resolveOpenUrl } from './openUrl.mjs'
import { refEvidence, specRefs } from './refs.mjs'
import { resolveSetup } from './setup.mjs'
import { resolveStepValues } from './stepValues.mjs'

export const JUDGMENT_PENDING = 'not extracted yet (judgment)'

/** The parsed program of a raw's spec sources, or null when none were gathered or the commit is missing. */
export const programOf = (specSources, specRoot) => {
  if (!specSources || specSources.error) return null
  const files = Object.fromEntries(Object.entries(specSources.files).map(([path, f]) => [path, f.text]))
  return buildProgram({ files, sha8: specSources.sha8, specRoot })
}

const allUnresolved = (reason, env) => {
  const u = unresolved(reason)
  return {
    user: u, password: ciPasswordFallback(env.password), project: { name: u, guid: u }, object: { name: u, guid: u },
    openUrl: u, actions: u, expected: u, actual: unresolved(JUDGMENT_PENDING), specRefs: null, evidence: [],
  }
}

const sourceReason = (specSources, specPath) => {
  if (specSources.error) return `spec source unresolved: ${specSources.error}`
  if (!isResolved(specPath)) return `spec source unresolved: ${specPath.unresolved}`
  const missing = specSources.missing?.[specPath.value]
  return missing ? `spec source unresolved: ${missing}` : null
}

// The setup steps and the account their call passes (F1d); its password falls back to the console's
// CI password the same way the case account's does.
const setupFields = (ctx, open, env) => {
  const { setupAccount, ...steps } = resolveSetup(ctx, open, { ciUser: env.ciUser })
  if (!setupAccount) return steps
  return { ...steps, setupAccount: { user: setupAccount.user, password: setupAccount.password ?? ciPasswordFallback(env.password) } }
}

/**
 * @param {{ program, specSources, specPath: Field, tcId, frames, env: { baseUrl, ciUser, password } }} input
 * @returns {object|null} null when no spec sources were gathered (the case keeps its defaults).
 */
export const resolveSpecFields = ({ program, specSources, specPath, tcId, frames, env }) => {
  if (!specSources) return null
  const reason = sourceReason(specSources, specPath)
  if (reason) return allUnresolved(reason, env)
  const path = specPath.value
  const ctx = caseContext(program, path, tcId)
  const account = resolveAccount(ctx, { ciUser: env.ciUser })
  const { project, object, open } = resolveObjects(ctx)
  const callSource = open ? ctx.source(open.line) : null
  const homeName = open || ctx.reason ? null : libraryHomeName(ctx)
  const refs = ctx.reason ? { itBlock: null, helpers: [] } : specRefs({ program, specSources, specPath: path, ctx, frames })
  return {
    user: account.user,
    password: account.password ?? ciPasswordFallback(env.password),
    project,
    object,
    openUrl: ctx.reason ? unresolved(ctx.reason) : homeName ? libraryHomeUrl(env.baseUrl, homeName) : resolveOpenUrl({ baseUrl: env.baseUrl, project, object, shape: open?.shape ?? null, callSource }),
    ...resolveActions(ctx),
    ...resolveStepValues(ctx),
    actual: unresolved(JUDGMENT_PENDING),
    specRefs: refs,
    evidence: refEvidence(specSources, refs),
    ...(isResolved(object.guid) ? {} : setupFields(ctx, open, env)),
  }
}
