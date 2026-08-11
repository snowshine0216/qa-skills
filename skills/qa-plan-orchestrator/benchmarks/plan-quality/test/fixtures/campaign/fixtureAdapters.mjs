import { constants } from 'node:fs'
import { createHash } from 'node:crypto'
import { access, appendFile, copyFile, cp, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { createPrepareFlow, PREPARATION_STEPS } from '../../../lib/campaign/prepareFlow.mjs'
import { createInputLock } from '../../../lib/campaign/inputLock.mjs'
import { createGeneratorWorkspace, createNoFollowWalker } from '../../../lib/campaign/workspace.mjs'
import { createAnswerKeyFirewall } from '../../../lib/campaign/answerKeyFirewall.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const exists = path => access(path).then(() => true, () => false)
const ensureParent = path => mkdir(dirname(path), { recursive: true })
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const safeRelative = path => typeof path === 'string' && path && !path.startsWith('/') && !relative('.', path).startsWith('..')

const filesBelow = async root => {
  const walk = async path => (await readdir(path, { withFileTypes: true })).flatMap(entry => {
    const child = join(path, entry.name)
    if (entry.isSymbolicLink()) throw new Error(`FIXTURE_SOURCE: symlink forbidden: ${child}`)
    return entry.isDirectory() ? [walk(child)] : [child]
  })
  const flatten = async values => (await Promise.all(values)).flat(Infinity)
  return flatten(await walk(root))
}

export const hashDirectory = async root => {
  const hash = createHash('sha256')
  for (const path of (await filesBelow(root)).toSorted()) {
    hash.update(relative(root, path)); hash.update('\0'); hash.update(await readFile(path)); hash.update('\0')
  }
  return hash.digest('hex')
}

const directoryRows = async root => Object.fromEntries(await Promise.all((await filesBelow(root)).map(async path => [relative(root, path), await readFile(path)])))
const knowledgeDiffBytes = async ({ beforeRoot, afterRoot }) => {
  const [before, after] = await Promise.all([directoryRows(beforeRoot), directoryRows(afterRoot)])
  const rows = [...new Set([...Object.keys(before), ...Object.keys(after)])].toSorted().filter(path => !before[path]?.equals(after[path] ?? Buffer.alloc(0)))
    .map(path => `diff --knowledge ${path}\n--- ${before[path] ? sha(before[path]) : 'absent'}\n+++ ${after[path] ? sha(after[path]) : 'absent'}\n${after[path]?.toString('base64') ?? ''}\n`)
  return Buffer.from(rows.join(''))
}

export const createFixtureIo = ({ fixtureRoot, outputRoot }) => {
  const manifest = readFile(join(fixtureRoot, 'durable.json'), 'utf8').then(JSON.parse)
  const owned = async relativePath => {
    if (!safeRelative(relativePath)) throw new Error(`FIXTURE_SOURCE: invalid fixture path ${relativePath}`)
    const expected = (await manifest).files?.[relativePath]
    if (!expected) throw new Error(`FIXTURE_SOURCE: missing fixture digest for ${relativePath}`)
    const path = resolve(fixtureRoot, relativePath)
    let bytes
    try { bytes = await readFile(path) } catch { throw new Error(`FIXTURE_SOURCE: missing fixture file ${relativePath}`) }
    const digest = sha(bytes)
    if (digest !== expected) throw new Error(`FIXTURE_SOURCE: fixture digest mismatch for ${relativePath}`)
    return Object.freeze({ path, bytes, digest })
  }
  const copyOwned = async (relativePath, destination) => {
    const source = await owned(relativePath); await ensureParent(destination); await writeFile(destination, source.bytes, { flag: 'wx' })
    return Object.freeze({ path: destination, sha256: source.digest })
  }
  const fileReceipt = async (source, destination) => {
    if (sha(await readFile(source.path)) !== source.digest) throw new Error('FIXTURE_ARCHIVE: source digest changed')
    await ensureParent(destination); await copyFile(source.path, destination, constants.COPYFILE_EXCL)
    const destinationDigest = sha(await readFile(destination))
    return Object.freeze({ source: source.path, destination, source_digest: source.digest, destination_digest: destinationDigest, created: true, no_replace: true })
  }
  const directoryReceipt = async ({ source, destination }) => {
    const sourceDigest = await hashDirectory(source); await ensureParent(destination); await cp(source, destination, { recursive: true, errorOnExist: true, force: false })
    const destinationDigest = await hashDirectory(destination)
    return Object.freeze({ source, destination, source_digest: sourceDigest, destination_digest: destinationDigest, created: true, no_replace: true })
  }
  const hydrate = async value => {
    if (Array.isArray(value)) return Promise.all(value.map(hydrate))
    if (!value || typeof value !== 'object') return value
    if (value.fixture_path) { const source = await owned(value.fixture_path); return { path: source.path, digest: source.digest } }
    return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([key, item]) => [key, await hydrate(item)])))
  }
  return Object.freeze({ root: fixtureRoot, outputRoot, manifest, owned, copyOwned, fileReceipt, directoryReceipt, hydrate,
    json: async path => JSON.parse((await owned(path)).bytes.toString()),
    hashFile: async path => sha(await readFile(path)),
    path: path => resolve(fixtureRoot, path),
    list: async prefix => Object.keys((await manifest).files).filter(path => path.startsWith(prefix)),
  })
}

export const LIVE_BOUNDARIES = Object.freeze(['jira', 'github', 'confluence', 'figma', 'research', 'qpo', 'semantic'])

export const createLiveTripwires = log => Object.freeze(Object.fromEntries(
  LIVE_BOUNDARIES.map(name => [name, async () => {
    if (log) { await ensureParent(log); await appendFile(log, `${name}\n`) }
    throw new Error(`LIVE_BOUNDARY_CALLED:${name}`)
  }]),
))

export const createFixtureBoundaryGuard = ({ live, probe, recordSelection }) => {
  if (probe && !LIVE_BOUNDARIES.includes(probe)) throw new Error(`unknown live boundary ${probe}`)
  if (typeof recordSelection !== 'function') throw new Error('FIXTURE_SOURCE: boundary selection recorder is required')
  const fixture = async (boundary, action) => {
    if (boundary !== 'exact' && typeof live?.[boundary] !== 'function') throw new Error(`FIXTURE_SOURCE: live ${boundary} tripwire is required`)
    await recordSelection({ boundary, provider: 'fixture', ...(boundary === probe ? { probe } : {}) })
    return action()
  }
  const invokeLive = boundary => {
    if (!LIVE_BOUNDARIES.includes(boundary) || typeof live?.[boundary] !== 'function') throw new Error(`FIXTURE_SOURCE: live ${boundary} boundary is unavailable`)
    return live[boundary]()
  }
  return Object.freeze({ fixture, invokeLive })
}

export const writeFixtureQpoProvenance = async ({ qpoRunDir, identity, receipt, materialization }) => {
  const frozen_evidence = { manifest_path: materialization.manifestPath, manifest_digest: materialization.manifestDigest, approved_manifest_path: materialization.approvedManifestPath, approved_manifest_digest: materialization.approved_manifest_digest, derived_manifest_path: materialization.manifestPath, derived_manifest_digest: materialization.manifestDigest, materialization_receipt_path: materialization.receiptPath, materialization_receipt_digest: materialization.receiptDigest, lane: identity.lane, trial: identity.trial }
  return Promise.all([
  writeFile(join(qpoRunDir, 'parent-receipt.json'), JSON.stringify(receipt), { flag: 'wx' }),
  writeFile(join(qpoRunDir, 'task.json'), JSON.stringify({ identity, feature_id: identity.case_id, overall_status: 'completed', current_phase: 'phase_7_finalization', terminal: true, frozen_evidence }), { flag: 'wx' }),
  writeFile(join(qpoRunDir, 'run.json'), JSON.stringify({ identity, feature_id: identity.case_id, finalized_at: '2026-08-09T00:00:00.000Z', frozen_evidence }), { flag: 'wx' }),
  writeFile(join(qpoRunDir, 'trace.jsonl'), `${JSON.stringify({ identity, terminal: true })}\n`, { flag: 'wx' }),
  ])
}

export const fixtureBindingSources = async ({ io, qpoRunDir, outputRoot, identity, materialization }) => {
  const source = async path => ({ path, digest: await io.hashFile(path), identity })
  return { task: await source(join(qpoRunDir, 'task.json')), run: await source(join(qpoRunDir, 'run.json')), trace: await source(join(qpoRunDir, 'trace.jsonl')), plan: await source(join(qpoRunDir, 'qa_plan_final.md')), receipt: await source(join(qpoRunDir, 'parent-receipt.json')), manifest: { ...(await source(materialization.manifestPath)), identity }, input_lock: await source(join(outputRoot, 'inputs.lock.json')) }
}

export const resetFixtureOutput = async ({ outputRoot, defaultRoot, campaign }) => {
  const marker = join(outputRoot, '.fixture-output.json')
  const entries = await exists(outputRoot) ? await readdir(outputRoot) : []
  const marked = await exists(marker)
  if (entries.length && !marked && resolve(outputRoot) !== resolve(defaultRoot)) throw new Error('CAMPAIGN_FIXTURE: prepare may reset only a dedicated fixture output')
  if (marked && JSON.parse(await readFile(marker, 'utf8')).campaign !== campaign) throw new Error('CAMPAIGN_FIXTURE: dedicated fixture output marker mismatch')
  await rm(outputRoot, { recursive: true, force: true }); await mkdir(outputRoot, { recursive: true })
  await writeFile(marker, JSON.stringify({ campaign }))
}

const captureBoundary = step => step.startsWith('jira') ? 'jira' : step.startsWith('github') ? 'github' : step.startsWith('confluence') ? 'confluence' : step === 'figma' ? 'figma' : 'research'
const familyName = step => ({ jira_catalog: 'jira', github_eligible_capture: 'github', confluence_se: 'confluence' })[step] ?? step

export const createFixturePreparation = ({ io, outputRoot, fixture, boundaries, eventStore }) => {
  const recordsPath = join(outputRoot, 'captures.json')
  const lockPath = join(outputRoot, 'inputs.lock.json')
  const verifyRecord = async record => {
    const file = record?.files?.[0]
    const ok = file && await exists(file.path) && await io.hashFile(file.path) === file.sha256 && record.capture_digest === file.sha256
    return { ok, record }
  }
  const verifier = createInputLock({
    allowLegacyFixture: true,
    verifyFrozenFile: async file => { const child = relative(file.root, file.path); const contained = child !== '' && !child.startsWith('..') && !child.startsWith('/'); return { ...file, contained, ok: contained && await exists(file.path) && await io.hashFile(file.path) === file.sha256 } },
    verifyGithubPartition: async ({ root, github }) => { const frozen = JSON.parse(await readFile(join(root, 'frozen/github_eligible_capture.json'), 'utf8')); return { ok: JSON.stringify(frozen) === JSON.stringify(github), root } },
    scanAnswerSets: async ({ root }) => { const found = (await filesBelow(join(root, 'frozen'))).some(path => /answer-sets?|defects|candidates/i.test(path)); return { ok: !found, root, answer_sets_present: found } },
  })
  const flow = createPrepareFlow({
    readCaptureRecords: async () => await exists(recordsPath) ? JSON.parse(await readFile(recordsPath, 'utf8')) : [], verifyCaptureRecord: verifyRecord,
    writeCaptureRecord: async record => { const prior = await exists(recordsPath) ? JSON.parse(await readFile(recordsPath, 'utf8')) : []; await writeFile(recordsPath, JSON.stringify([...prior, record])) },
    captureFixture: async (step, identity) => boundaries.fixture(captureBoundary(step), async () => { const file = await io.copyOwned(`captures/${step}.json`, join(outputRoot, 'frozen', `${step}.json`)); return { identity, step, status: 'captured', capture_digest: file.sha256, files: [{ path: file.path, sha256: file.sha256 }] } }),
    captureLive: step => boundaries.invokeLive(captureBoundary(step)),
    lockInputs: async records => {
      const byStep = Object.fromEntries(records.map(record => [record.step, record]))
      const github = JSON.parse(await readFile(byStep.github_eligible_capture.files[0].path, 'utf8'))
      const families = Object.fromEntries(records.map(record => [familyName(record.step), { status: 'frozen', files: record.files }]))
      if (fixture.prepare_identity.lane === 'cutoff_clean') {
        families.confluence = { status: 'not_applicable', reason: 'current design is excluded from cutoff_clean' }
        families.figma = { status: 'not_applicable', reason: 'current design is excluded from cutoff_clean' }
      }
      const figmaDigest = byStep.figma.files[0].sha256
      const figma = JSON.parse(await readFile(byStep.figma.files[0].path, 'utf8'))
      const lock = { case_id: fixture.prepare_identity.case_id, lane: fixture.prepare_identity.lane, as_of: '2026-07-31', qpo_commit: fixture.parent_receipt.qpo_commit, frozen_root: outputRoot, families, github, labels: [fixture.prepare_identity.lane], figma: { digests: fixture.prepare_identity.lane === 'cutoff_clean' ? [] : [figmaDigest] } }
      const checked = await verifier.validate(lock); if (!checked.ok) throw new Error(`FIXTURE_SOURCE: input lock rejected: ${checked.failures.join(',')}`)
      await writeFile(lockPath, JSON.stringify(lock)); return { ...checked, lock_path: lockPath }
    },
  })
  const prepare = async ({ mode, campaign }) => {
    const result = await flow.prepare({ mode, identity: fixture.prepare_identity })
    return result
  }
  const verifyInputs = async () => {
    if (!await exists(lockPath)) return { ok: false }
    const lock = JSON.parse(await readFile(lockPath, 'utf8')); return { ...(await verifier.validate(lock)), lock_path: lockPath }
  }
  return Object.freeze({ prepare, verifyInputs })
}

export const createFixtureWorkspace = async ({ io, outputRoot, fixture, identity, receipt }) => {
  const fixtureSource = io.path(fixture.knowledge.root)
  const knowledgeDigest = (await io.manifest).knowledge_roots?.[fixture.knowledge.root]
  if (await hashDirectory(fixtureSource) !== knowledgeDigest) throw new Error('FIXTURE_SOURCE: fixture knowledge digest mismatch')
  const materialization = await mkdtemp(join(tmpdir(), `qpo-knowledge-${identity.case_id}-${identity.trial}-${identity.attempt}-`))
  const sourcePath = join(materialization, 'knowledge')
  await cp(fixtureSource, sourcePath, { recursive: true, errorOnExist: true, force: false })
  if (await hashDirectory(sourcePath) !== knowledgeDigest) throw new Error('FIXTURE_SOURCE: materialized knowledge digest mismatch')
  const walkNoFollow = createNoFollowWalker({ readdir, lstat })
  const runGit = async args => {
    if (args.includes('worktree') && args.includes('add')) await mkdir(args.at(-2), { recursive: true })
    if (args.includes('worktree') && args.includes('remove')) await rm(args.at(-1), { recursive: true, force: true })
  }
  const firewall = createAnswerKeyFirewall({ exists, lstat, verifyTerminal: async () => { throw new Error('fixture evaluator access is forbidden') } })
  try {
    const workspace = await createGeneratorWorkspace({ runGit, resolveCommit: async () => receipt.qpo_commit, cloneDirectoryNoReplace: (source, destination) => cp(source, destination, { recursive: true, errorOnExist: true, force: false }), lstat, walkNoFollow, exists, ensureDirectory: path => mkdir(path, { recursive: true }), realpath,
      verifyKnowledgeSnapshot: async snapshot => { const actual = await hashDirectory(snapshot.canonicalRoot); if (actual !== snapshot.digest) throw new Error('FIXTURE_SOURCE: fixture knowledge digest mismatch'); return { ...snapshot, immutable: true } }, firewall,
    }, { repoPath: resolve(io.root, '../../../../../../../'), qpoCommit: receipt.qpo_commit, outputRoot, identity, knowledgeSnapshot: { sourcePath, frozenInputRoot: sourcePath, digest: knowledgeDigest, provenanceId: fixture.knowledge.provenance_id, case_id: identity.case_id, kind: 'generator-knowledge' } })
    return Object.freeze({ ...workspace, fixtureMaterialization: materialization })
  } catch (error) { await rm(materialization, { recursive: true, force: true }); throw error }
}

export const disposeFixtureWorkspace = async ({ workspace, io }) => workspace.dispose({
  createKnowledgeDiff: knowledgeDiffBytes,
  archiveDiffNoReplace: async ({ destination, bytes, digest, identity }) => { await ensureParent(destination); await writeFile(destination, bytes, { flag: 'wx' }); return { destination, source_digest: digest, destination_digest: digest, created: true, no_replace: true, identity } },
  hashFile: io.hashFile, runGit: async args => rm(args.at(-1), { recursive: true, force: true }), ensureDirectory: path => mkdir(path, { recursive: true }),
}).finally(() => rm(workspace.fixtureMaterialization, { recursive: true, force: true }))

export const fixtureFs = Object.freeze({ exists, ensureParent, mkdir, readFile, realpath, writeFile })
