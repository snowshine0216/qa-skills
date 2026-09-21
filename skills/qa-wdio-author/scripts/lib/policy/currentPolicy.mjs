import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { checkRepositoryHook } from '../../../../../lib/wdio/repositoryHook.mjs'
import { checkRepositorySpecs } from '../../../../../lib/wdio/repositoryCheck.mjs'
import { verifyApprovedReuse } from '../../../../../lib/wdio/reuse/reuseAuthorization.mjs'
import { operationAuthorizationErrors, readChangedOperations } from '../../../../../lib/wdio/changedOperations.mjs'
import { contractDigest } from '../contract/paths.mjs'

const listed = (value) => (Array.isArray(value) ? value : [])
const defaulted = (value, fallback) => (value === undefined ? fallback : value)
const REPAIRABLE_ARCHITECTURE_RULES = new Set([
  'raw-selector',
  'dom-execution',
  'dom-query',
  'low-level-wait',
  'direct-element-action',
])

const issueError = (issue) =>
  `${issue.path}:${issue.line}:${issue.column} ${issue.ruleId} ${issue.message}`

function architectureErrors(result) {
  const adapter = listed(result?.errors)
  if (adapter.length > 0) return adapter
  const issues = listed(result?.issues).map(issueError)
  if (issues.length > 0 || result?.ok === true) return issues
  return ['repository architecture check failed']
}

function preEditArchitectureErrors(result) {
  const adapter = listed(result?.errors)
  if (adapter.length > 0) return adapter
  if (result?.ok === true) return []
  const issues = listed(result?.issues)
  if (issues.length === 0) return ['repository architecture check failed']
  return issues.filter((issue) => !REPAIRABLE_ARCHITECTURE_RULES.has(issue?.ruleId)).map(issueError)
}

function gateErrors(result, fallback) {
  const errors = listed(result?.errors)
  if (errors.length > 0 || result?.ok === true) return errors
  return [fallback]
}

function existingSpecs(worktreePath, contract, fileExistsFn) {
  return listed(contract?.spec_paths).filter((path) => fileExistsFn(join(worktreePath, path)))
}

function architectureSources(worktreePath, contract, changedPaths, fileExistsFn) {
  const changed = listed(changedPaths).filter(
    (path) =>
      /^tests\/wdio\/specs\/.*\.[cm]?[jt]sx?$/.test(path) && fileExistsFn(join(worktreePath, path)),
  )
  return [...new Set([...existingSpecs(worktreePath, contract, fileExistsFn), ...changed])].sort()
}

function revisionSources(contract, operations) {
  const changed = listed(operations?.changes)
    .filter(
      ({ path, action }) =>
        action !== 'delete' && /^tests\/wdio\/specs\/.*\.(?:js|ts)$/.test(path),
    )
    .map(({ path }) => path)
  return [...new Set([...listed(contract?.spec_paths), ...changed])].sort()
}

function skippedArchitecture(sourceMode) {
  return {
    schemaVersion: 'wdio-spec-architecture/v1',
    ok: true,
    issues: [],
    files: [],
    sourceMode,
    skipped: true,
  }
}

function inspectOperations(context) {
  const operations = context.changedOperationsFn({
    worktreePath: context.worktreePath,
    baseRef: context.resolvedBase,
    ...(context.sourceMode === 'revision' ? { headRef: context.headRef } : {}),
  })
  const operationErrors = operations.ok
    ? operationAuthorizationErrors(operations.changes, context.contract)
    : listed(operations.errors)
  const operationPaths = operations.ok ? operations.changes.map(({ path }) => path) : []
  const currentPaths = [...new Set([...listed(context.changedPaths), ...operationPaths])].sort()
  return { operations, operationErrors, currentPaths }
}

function inspectRepository(context, operationState) {
  const { operations, currentPaths } = operationState
  const hook = context.checkHookFn({ worktreePath: context.worktreePath })
  const specs =
    context.sourceMode === 'revision'
      ? revisionSources(context.contract, operations)
      : architectureSources(
          context.worktreePath,
          context.contract,
          currentPaths,
          context.fileExistsFn,
        )
  const missing = listed(context.contract.spec_paths).filter((path) => !specs.includes(path))
  const architecture =
    specs.length > 0
      ? context.checkSpecsFn({
          worktreePath: context.worktreePath,
          specPaths: specs,
          sourceMode: context.sourceMode,
          ...(context.sourceMode === 'revision'
            ? { base: context.resolvedBase, head: context.headRef }
            : {}),
        })
      : skippedArchitecture(context.sourceMode)
  const missingErrors =
    context.allowMissingSpecs || context.sourceMode === 'revision'
      ? []
      : missing.map((path) => `repository architecture source is missing: ${path}`)
  const hookErrors = gateErrors(hook, `repository hook status ${hook?.status || 'failed'}`)
  return { hook, hookErrors, architecture, missingErrors }
}

async function inspectReuse(context, currentPaths) {
  return context.verifyReuseFn({
    runDir: context.runDir,
    contract: context.contract,
    contractDigest: contractDigest(context.contract),
    task: context.task,
    worktreePath: context.worktreePath,
    changedPaths: currentPaths,
  })
}

function policyResult({ operationState, repositoryState, reuse }) {
  const { operations, operationErrors } = operationState
  const { hook, hookErrors, architecture, missingErrors } = repositoryState
  const reuseErrors = gateErrors(reuse, 'approved reuse validation failed')
  const preEditErrors = [
    ...hookErrors,
    ...operationErrors,
    ...missingErrors,
    ...preEditArchitectureErrors(architecture),
    ...reuseErrors,
  ]
  const errors = [
    ...hookErrors,
    ...operationErrors,
    ...missingErrors,
    ...architectureErrors(architecture),
    ...reuseErrors,
  ]
  return {
    ok:
      errors.length === 0 &&
      operations.ok === true &&
      hook?.ok === true &&
      architecture.ok === true &&
      reuse?.ok === true,
    errors,
    preEditOk:
      preEditErrors.length === 0 &&
      operations.ok === true &&
      hook?.ok === true &&
      reuse?.ok === true,
    preEditErrors,
    hook,
    architecture,
    reuse,
    operations,
  }
}

function policyContext(options) {
  const contract = defaulted(options.contract, {})
  const sourceMode = defaulted(options.sourceMode, 'worktree')
  return {
    ...options,
    contract,
    changedPaths: defaulted(options.changedPaths, []),
    changedOperationsFn: defaulted(options.changedOperationsFn, readChangedOperations),
    sourceMode,
    resolvedBase: options.baseRef || `origin/${contract.base}`,
    headRef: defaulted(options.headRef, 'HEAD'),
    allowMissingSpecs: defaulted(options.allowMissingSpecs, false),
    fileExistsFn: defaulted(options.fileExistsFn, existsSync),
    checkHookFn: defaulted(options.checkHookFn, checkRepositoryHook),
    checkSpecsFn: defaulted(options.checkSpecsFn, checkRepositorySpecs),
    verifyReuseFn: defaulted(options.verifyReuseFn, verifyApprovedReuse),
  }
}

export async function verifyCurrentPolicy(options = {}) {
  const context = policyContext(options)
  const operationState = inspectOperations(context)
  const repositoryState = inspectRepository(context, operationState)
  const reuse = await inspectReuse(context, operationState.currentPaths)
  return policyResult({ operationState, repositoryState, reuse })
}
