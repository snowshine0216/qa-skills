import { spawnSync } from 'node:child_process'
import { chmod, lstat, mkdtemp, mkdir, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { executionScenariosFromPlan } from '../../lib/execution/executionPlanProjection.mjs'
import { buildSpineCoverageReceipt, canonicalJsonBytes, sha256 } from '../../lib/spineEvidence/spineCoverageReceipt.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const malformed = `- Core Functional Flows
    - Save behavior
    * <P1> Product case
            - Open the saved report and choose Save Filter.
                - Saved filter: appears in the destination folder.
        * <P1> Canonical claim case
            - Open the filter menu and choose Save selection.
                - Saved qualification: appears in the destination folder.
`

const canonical = `- Core Functional Flows
    - Save behavior
        * <P1> Saves filter
            - Open the report and choose Save Filter.
                - Saved filter: appears in the destination folder.
`

const derivedArtifacts = [
  'qa_plan_final.md', 'qa_clarification_closure.json', 'qa_automation_requirements.json',
  'fresh-change-impact.json', 'projection-receipt.json',
]
const safeStageName = `.verification-stage-${'a'.repeat(64)}-00000000-0000-4000-8000-000000000000`

async function json(path, value) {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, canonicalJsonBytes(value))
}

async function workspace() {
  const root = await mkdtemp(join(tmpdir(), 'verify-replay-'))
  const packet = join(root, 'authority', 'spine-packet')
  const values = {
    source_manifest: { schema: 'qpo-spine-source-manifest/v1', feature_id: 'TEST-1', sources: [] },
    obligations: { schema: 'qpo-spine-source-obligations/v1', feature_id: 'TEST-1', source_manifest_sha256: '', sources: [], obligations: [] },
    bindings: { bindings: [] }, spine: { feature_key: 'TEST-1', dimensions: [], interactions: [] },
    decision_snapshot: { presence: 'present', decisions: {} },
  }
  values.obligations.source_manifest_sha256 = sha256(canonicalJsonBytes(values.source_manifest))
  values.source_review = { feature_id: 'TEST-1', status: 'accepted', source_manifest_sha256: values.obligations.source_manifest_sha256,
    obligations_sha256: sha256(canonicalJsonBytes(values.obligations)), source_dispositions: [], missing_families: [], findings: [] }
  const reviewFields = { source_manifest: 'source_manifest_sha256', obligations: 'obligations_sha256', bindings: 'bindings_sha256',
    spine: 'spine_sha256', decision_snapshot: 'decisions_sha256', source_review: 'source_review_sha256' }
  values.spine_review = { feature_id: 'TEST-1', status: 'accepted', ...Object.fromEntries(Object.entries(reviewFields)
    .map(([role, field]) => [field, sha256(canonicalJsonBytes(values[role]))])) }
  const paths = Object.fromEntries(Object.keys(values).map((role) => [role, `context/${role}.json`]))
  const artifacts = {}
  for (const [role, value] of Object.entries(values)) {
    const bytes = canonicalJsonBytes(value)
    await json(join(packet, paths[role]), value)
    artifacts[role] = { path: paths[role], bytes }
  }
  const receipt = buildSpineCoverageReceipt({ featureId: 'TEST-1', artifacts })
  await json(join(packet, 'context', 'spine_coverage_receipt.json'), receipt)
  const brief = { risks: [] }
  await writeFile(join(root, 'qa_plan_review_candidate.md'), canonical)
  await json(join(root, 'spine_mapping.json'), {})
  await json(join(root, 'coverage_brief_candidate.json'), brief)
  const briefBytes = canonicalJsonBytes(brief)
  await json(join(root, 'evidence-manifest.json'), {
    schema: 'qa-plan-review-replay-evidence/v1', feature_id: 'TEST-1', frozen_files: [],
    spine_receipt: { path: 'authority/spine-packet/context/spine_coverage_receipt.json', packet_root: 'authority/spine-packet' },
    rebuilt_brief: { path: 'coverage_brief_candidate.json', sha256: sha256(briefBytes) },
  })
  const originalPlan = join(root, 'original-plan.md')
  await writeFile(originalPlan, 'original plan\n')
  await json(join(root, 'replay_state.json'), { schema: 'qa-plan-review-replay-state/v1', phase: 'draft-dispatch-ready',
    feature_id: 'TEST-1', reviewer_source: { root, path: 'original-plan.md', sha256: sha256('original plan\n') } })
  return root
}

describe('review replay verification', () => {
  it('rejects the original BCIN-9123 indentation shape without publishing or mutating source evidence', async () => {
    expect(executionScenariosFromPlan(malformed).map(({ title }) => title)).toEqual(['Canonical claim case'])
    const { verifyCandidateMechanics } = await import('../../lib/reviewReplay/verify.mjs')
    const result = verifyCandidateMechanics({
      planText: malformed,
      featureId: 'TEST-1',
      spine: { dimensions: [], interactions: [] },
      mapping: {},
      obligationLedger: { obligations: [] },
      bindings: { bindings: [] },
      spineReceipt: { status: 'accepted' },
      claims: [],
      brief: { risks: [] },
    })
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/SCENARIO_CONSUMER_MISMATCH|SCENARIO_HIERARCHY/)
  })

  it('keeps semantic review pending after mechanical success and binds the review-only alias', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')
    const receipt = await verifyReviewReplay({ outputDir: root })
    expect(receipt.status).toBe('mechanical_pass')
    expect(receipt.semantic_review_status).toBe('pending')
    expect(await readFile(join(root, 'derived', 'qa_plan_final.md'), 'utf8')).toBe(canonical)
    const requirements = JSON.parse(await readFile(join(root, 'derived', 'qa_automation_requirements.json'), 'utf8'))
    expect(requirements.requirements[0].source.references[0]).toBe('qa_plan_final.md#scenario-01')
  })

  it('does not reuse derived outputs after a candidate hash change', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')
    await verifyReviewReplay({ outputDir: root })
    await writeFile(join(root, 'qa_plan_review_candidate.md'), malformed)
    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/SCENARIO_CONSUMER_MISMATCH|SCENARIO_HIERARCHY/)
    await expect(readFile(join(root, 'derived', 'qa_plan_final.md'))).rejects.toThrow()
  })

  it('invalidates draft verification after rebuilt brief mutation', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')
    await writeFile(join(root, 'coverage_brief_candidate.json'), '{"risks":[{"id":"RISK-001"}]}\n')
    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/FROZEN_INPUT_DRIFT: rebuilt_brief/)
    const receipt = JSON.parse(await readFile(join(root, 'verification.json'), 'utf8'))
    expect(receipt.status).toBe('mechanical_fail')
  })

  it('invalidates semantic acceptance after a mapping-only change', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')
    await verifyReviewReplay({ outputDir: root })
    await json(join(root, 'spine_mapping.json'), { 'unknown:value': 'Saves filter' })
    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/UNKNOWN_SPINE_MAPPING_ROW/)
    const receipt = JSON.parse(await readFile(join(root, 'verification.json'), 'utf8'))
    expect(receipt.status).toBe('mechanical_fail')
    expect(receipt.semantic_review_status).toBe('pending')
  })

  it.each([
    ['manifest parse', async (root) => writeFile(join(root, 'evidence-manifest.json'), '{bad')],
    ['candidate read', async (root) => rm(join(root, 'qa_plan_review_candidate.md'))],
    ['mapping parse', async (root) => writeFile(join(root, 'spine_mapping.json'), '{bad')],
    ['brief parse', async (root) => writeFile(join(root, 'coverage_brief_candidate.json'), '{bad')],
    ['frozen input drift', async (root) => writeFile(join(root, 'coverage_brief_candidate.json'), '{"risks":[{"id":"changed"}]}\n')],
  ])('writes a current mechanical_fail receipt after prior success on %s failure', async (_label, mutate) => {
    const root = await workspace()
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')
    await verifyReviewReplay({ outputDir: root })

    await mutate(root)
    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow()

    const receipt = JSON.parse(await readFile(join(root, 'verification.json'), 'utf8'))
    expect(receipt.status).toBe('mechanical_fail')
    expect(receipt.semantic_review_status).toBe('pending')
    await expect(readFile(join(root, 'derived', 'qa_plan_final.md'))).rejects.toThrow()
  })

  it.each([
    ['missing', async (root) => rm(join(root, 'replay_state.json'))],
    ['malformed', async (root) => writeFile(join(root, 'replay_state.json'), '{bad')],
  ])('fails closed when prepared replay state is %s', async (_label, mutate) => {
    const root = await workspace()
    await mutate(root)
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/replay state/)
    const receipt = JSON.parse(await readFile(join(root, 'verification.json'), 'utf8'))
    expect(receipt.status).toBe('mechanical_fail')
    await expect(readFile(join(root, 'derived', 'qa_plan_final.md'))).rejects.toThrow()
    await expect(readFile(join(root, 'reviewer', 'original-plan.md'))).rejects.toThrow()
  })

  it('preserves a non-ENOENT replay state read failure', async () => {
    const root = await workspace()
    const state = join(root, 'replay_state.json')
    await chmod(state, 0)
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')
    try {
      await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/EACCES|permission denied/i)
    } finally {
      await chmod(state, 0o600)
    }
    const receipt = JSON.parse(await readFile(join(root, 'verification.json'), 'utf8'))
    expect(receipt.status).toBe('mechanical_fail')
  })

  it('rejects a symlinked original-plan authority root before reviewer evidence', async () => {
    const root = await workspace()
    const linkedRoot = join(root, 'reviewer-source-link')
    await symlink(root, linkedRoot, 'dir')
    await json(join(root, 'replay_state.json'), { schema: 'qa-plan-review-replay-state/v1', phase: 'draft-dispatch-ready',
      feature_id: 'TEST-1', reviewer_source: { root: linkedRoot, path: 'original-plan.md', sha256: sha256('original plan\n') } })
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/EVIDENCE_ROOT_UNSAFE/)
    await expect(readFile(join(root, 'reviewer', 'original-plan.md'))).rejects.toThrow()
  })

  it('archives malformed prior receipt bytes under their exact digest without reidentifying derived evidence', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')
    await verifyReviewReplay({ outputDir: root })
    const derivedBefore = await readFile(join(root, 'derived', 'qa_plan_final.md'))
    const malformedPrior = '{malformed prior receipt\n'
    await writeFile(join(root, 'verification.json'), malformedPrior)

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/prior verification|malformed/i)

    expect(await readFile(join(root, 'verification.json'), 'utf8')).toBe(malformedPrior)
    expect(await readFile(join(root, 'derived', 'qa_plan_final.md'))).toEqual(derivedBefore)
    const archiveKey = sha256(malformedPrior)
    expect(await readFile(join(root, 'history', archiveKey, 'verification.json'), 'utf8')).toBe(malformedPrior)
    const provenance = JSON.parse(await readFile(join(root, 'history', archiveKey, 'provenance.json'), 'utf8'))
    expect(provenance).toMatchObject({ raw_sha256: archiveKey, identity_basis: 'raw-verification-bytes',
      derived_disposition: 'retained-current' })
  })

  it.each(['history-root', 'digest-leaf', 'verification-leaf'])(
    'rejects hostile %s archive symlinks without touching external files', async (mode) => {
      const root = await workspace()
      const external = await mkdtemp(join(tmpdir(), 'history-symlink-external-'))
      const sentinel = join(external, 'sentinel')
      await writeFile(sentinel, 'untouched')
      const malformedPrior = '{hostile archive prior\n'
      const archiveKey = sha256(malformedPrior)
      if (mode === 'history-root') await symlink(external, join(root, 'history'), 'dir')
      else {
        await mkdir(join(root, 'history'))
        if (mode === 'digest-leaf') await symlink(external, join(root, 'history', archiveKey), 'dir')
        else {
          await mkdir(join(root, 'history', archiveKey))
          await symlink(sentinel, join(root, 'history', archiveKey, 'verification.json'))
        }
      }
      await writeFile(join(root, 'verification.json'), malformedPrior)
      const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')

      await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow()
      expect(await readFile(sentinel, 'utf8')).toBe('untouched')
      expect(await readdir(external)).toEqual(['sentinel'])
      expect(await readFile(join(root, 'verification.json'), 'utf8')).toBe(malformedPrior)
    },
  )

  it('rejects a hostile transaction history root without changing the prior transaction', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')
    await verifyReviewReplay({ outputDir: root })
    const receiptBefore = await readFile(join(root, 'verification.json'))
    const derivedBefore = await readFile(join(root, 'derived', 'qa_plan_final.md'))
    const external = await mkdtemp(join(tmpdir(), 'transaction-history-external-'))
    await writeFile(join(external, 'sentinel'), 'untouched')
    await symlink(external, join(root, 'history'), 'dir')

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/history|archive|symlink|directory/i)
    expect(await readdir(external)).toEqual(['sentinel'])
    expect(await readFile(join(root, 'verification.json'))).toEqual(receiptBefore)
    expect(await readFile(join(root, 'derived', 'qa_plan_final.md'))).toEqual(derivedBefore)
  })

  it('halts on an unreadable prior receipt without overwriting it or moving derived evidence', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')
    await verifyReviewReplay({ outputDir: root })
    const receiptPath = join(root, 'verification.json')
    const receiptBefore = await readFile(receiptPath)
    const derivedBefore = await readFile(join(root, 'derived', 'qa_plan_final.md'))
    await chmod(receiptPath, 0)
    try {
      await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/EACCES|permission denied/i)
    } finally {
      await chmod(receiptPath, 0o600)
    }
    expect(await readFile(receiptPath)).toEqual(receiptBefore)
    expect(await readFile(join(root, 'derived', 'qa_plan_final.md'))).toEqual(derivedBefore)
  })

  it.each(derivedArtifacts)('leaves the prior transaction untouched when staging %s fails', async (artifact) => {
    const root = await workspace()
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')
    await verifyReviewReplay({ outputDir: root })
    const receiptBefore = await readFile(join(root, 'verification.json'))
    const derivedBefore = await Promise.all(derivedArtifacts.map((name) => readFile(join(root, 'derived', name))))
    const historyBefore = await readdir(join(root, 'history')).catch((error) => error?.code === 'ENOENT' ? [] : Promise.reject(error))

    await expect(verifyReviewReplay({ outputDir: root, hooks: { beforeDerivedWrite(name) {
      if (name === artifact) throw new Error(`INJECTED_DERIVED_WRITE_FAILURE: ${name}`)
    } } })).rejects.toThrow(`INJECTED_DERIVED_WRITE_FAILURE: ${artifact}`)

    expect(await readFile(join(root, 'verification.json'))).toEqual(receiptBefore)
    const derivedAfter = await Promise.all(derivedArtifacts.map((name) => readFile(join(root, 'derived', name))))
    expect(derivedAfter).toEqual(derivedBefore)
    expect(await readdir(join(root, 'history')).catch((error) => error?.code === 'ENOENT' ? [] : Promise.reject(error))).toEqual(historyBefore)
    expect((await readdir(root)).filter((name) => name.startsWith('.verification-stage-'))).toEqual([])
    expect((await verifyReviewReplay({ outputDir: root })).status).toBe('mechanical_pass')
  })

  it('rejects a concurrent verifier before it can mutate the output', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')
    let releaseFirst
    let signalEntered
    const entered = new Promise((resolve) => { signalEntered = resolve })
    const hold = new Promise((resolve) => { releaseFirst = resolve })
    const first = verifyReviewReplay({ outputDir: root, hooks: { afterLockAcquired() {
      signalEntered()
      return hold
    } } })
    await entered

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/VERIFICATION_LOCKED/)
    await expect(readFile(join(root, 'verification.json'))).rejects.toThrow()
    await expect(readFile(join(root, 'derived', 'qa_plan_final.md'))).rejects.toThrow()

    releaseFirst()
    expect((await first).status).toBe('mechanical_pass')
  })

  it('fails closed on a legacy ownerless lock directory', async () => {
    const root = await workspace()
    await mkdir(join(root, '.verification.lock'))
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/VERIFICATION_LOCK_LEGACY_OWNERLESS/)
    await expect(readFile(join(root, 'verification.json'))).rejects.toThrow()
    await expect(readFile(join(root, 'derived', 'qa_plan_final.md'))).rejects.toThrow()
  })

  it('fails closed on malformed atomic lock bytes', async () => {
    const root = await workspace()
    const lock = join(root, '.verification.lock')
    await writeFile(lock, '{bad lock')
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/VERIFICATION_LOCK_CORRUPT/)
    expect(await readFile(lock, 'utf8')).toBe('{bad lock')
    await expect(readFile(join(root, 'verification.json'))).rejects.toThrow()
  })

  it.each(['../escape', 'slash/value', `unicode∕separator`, 'a'.repeat(500)])(
    'rejects unsafe lock owner token %s without deriving a quarantine path', async (token) => {
      const root = await workspace()
      const external = await mkdtemp(join(tmpdir(), 'lock-token-external-'))
      const sentinel = join(external, 'sentinel')
      await writeFile(sentinel, 'untouched')
      let deadPid = 890000
      while (true) {
        try { process.kill(deadPid, 0); deadPid += 1 } catch (error) {
          if (error?.code === 'ESRCH') break
          throw error
        }
      }
      await json(join(root, '.verification.lock'), { schema: 'qa-plan-review-verification-lock/v1', pid: deadPid,
        hostname: hostname(), token, started_at: '2026-09-20T00:00:00.000Z' })
      const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')

      await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/VERIFICATION_LOCK_CORRUPT/)
      expect(await readFile(sentinel, 'utf8')).toBe('untouched')
      await expect(lstat(join(root, '.verification-stale-locks'))).rejects.toThrow()
    },
  )

  it('reclaims an atomic lock only after proving its same-host owner is dead', async () => {
    const root = await workspace()
    const lock = join(root, '.verification.lock')
    let deadPid = 900000
    while (true) {
      try { process.kill(deadPid, 0); deadPid += 1 } catch (error) {
        if (error?.code === 'ESRCH') break
        throw error
      }
    }
    await json(lock, { schema: 'qa-plan-review-verification-lock/v1', pid: deadPid, hostname: hostname(),
      token: '11111111-1111-4111-8111-111111111111', started_at: '2026-09-20T00:00:00.000Z' })
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')

    expect((await verifyReviewReplay({ outputDir: root })).status).toBe('mechanical_pass')
    await expect(readFile(lock)).rejects.toThrow()
    expect((await readdir(join(root, '.verification-stale-locks'))).some((name) => name.startsWith('11111111-1111-4111-8111-111111111111-'))).toBe(true)
  })

  it.each(['stale-root', 'provenance-leaf'])(
    'rejects a hostile %s symlink without moving the dead main lock', async (mode) => {
      const root = await workspace()
      const external = await mkdtemp(join(tmpdir(), 'stale-lock-external-'))
      const sentinel = join(external, 'sentinel')
      await writeFile(sentinel, 'untouched')
      let deadPid = 905000
      while (true) {
        try { process.kill(deadPid, 0); deadPid += 1 } catch (error) {
          if (error?.code === 'ESRCH') break
          throw error
        }
      }
      const owner = { schema: 'qa-plan-review-verification-lock/v1', pid: deadPid, hostname: hostname(),
        token: '55555555-5555-4555-8555-555555555555', started_at: '2026-09-20T00:00:00.000Z' }
      const ownerBytes = canonicalJsonBytes(owner)
      await writeFile(join(root, '.verification.lock'), ownerBytes)
      if (mode === 'stale-root') await symlink(external, join(root, '.verification-stale-locks'), 'dir')
      else {
        const staleRoot = join(root, '.verification-stale-locks')
        await mkdir(staleRoot)
        const quarantine = `${owner.token}-${sha256(ownerBytes)}.lock`
        await symlink(sentinel, join(staleRoot, `${quarantine}.provenance.json`))
      }
      const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')

      await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/stale|archive|symlink|regular|directory/i)
      expect(await readFile(sentinel, 'utf8')).toBe('untouched')
      expect(await readdir(external)).toEqual(['sentinel'])
      expect(await readFile(join(root, '.verification.lock'))).toEqual(Buffer.from(ownerBytes))
    },
  )

  it('allows exactly one concurrent verifier to reclaim a proven-dead lock', async () => {
    const root = await workspace()
    let deadPid = 910000
    while (true) {
      try { process.kill(deadPid, 0); deadPid += 1 } catch (error) {
        if (error?.code === 'ESRCH') break
        throw error
      }
    }
    const owner = { schema: 'qa-plan-review-verification-lock/v1', pid: deadPid, hostname: hostname(),
      token: '22222222-2222-4222-8222-222222222222', started_at: '2026-09-20T00:00:00.000Z' }
    const ownerBytes = canonicalJsonBytes(owner)
    await writeFile(join(root, '.verification.lock'), ownerBytes)
    const staleObservations = await Promise.all([
      readFile(join(root, '.verification.lock')), readFile(join(root, '.verification.lock')),
    ])
    expect(staleObservations).toEqual([Buffer.from(ownerBytes), Buffer.from(ownerBytes)])
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')
    let acquired = 0
    let releaseWinner
    let signalWinner
    const winnerEntered = new Promise((resolve) => { signalWinner = resolve })
    const hold = new Promise((resolve) => { releaseWinner = resolve })
    const hooks = { afterLockAcquired() { acquired += 1; signalWinner(); return hold } }
    const settle = (promise) => promise.then((value) => ({ status: 'fulfilled', value }), (reason) => ({ status: 'rejected', reason }))
    const attempts = [settle(verifyReviewReplay({ outputDir: root, hooks })), settle(verifyReviewReplay({ outputDir: root, hooks }))]
    await winnerEntered
    const loser = await Promise.race(attempts)
    expect(loser.status).toBe('rejected')
    const liveOwner = JSON.parse(await readFile(join(root, '.verification.lock'), 'utf8'))
    expect(liveOwner.token).not.toBe(owner.token)
    expect(liveOwner.pid).toBe(process.pid)
    releaseWinner()
    const results = await Promise.all(attempts)

    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
    expect(results.filter(({ status }) => status === 'rejected')).toHaveLength(1)
    expect(acquired).toBe(1)
    const quarantine = join(root, '.verification-stale-locks', `22222222-2222-4222-8222-222222222222-${sha256(ownerBytes)}.lock`)
    expect(await readFile(quarantine)).toEqual(Buffer.from(ownerBytes))
    const provenance = JSON.parse(await readFile(`${quarantine}.provenance.json`, 'utf8'))
    expect(provenance).toMatchObject({ lock_sha256: sha256(ownerBytes), owner_token: '22222222-2222-4222-8222-222222222222' })
    await expect(readFile(join(root, '.verification.lock'))).rejects.toThrow()
    await expect(readFile(join(root, '.verification.lock.reclaim'))).rejects.toThrow()
  })

  it('recovers a dead main lock with an orphaned legacy reclaim guard without wedging', async () => {
    const root = await workspace()
    let deadPid = 920000
    while (true) {
      try { process.kill(deadPid, 0); deadPid += 1 } catch (error) {
        if (error?.code === 'ESRCH') break
        throw error
      }
    }
    const owner = { schema: 'qa-plan-review-verification-lock/v1', pid: deadPid, hostname: hostname(),
      token: '33333333-3333-4333-8333-333333333333', started_at: '2026-09-20T00:00:00.000Z' }
    const guard = { token: '44444444-4444-4444-8444-444444444444', pid: deadPid }
    const guardBytes = canonicalJsonBytes(guard)
    await writeFile(join(root, '.verification.lock'), canonicalJsonBytes(owner))
    await writeFile(join(root, '.verification.lock.reclaim'), guardBytes)
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')

    expect((await verifyReviewReplay({ outputDir: root })).status).toBe('mechanical_pass')
    await expect(readFile(join(root, '.verification.lock.reclaim'))).rejects.toThrow()
    const archivedGuard = join(root, '.verification-stale-locks', `orphan-reclaim-${sha256(guardBytes)}.lock`)
    expect(await readFile(archivedGuard)).toEqual(Buffer.from(guardBytes))
    expect((await verifyReviewReplay({ outputDir: root })).status).toBe('mechanical_pass')
  })

  it('automatically releases serialization when its owning process crashes', async () => {
    const root = await workspace()
    const crash = join(root, 'crash-serialization.mjs')
    await writeFile(crash, [
      "import { DatabaseSync } from 'node:sqlite'",
      'const database = new DatabaseSync(process.argv[2], { timeout: 0 })',
      "database.exec('BEGIN IMMEDIATE')",
      'process.exit(23)',
    ].join('\n'))
    const crashed = spawnSync(process.execPath, [crash, join(root, '.verification-lock.sqlite')], {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(crashed.status).toBe(23)
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')

    expect((await verifyReviewReplay({ outputDir: root })).status).toBe('mechanical_pass')
  })

  it('recovers an interrupted derived swap before retrying verification', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')
    await verifyReviewReplay({ outputDir: root })
    const stageName = safeStageName
    const stage = join(root, stageName)
    await mkdir(stage)
    await rename(join(root, 'derived'), join(stage, 'prior-derived'))
    await mkdir(join(root, 'derived'))
    await writeFile(join(root, 'derived', 'partial'), 'interrupted new transaction')
    await json(join(root, '.verification-transaction.json'), { schema: 'qa-plan-review-transaction/v1', stage: stageName,
      new_receipt_sha256: sha256('never published'), prior_receipt_present: true })

    expect((await verifyReviewReplay({ outputDir: root })).status).toBe('mechanical_pass')
    expect(await readFile(join(root, 'derived', 'qa_plan_final.md'), 'utf8')).toBe(canonical)
    await expect(readFile(join(root, 'derived', 'partial'))).rejects.toThrow()
    await expect(readFile(join(root, '.verification-transaction.json'))).rejects.toThrow()
    await expect(readFile(stage)).rejects.toThrow()
  })

  it.each([
    ['traversal stage', '../../target', 'valid'],
    ['absolute stage', '/tmp/verification-external-target', 'valid'],
    ['symlink stage', safeStageName, 'symlink'],
    ['symlink prior derived', safeStageName, 'backup-symlink'],
    ['symlink current derived', safeStageName, 'current-symlink'],
    ['malformed JSON', safeStageName, 'malformed'],
    ['wrong schema', safeStageName, 'schema'],
  ])('fails closed without filesystem mutation for a %s journal', async (_label, stageName, mode) => {
    const root = await workspace()
    const external = await mkdtemp(join(tmpdir(), 'journal-external-'))
    const sentinel = join(external, 'sentinel')
    await writeFile(sentinel, 'untouched')
    const directStage = join(root, safeStageName)
    if (mode === 'symlink') await symlink(external, directStage, 'dir')
    else if (['backup-symlink', 'current-symlink', 'malformed', 'schema'].includes(mode)) await mkdir(directStage)
    if (mode === 'backup-symlink') await symlink(external, join(directStage, 'prior-derived'), 'dir')
    if (mode === 'current-symlink') await symlink(external, join(root, 'derived'), 'dir')
    const journalPath = join(root, '.verification-transaction.json')
    if (mode === 'malformed') await writeFile(journalPath, '{bad journal')
    else await json(journalPath, { schema: mode === 'schema' ? 'wrong-schema' : 'qa-plan-review-transaction/v1', stage: stageName,
      new_receipt_sha256: 'b'.repeat(64), prior_receipt_present: false })
    const journalBefore = await readFile(journalPath)
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/verification transaction journal|VERIFICATION_JOURNAL/i)
    expect(await readFile(sentinel, 'utf8')).toBe('untouched')
    expect(await readFile(journalPath)).toEqual(journalBefore)
    await expect(lstat(join(root, '.verification-lock.sqlite'))).rejects.toThrow()
    await expect(lstat(join(root, '.verification.lock'))).rejects.toThrow()
    if (['symlink', 'backup-symlink', 'current-symlink', 'malformed', 'schema'].includes(mode)) expect(await lstat(directStage)).toBeTruthy()
  })

  it('does not rewrite an existing history identity when derived bytes conflict', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')
    await verifyReviewReplay({ outputDir: root })
    await verifyReviewReplay({ outputDir: root })
    const [historyKey] = await readdir(join(root, 'history'))
    const receiptBefore = await readFile(join(root, 'history', historyKey, 'verification.json'))
    const planBefore = await readFile(join(root, 'history', historyKey, 'derived', 'qa_plan_final.md'))

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/ARCHIVE_CONFLICT/)

    expect(await readFile(join(root, 'history', historyKey, 'verification.json'))).toEqual(receiptBefore)
    expect(await readFile(join(root, 'history', historyKey, 'derived', 'qa_plan_final.md'))).toEqual(planBefore)
  })
})
