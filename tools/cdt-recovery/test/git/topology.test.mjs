import { describe, expect, test } from 'vitest'

const loadTopology = () => import('../../scripts/lib/git/topology.mjs')
const loadState = () => import('../../scripts/lib/git/readState.mjs')
const head = 'a'.repeat(40)
const expected = () => ({
  stageId: '0',
  stageBranch: 'codex/cdt-recovery-s0',
  integration: 'codex/cdt-recovery',
  acceptedHeadSha: head,
  acceptedBase: 'codex/cdt-recovery',
  expectedPrNumber: 42,
  acceptedPrState: 'OPEN',
  defaultBranch: 'main',
  protectedBranches: ['release'],
})
const actual = overrides => ({
  headBranch: 'codex/cdt-recovery-s0', headSha: head,
  pr: {
    number: 42, head: 'codex/cdt-recovery-s0', base: 'codex/cdt-recovery',
    state: 'OPEN', headSha: head,
  },
  ...overrides,
})
const codes = result => result.issues.map(({ code }) => code)

describe('validateTopology', () => {
  test('accepts the exact reviewed stage to integration topology', async () => {
    const { validateTopology } = await loadTopology()
    expect(validateTopology({ expected: expected(), actual: actual() })).toEqual({ valid: true, issues: [] })
  })

  test.each([
    ['stage targets main', actual({ pr: { ...actual().pr, base: 'main' } }), 'PROTECTED_STAGE_BASE'],
    ['stage targets wrong integration', actual({ pr: { ...actual().pr, base: 'codex/other' } }), 'WRONG_INTEGRATION_TARGET'],
    ['stage PR was renamed', actual({ pr: { ...actual().pr, head: 'codex/renamed-s0' } }), 'STAGE_BRANCH_MISMATCH'],
    ['PR was retargeted after acceptance', actual({ pr: { ...actual().pr, base: 'codex/retargeted' } }), 'ACCEPTED_TOPOLOGY_STALE'],
    ['head changed after acceptance', actual({ headSha: 'b'.repeat(40), pr: { ...actual().pr, headSha: 'b'.repeat(40) } }), 'ACCEPTED_HEAD_STALE'],
    ['already-merged unrelated PR', actual({ pr: { ...actual().pr, number: 99, head: 'codex/unrelated', state: 'MERGED' } }), 'UNRELATED_MERGED_PR'],
    ['same PR changed state after acceptance', actual({ pr: { ...actual().pr, state: 'CLOSED' } }), 'ACCEPTED_PR_STATE_STALE'],
    ['same PR number changed after acceptance', actual({ pr: { ...actual().pr, number: 99 } }), 'ACCEPTED_PR_NUMBER_STALE'],
  ])('rejects %s', async (_label, state, code) => {
    const { validateTopology } = await loadTopology()
    expect(codes(validateTopology({ expected: expected(), actual: state }))).toContain(code)
  })

  test.each([
    ['default branch', 'develop'],
    ['m-series branch', 'm2021'],
    ['configured protected branch', 'release'],
  ])('rejects %s as the declared integration target', async (_label, integration) => {
    const { validateTopology } = await loadTopology()
    const expectation = { ...expected(), integration, acceptedBase: integration, defaultBranch: 'develop' }
    const repository = actual({ pr: { ...actual().pr, base: integration } })
    expect(codes(validateTopology({ expected: expectation, actual: repository }))).toContain('PROTECTED_STAGE_BASE')
  })

  test.each([
    ['main', 'main', []],
    ['default branch', 'develop', []],
    ['m-series branch', 'm2026', []],
    ['configured branch', 'release', ['release']],
  ])('returns a typed issue for protected %s with no PR', async (_label, integration, protectedBranches) => {
    const { validateTopology } = await loadTopology()
    const expectation = { ...expected(), integration, acceptedBase: integration, defaultBranch: integration === 'develop' ? 'develop' : 'main', protectedBranches }
    expect(codes(validateTopology({ expected: expectation, actual: actual({ pr: null }) }))).toContain('PROTECTED_STAGE_BASE')
  })

  test.each([
    ['missing expected topology', null, actual(), 'INVALID_TOPOLOGY_EXPECTED'],
    ['array expected topology', [], actual(), 'INVALID_TOPOLOGY_EXPECTED'],
    ['string PR state', expected(), actual({ pr: 'not-an-object' }), 'INVALID_PR_STATE'],
    ['array PR state', expected(), actual({ pr: [] }), 'INVALID_PR_STATE'],
  ])('returns a typed issue for %s', async (_label, expectation, repository, code) => {
    const { validateTopology } = await loadTopology()
    expect(codes(validateTopology({ expected: expectation, actual: repository }))).toContain(code)
  })
})

describe('readState', () => {
  test('uses only injected read commands and preserves exact PR identity', async () => {
    const calls = []
    const git = async args => {
      calls.push(args)
      if (args.includes('--show-current')) return { stdout: 'codex/cdt-recovery-s0\n' }
      if (args.includes('HEAD')) return { stdout: `${head}\n` }
      return { stdout: ' M foreign.txt\n' }
    }
    const readPr = async number => ({ number, head: 'codex/cdt-recovery-s0', base: 'codex/cdt-recovery', state: 'OPEN', headSha: head })
    const { readState } = await loadState()

    expect(await readState({ git, readPr, root: '/repo', prNumber: 42 })).toEqual({
      headBranch: 'codex/cdt-recovery-s0', headSha: head, worktreeStatus: ' M foreign.txt\n',
      pr: { number: 42, head: 'codex/cdt-recovery-s0', base: 'codex/cdt-recovery', state: 'OPEN', headSha: head },
    })
    expect(calls.flat()).not.toContain('switch')
    expect(calls.flat()).not.toContain('checkout')
    expect(calls.flat()).not.toContain('merge')
  })

  test('reads the exact committed handoff bytes and commit/tree identities without mutation', async () => {
    const calls = []
    const git = async args => {
      calls.push(args)
      const operation = args.slice(2).join(' ')
      if (operation === 'rev-parse handoff-commit^{commit}') return { stdout: 'handoff-commit\n' }
      if (operation === 'rev-parse handoff-commit^{tree}') return { stdout: 'handoff-tree\n' }
      if (operation === 'show handoff-commit:docs/handoff.md') return { stdout: Buffer.from('Stage merge SHA: merge-0\n') }
      throw new Error(`unexpected ${operation}`)
    }
    const { readCommittedHandoff } = await loadState()
    const result = await readCommittedHandoff({
      git, root: '/repo', commitSha: 'handoff-commit', path: 'docs/handoff.md',
    })
    expect(result).toEqual({
      commitSha: 'handoff-commit', treeSha: 'handoff-tree',
      contentBytes: Buffer.from('Stage merge SHA: merge-0\n'),
    })
    expect(calls.flat()).not.toContain('checkout')
    expect(calls.flat()).not.toContain('merge')
    expect(calls.flat()).not.toContain('add')
  })
})
