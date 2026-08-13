import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { repinQpoCommit } from '../../lib/campaign/qpoCommitRepin.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const json = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
const OLD = '813ad29ccbd4034040e2710e371dcdc00ff02128'
const NEW = 'c7ba95e616c3045425c3b4adcbadafedf85288f7'
const CAMPAIGN = 'golden-backtest-v1'
const FROZEN = `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/${CAMPAIGN}/frozen-inputs`
const LOCK_PATH = `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/${CAMPAIGN}/inputs.lock.json`
const CASE = 'BCVE-6124'
const LANE = 'unified'
const manifestPath = `${FROZEN}/${CASE}/${LANE}/source/trial-1.manifest.json`
const laneLockPath = `${FROZEN}/${CASE}/${LANE}/ledger/lane-lock.json`
const wikiPath = `${FROZEN}/${CASE}/${LANE}/source/wiki_knowledge.json`

const treeDigest = ({ frozenRoot, files }) => {
  const rows = [...files.entries()]
    .filter(([path]) => path === frozenRoot || path.startsWith(`${frozenRoot}/`))
    .map(([path, bytes]) => ({ path, bytes }))
    .toSorted((left, right) => left.path.localeCompare(right.path))
  return sha(Buffer.concat(rows.map(row => Buffer.concat([
    Buffer.from(row.path === frozenRoot ? '' : row.path.slice(frozenRoot.length + 1)),
    Buffer.from('\0'),
    row.bytes,
    Buffer.from('\0'),
  ]))))
}

const fixture = () => {
  const wikiBytes = json({ qpo_commit: OLD, note: 'capture-time provenance' })
  const manifestBytes = json({ schema_version: 1, feature_id: CASE, lane: LANE, trial: 1, manifest_path: manifestPath, qpo_commit: OLD })
  const laneLockBytes = json({
    case_id: CASE,
    lane: LANE,
    manifest_ledger: [{ manifest_digest: sha(manifestBytes), manifest_path: manifestPath, trial: 1 }],
    qpo_commit: OLD,
  })
  const files = new Map([[laneLockPath, laneLockBytes], [manifestPath, manifestBytes], [wikiPath, wikiBytes]])
  const lock = {
    schema_version: 2,
    kind: 'qpo-portable-frozen-input-lock',
    campaign_id: CAMPAIGN,
    frozen_root: FROZEN,
    cases: {
      [CASE]: {
        lanes: {
          [LANE]: {
            case_id: CASE,
            lane: LANE,
            manifest_ledger: [{ manifest_digest: sha(manifestBytes), manifest_path: manifestPath, trial: 1 }],
            qpo_commit: OLD,
          },
        },
      },
    },
    files: [
      { path: laneLockPath, sha256: sha(laneLockBytes), byte_size: laneLockBytes.length },
      { path: wikiPath, sha256: sha(wikiBytes), byte_size: wikiBytes.length },
      { path: manifestPath, sha256: sha(manifestBytes), byte_size: manifestBytes.length },
    ],
    corpus_tree_digest: treeDigest({ frozenRoot: FROZEN, files }),
  }
  return { lock, files, wikiBytes }
}

const commitsIn = value => {
  if (Array.isArray(value)) return value.flatMap(commitsIn)
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, child]) => key === 'qpo_commit' ? [child] : commitsIn(child))
}

describe('qpo commit pin rewrite', () => {
  it('rewrites only lock-owned pin files and rebinds lock digests', () => {
    const { lock, files, wikiBytes } = fixture()
    const original = structuredClone(lock)
    const result = repinQpoCommit({ lock, files, commit: NEW })

    expect([...result.files.keys()].toSorted()).toEqual([laneLockPath, manifestPath].toSorted())
    expect(files.get(wikiPath).equals(wikiBytes)).toBe(true)
    expect(result.files.has(wikiPath)).toBe(false)
    expect(JSON.parse(result.files.get(wikiPath) ?? wikiBytes).qpo_commit).toBe(OLD)

    expect(commitsIn(result.lock)).toEqual([NEW])
    expect(JSON.parse(result.files.get(manifestPath)).qpo_commit).toBe(NEW)
    expect(JSON.parse(result.files.get(laneLockPath)).qpo_commit).toBe(NEW)

    const rewrittenManifest = result.files.get(manifestPath)
    expect(result.lock.cases[CASE].lanes[LANE].manifest_ledger[0].manifest_digest).toBe(sha(rewrittenManifest))
    expect(JSON.parse(result.files.get(laneLockPath)).manifest_ledger[0].manifest_digest).toBe(sha(rewrittenManifest))

    const nextTree = new Map(files)
    for (const [path, bytes] of result.files) nextTree.set(path, bytes)
    for (const row of result.lock.files) {
      const bytes = nextTree.get(row.path)
      expect(row.sha256).toBe(sha(bytes))
      expect(row.byte_size).toBe(bytes.length)
    }
    expect(result.lock.files.map(row => row.path)).toEqual(original.files.map(row => row.path))
    expect(result.lock.corpus_tree_digest).toBe(treeDigest({ frozenRoot: FROZEN, files: nextTree }))

    const lockBytes = json(result.lock)
    expect(result.receipt).toEqual({
      schema_version: 2,
      issuer: 'plan-quality-node-lock',
      campaign: CAMPAIGN,
      path: LOCK_PATH,
      digest: sha(lockBytes),
      corpus_tree_digest: result.lock.corpus_tree_digest,
      status: 'issued',
      no_replace: true,
    })
    expect(result.ledger).toEqual({
      schema_version: 2,
      campaign: CAMPAIGN,
      corpus_tree_digest: result.lock.corpus_tree_digest,
      files: result.lock.files,
    })
    expect(lock).toEqual(original)
  })

  it('rejects an invalid commit and a non-v2 lock', () => {
    const { lock, files } = fixture()
    expect(() => repinQpoCommit({ lock, files, commit: 'c7ba95e6' })).toThrow(/commit/i)
    expect(() => repinQpoCommit({ lock: { ...lock, schema_version: 1 }, files, commit: NEW })).toThrow(/schema/i)
  })
})
