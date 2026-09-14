import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstat, readFile, readlink } from 'node:fs/promises'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { collectInventory } from '../git/inventory.mjs'
import { readState } from '../git/readState.mjs'
import { canonicalValueDigest } from '../contract/dispatch.mjs'
import { resolveEvidenceInputs } from './inputManifest.mjs'
import { isValidInventory } from './receipts.mjs'

const exec = promisify(execFile)
export const GIT_INVENTORY_MAX_BUFFER_BYTES = 64 * 1024 * 1024
export const createGitRunner = ({ execute = exec } = {}) => (args, options = {}) =>
  execute('git', [...args], { ...options, maxBuffer: GIT_INVENTORY_MAX_BUFFER_BYTES })

const git = createGitRunner()
const ENV_GROUPS = ['config', 'runtime', 'toolchain', 'fixtures', 'schema', 'claim']
const sha256 = value => createHash('sha256').update(value).digest('hex')
const issue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'evidence-lineage', expected, actual })
const readEntry = async (root, declaration) => {
  const path = resolve(root, declaration.path); const stats = await lstat(path)
  const symlink = stats.isSymbolicLink(); const value = symlink ? Buffer.from(await readlink(path)) : await readFile(path)
  return { path: declaration.path, sha256: sha256(value), mode: symlink ? '120000' : stats.mode & 0o111 ? '100755' : '100644',
    kind: symlink ? 'symlink' : declaration.kind ?? 'file' }
}

export const deriveCurrentManifests = async ({ repositoryRoot, declarations, stage, virtualInputs = {},
  readEvidenceArtifact, readInput = readEntry }) => {
  const outcomes = await Promise.all((declarations ?? []).map(async declaration => {
    try {
      const inputs = await Promise.all((declaration.inputs ?? []).map(async row => {
        if (row.source === 'personal-installation') {
          return { path: row.path, sha256: virtualInputs[row.path], mode: 'virtual', kind: row.kind }
        }
        if (row.source === 'node-runtime') {
          const facts = { version: process.version, execPath: process.execPath, platform: process.platform, arch: process.arch }
          return { path: row.path, sha256: canonicalValueDigest(facts), mode: 'virtual', kind: row.kind }
        }
        if (row.source === 'stage-requirement') {
          const requirement = [...(stage?.automated ?? []), ...(stage?.visual ?? [])]
            .find(item => item.id === declaration.evidenceId)
          return { path: row.path, sha256: canonicalValueDigest(requirement), mode: 'virtual', kind: row.kind }
        }
        if (row.source === 'evidence-artifact') {
          const bytes = await readEvidenceArtifact(row.path)
          return { path: row.path, sha256: sha256(bytes), mode: 'artifact', kind: row.kind }
        }
        return readInput(repositoryRoot, row)
      }))
      const byPath = new Map(inputs.map(row => [row.path, row]))
      const environment = { commandDigest: canonicalValueDigest(declaration.command),
        ...Object.fromEntries(ENV_GROUPS.map(group => [`${group}Digest`, canonicalValueDigest(
          (declaration.environmentInputs?.[group] ?? []).map(path => byPath.get(path)).filter(Boolean))])) }
      const missing = ENV_GROUPS.flatMap(group => (declaration.environmentInputs?.[group] ?? [])
        .filter(path => !byPath.has(path)))
      const empty = ENV_GROUPS.filter(group => (declaration.environmentInputs?.[group] ?? []).length === 0
        && declaration.noDependencyAttestations?.[group]?.independent !== true)
      const declarationIssues = [
        ...(!Array.isArray(declaration.command?.argv) || declaration.command.argv.length === 0 || typeof declaration.command.cwd !== 'string'
          ? [issue('INVALID_RUNTIME_COMMAND', 'nonempty argv and exact cwd', declaration.command)] : []),
        ...(empty.length > 0 ? [issue('EMPTY_RUNTIME_DEPENDENCY_SET', 'dependencies or independent no-dependency attestation', empty)] : []),
      ]
      const resolved = missing.length === 0 && declarationIssues.length === 0 ? resolveEvidenceInputs({ evidenceId: declaration.evidenceId,
        declaredInputs: inputs, authoritativeSnapshot: { inputs }, environment })
        : { manifest: null, issues: [...declarationIssues,
          ...(missing.length > 0 ? [issue('INCOMPLETE_RUNTIME_INPUTS', 'environment paths included in inputs', missing)] : [])] }
      return resolved
    } catch (error) {
      return { manifest: null, issues: [issue('CURRENT_MANIFEST_READ_FAILED', declaration?.evidenceId, error?.message ?? String(error))] }
    }
  }))
  const issues = outcomes.flatMap(row => row.issues)
  return { currentManifests: outcomes.flatMap(row => row.manifest ? [row.manifest] : []), issues }
}

const effectiveFiles = inventory => new Map([...(inventory?.tracked ?? []).map(row => [row.path,
  { node: row.worktree, oldPath: row.originalPath ?? null }]), ...(inventory?.untracked ?? []).map(row => [row.path, { node: row, oldPath: null }])])
const blobSha = async (runner, root, node) => {
  if (!node) return null
  const result = await runner(['-C', root, 'cat-file', 'blob', node.blob], { encoding: 'buffer' })
  return sha256(result.stdout ?? result)
}
const currentSha = async (root, path, node) => node ? (await readEntry(root, { path })).sha256 : null
const nodeIdentity = node => node ? { blob: node.blob, mode: node.mode } : null
const inventoryChanges = async ({ runner, root, baseline, current, currentLive }) => {
  const before = effectiveFiles(baseline); const after = effectiveFiles(current)
  const renameSources = new Set([...after.values()].map(row => row.oldPath).filter(Boolean))
  const paths = [...new Set([...before.keys(), ...after.keys()])].sort()
  const rows = await Promise.all(paths.map(async path => {
    const newer = after.get(path)
    if (!newer && renameSources.has(path)) return null
    const oldPath = newer?.oldPath ?? null; const older = before.get(oldPath ?? path)
    if (JSON.stringify(nodeIdentity(older?.node)) === JSON.stringify(nodeIdentity(newer?.node)) && !oldPath) return null
    const newSha256 = currentLive ? await currentSha(root, path, newer?.node) : await blobSha(runner, root, newer?.node)
    return { path, oldPath, oldSha256: await blobSha(runner, root, older?.node), newSha256,
      oldMode: older?.node?.mode ?? null, newMode: newer?.node?.mode ?? null }
  }))
  return rows.filter(Boolean)
}

export const readEvidenceLineageState = async ({ repositoryRoot, evidenceLineage, baselineInventory,
  currentInventory, inventoriesByDigest = new Map(), stage, virtualInputs, readEvidenceArtifact, runner = git, readInput }) => {
  const deltas = evidenceLineage?.deltas ?? []
  const inventories = new Map(inventoriesByDigest); inventories.set(baselineInventory?.digest, baselineInventory)
  inventories.set(currentInventory?.digest, currentInventory)
  const required = new Set(deltas.flatMap(delta => [delta?.from?.inventoryDigest, delta?.to?.inventoryDigest]))
  const invalid = [...required].filter(digest => !isValidInventory(inventories.get(digest)))
  const headMismatches = deltas.flatMap(delta => [delta?.from, delta?.to]).filter(endpoint => {
    const inventory = inventories.get(endpoint?.inventoryDigest)
    return isValidInventory(inventory) && inventory.head !== endpoint?.commit
  })
  const final = deltas.at(-1)?.to ?? { commit: baselineInventory?.head, inventoryDigest: baselineInventory?.digest }
  const shapeIssues = [
    ...(invalid.length === 0 ? []
      : [issue('INVALID_LINEAGE_INVENTORY_CHAIN', 'hash-verified inventory for every transition endpoint', invalid)]),
    ...(headMismatches.length === 0 ? []
      : [issue('LINEAGE_INVENTORY_HEAD_MISMATCH', 'inventory.head equals endpoint.commit', headMismatches)]),
    ...(final.commit === currentInventory?.head && final.inventoryDigest === currentInventory?.digest ? []
      : [issue('LINEAGE_CURRENT_ENDPOINT_MISMATCH', { commit: currentInventory?.head,
        inventoryDigest: currentInventory?.digest }, final)]),
  ]
  const manifests = await deriveCurrentManifests({ repositoryRoot, declarations: evidenceLineage?.manifestDeclarations, stage,
    virtualInputs, readEvidenceArtifact, readInput })
  if (shapeIssues.length > 0) return { authoritativeTransitions: [], ...manifests, issues: [...shapeIssues, ...manifests.issues] }
  const authoritativeTransitions = await Promise.all(deltas.map(async delta => {
    const fromInventory = inventories.get(delta.from.inventoryDigest); const toInventory = inventories.get(delta.to.inventoryDigest)
    const [fromCommit, fromTree, toCommit, toTree, changes] = await Promise.all([
      runner(['-C', repositoryRoot, 'rev-parse', `${delta.from.commit}^{commit}`]).then(value => String(value.stdout ?? value).trim()),
      runner(['-C', repositoryRoot, 'rev-parse', `${delta.from.commit}^{tree}`]).then(value => String(value.stdout ?? value).trim()),
      runner(['-C', repositoryRoot, 'rev-parse', `${delta.to.commit}^{commit}`]).then(value => String(value.stdout ?? value).trim()),
      runner(['-C', repositoryRoot, 'rev-parse', `${delta.to.commit}^{tree}`]).then(value => String(value.stdout ?? value).trim()),
      inventoryChanges({ runner, root: repositoryRoot, baseline: fromInventory, current: toInventory,
        currentLive: toInventory.digest === currentInventory.digest }),
    ])
    return { from: { commit: fromCommit, tree: fromTree, inventoryDigest: fromInventory.digest },
      to: { commit: toCommit, tree: toTree, inventoryDigest: toInventory.digest }, changes }
  }))
  return { authoritativeTransitions, currentManifests: manifests.currentManifests, issues: manifests.issues }
}
const parseIdentity = text => ({
  role: /name\s*=\s*"([^"]+)"/.exec(text)?.[1],
  model: /model\s*=\s*"([^"]+)"/.exec(text)?.[1],
  reasoningEffort: /model_reasoning_effort\s*=\s*"([^"]+)"/.exec(text)?.[1],
})
const readPr = async number => {
  const { stdout } = await exec('gh', ['pr', 'view', String(number), '--json', 'number,headRefName,baseRefName,state,headRefOid'])
  const row = JSON.parse(stdout)
  return { number: row.number, head: row.headRefName, base: row.baseRefName, state: row.state, headSha: row.headRefOid }
}

export const collectCurrentInventory = ({ repositoryRoot }) => collectInventory({ git, root: repositoryRoot })

export const readRepositoryState = async ({ repositoryRoot, receipt, contract }) => ({
  actual: await readState({ git, readPr, root: repositoryRoot, prNumber: receipt?.topology?.expectedPrNumber }),
  defaultBranch: contract?.repo?.finalBase,
  protectedBranches: [contract?.repo?.finalBase].filter(Boolean),
})

export const readModelState = async ({ readText, repositoryRoot, receipt }) => {
  const configured = parseIdentity(await readText(`${repositoryRoot}/.codex/agents/implementer.toml`))
  return { configured, loaded: receipt?.modelState?.loaded, resolved: receipt?.modelState?.resolved, retry: receipt?.modelState?.retry ?? null }
}
