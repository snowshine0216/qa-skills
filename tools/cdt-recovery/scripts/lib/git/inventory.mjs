import { createHash } from 'node:crypto'
import { lstat, readFile, readlink } from 'node:fs/promises'
import { dirname, relative, resolve } from 'node:path'

const text = value => String(value?.stdout ?? value ?? '')
const sorted = values => [...values].sort((left, right) => left.path.localeCompare(right.path))

const gitText = async (git, root, args, options = {}) =>
  text(await git(['-C', root, ...args], options))

const parseStatus = value => {
  const entries = value.split('\0')
  const records = []
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index]
    if (!entry) continue
    const status = entry.slice(0, 2)
    const record = { path: entry.slice(3), status }
    if (/[RC]/.test(status)) {
      records.push({ ...record, originalPath: entries[index + 1] })
      index += 1
    } else records.push(record)
  }
  return records
}

const parseTree = value => value.split('\0').filter(Boolean).map(entry => {
  const [identity, path] = entry.split('\t')
  const [mode, , blob] = identity.split(' ')
  return { path, mode, blob }
})

const parseIndex = value => value.split('\0').filter(Boolean).map(entry => {
  const [identity, path] = entry.split('\t')
  const [mode, blob, stage] = identity.split(' ')
  return { path, mode, blob, stage: Number(stage) }
})

const blobDigest = (bytes, objectFormat) => createHash(objectFormat)
  .update(Buffer.from(`blob ${bytes.length}\0`))
  .update(bytes)
  .digest('hex')

const isExternal = (root, absoluteTarget) => {
  const pathFromRoot = relative(resolve(root), absoluteTarget)
  return pathFromRoot === '..' || pathFromRoot.startsWith('../')
}

const readNode = async (root, path, objectFormat) => {
  const absolute = resolve(root, path)
  const stats = await lstat(absolute)
  if (!stats.isSymbolicLink()) {
    return {
      blob: blobDigest(await readFile(absolute), objectFormat),
      mode: stats.mode & 0o111 ? '100755' : '100644',
      type: 'file', externalSymlink: false, followed: false,
    }
  }
  const target = await readlink(absolute)
  return {
    blob: blobDigest(Buffer.from(target), objectFormat),
    mode: '120000', type: 'symlink',
    externalSymlink: isExternal(root, resolve(dirname(absolute), target)),
    followed: false,
  }
}

const worktreeState = async ({ root, path, index, worktreeStatus, objectFormat }) => {
  if (worktreeStatus === 'D' || (!index && worktreeStatus === ' ')) return null
  if (worktreeStatus === ' ' && index) {
    return { ...index, type: index.mode === '120000' ? 'symlink' : 'file' }
  }
  return readNode(root, path, objectFormat)
}

const trackedRecords = async ({ root, statuses, head, index, indexStages, objectFormat }) => {
  const renameSources = new Set([...statuses.values()].map(record => record.originalPath).filter(Boolean))
  const paths = [...new Set([...head.keys(), ...index.keys(), ...indexStages.keys()])]
    .filter(path => !renameSources.has(path)).sort()
  return Promise.all(paths.map(async path => {
    const statusRecord = statuses.get(path)
    const status = statusRecord?.status ?? '  '
    const indexed = index.get(path) ?? null
    const stages = indexStages.get(path) ?? []
    return {
      path, ...(statusRecord?.originalPath ? { originalPath: statusRecord.originalPath } : {}), status,
      indexStatus: status[0], worktreeStatus: status[1],
      head: head.get(statusRecord?.originalPath ?? path) ?? null, index: indexed,
      ...(stages.some(entry => entry.stage > 0) ? { indexStages: stages } : {}),
      worktree: await worktreeState({ root, path, index: indexed, worktreeStatus: status[1], objectFormat }),
    }
  }))
}

const changeRecord = (record, from, to) => ({
  path: record.path, ...(record.originalPath ? { originalPath: record.originalPath } : {}), status: record.status,
  oldBlob: record[from]?.blob ?? null,
  newBlob: record[to]?.blob ?? null,
})

const stageIdentity = entry => ({ stage: entry.stage, mode: entry.mode, blob: entry.blob })

const indexRecord = record => record.indexStages
  ? { path: record.path, status: record.status, stages: record.indexStages.map(stageIdentity) }
  : changeRecord(record, 'head', 'index')

const branchRecords = async (git, root) => {
  const refs = await gitText(git, root, ['for-each-ref', '--format=%(refname:short)%09%(objectname)', 'refs/heads'])
  const merged = new Set((await gitText(git, root, ['branch', '--merged', 'HEAD', '--format=%(refname:short)'])).split('\n').filter(Boolean))
  return refs.split('\n').filter(Boolean).map(line => {
    const [name, tip] = line.split('\t')
    return { name, tip, mergedIntoHead: merged.has(name) }
  }).sort((left, right) => left.name.localeCompare(right.name))
}

const sha256 = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')

export const collectInventory = async ({ git, root }) => {
  const [headSha, branch, statusText, treeText, indexText, branches, objectFormat] = await Promise.all([
    gitText(git, root, ['rev-parse', 'HEAD']),
    gitText(git, root, ['branch', '--show-current']),
    gitText(git, root, ['status', '--porcelain=v1', '-z', '--untracked-files=all']),
    gitText(git, root, ['ls-tree', '-rz', 'HEAD']),
    gitText(git, root, ['ls-files', '-s', '-z']),
    branchRecords(git, root),
    gitText(git, root, ['rev-parse', '--show-object-format']),
  ])
  const statusRows = parseStatus(statusText)
  const statuses = new Map(statusRows.map(record => [record.path, record]))
  const head = new Map(parseTree(treeText).map(record => [record.path, record]))
  const parsedIndex = parseIndex(indexText)
  const index = new Map(parsedIndex.filter(record => record.stage === 0).map(record => [record.path, record]))
  const indexStages = Map.groupBy(parsedIndex, record => record.path)
  const tracked = await trackedRecords({ root, statuses, head, index, indexStages, objectFormat: objectFormat.trim() })
  const untracked = await Promise.all(statusRows.filter(record => record.status === '??').map(async record => ({
    path: record.path, status: record.status, ...await readNode(root, record.path, objectFormat.trim()),
  })))
  const inventory = {
    schema: 'cdt-git-inventory/v1', head: headSha.trim(), branch: branch.trim(), branches,
    tracked: sorted(tracked),
    index: sorted(tracked.filter(record => record.indexStatus !== ' ').map(indexRecord)),
    worktree: sorted(tracked.filter(record => record.worktreeStatus !== ' ').map(record => changeRecord(record, 'index', 'worktree'))),
    untracked: sorted(untracked),
  }
  return { ...inventory, digest: sha256(inventory) }
}

const identity = node => node ? { blob: node.blob, mode: node.mode } : null

const fileStates = inventory => new Map([
  ...inventory.tracked.map(record => [record.path, {
    index: identity(record.index), worktree: identity(record.worktree),
    ...(record.indexStages ? { indexStages: record.indexStages.map(stageIdentity) } : {}),
  }]),
  ...inventory.untracked.map(record => [record.path, {
    index: null, worktree: identity(record),
  }]),
])

const expectedIdentity = (change, edge) => {
  if (!change) return null
  const value = { blob: change[`${edge}Blob`] ?? null, mode: change[`${edge}Mode`] ?? null }
  return value.blob === null && value.mode === null ? null : value
}

const allowedStates = allowed => allowed ? {
  baseline: {
    index: expectedIdentity(allowed.index, 'old'),
    worktree: expectedIdentity(allowed.worktree, 'old'),
  },
  current: {
    index: expectedIdentity(allowed.index, 'new'),
    worktree: expectedIdentity(allowed.worktree, 'new'),
  },
} : null

const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)

const ownershipRow = (path, baseline, current, allowed) => {
  const expected = allowedStates(allowed)
  const disposition = same(baseline, current) ? 'unchanged'
    : !allowed ? 'foreign'
      : same(expected, { baseline, current }) ? 'owned' : 'conflict'
  return { path, disposition, baseline, current, allowed: expected }
}

export const classifyOwnership = ({ baseline, current, allowedChanges }) => {
  const before = fileStates(baseline)
  const after = fileStates(current)
  const allowed = new Map(allowedChanges.map(change => [change.path, { ...change }]))
  const paths = [...new Set([...before.keys(), ...after.keys()])].sort()
  const absent = { index: null, worktree: null }
  const files = paths.map(path => ownershipRow(path, before.get(path) ?? absent, after.get(path) ?? absent, allowed.get(path)))
  const result = { schema: 'cdt-git-ownership/v1', baselineDigest: baseline.digest, currentDigest: current.digest, files }
  return { ...result, digest: sha256(result) }
}
