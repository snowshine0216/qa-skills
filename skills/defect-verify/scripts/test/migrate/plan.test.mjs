import { describe, it, expect } from 'vitest'
import { MIGRATION_KEYS, planMigration, utcStamp } from '../../lib/migrate/plan.mjs'

const MAIN = '/m'
const WT = '/m/.claude/worktrees/wt1'
const QA = '/h/Work/qa-runs'
const MAIN_RTT = `${MAIN}/output/rtt-verify`
const WT_RTT = `${WT}/output/rtt-verify`
const DEST = `${MAIN}/output/defect-verify`

const f = (rel, size = 1, mtimeMs = Date.UTC(2026, 10, 21, 5, 0)) => ({ rel, size, mtimeMs })
const plan = (trees, worktreeRoots = [WT]) => planMigration({ mainRoot: MAIN, worktreeRoots, qaRunsRoot: QA, trees })
const byId = (p, id) => p.moves.find((m) => m.id === id)

describe('MIGRATION_KEYS', () => {
  it('is the frozen list of the seven 2026-11-21 keys', () => {
    expect(MIGRATION_KEYS).toEqual(['BCVE-11754', 'BCVE-11755', 'BCVE-11757', 'BCVE-11760', 'BCVE-11761', 'BCVE-11800', 'BCVE-11817'])
    expect(Object.isFrozen(MIGRATION_KEYS)).toBe(true)
  })
})

describe('utcStamp', () => {
  it('formats yyyymmddThhmmZ in UTC', () => {
    expect(utcStamp(Date.UTC(2026, 10, 21, 5, 22, 59))).toBe('20261121T0522Z')
  })
})

describe('rule 1: main rtt-verify runs', () => {
  it('moves every file of each run to defect-verify with the same relative paths', () => {
    const p = plan({ [MAIN_RTT]: [f('BCIN-1/20261118T0101Z-claude/results.md', 5), f('BCIN-1/20261118T0101Z-claude/receipts/s.json', 7)] })
    const m = byId(p, 'main/BCIN-1/20261118T0101Z-claude')
    expect(m.from).toBe(`${MAIN_RTT}/BCIN-1/20261118T0101Z-claude`)
    expect(m.to).toBe(`${DEST}/BCIN-1/20261118T0101Z-claude`)
    expect(m.files.map(({ fromRel, toRel, size }) => [fromRel, toRel, size])).toEqual([
      ['receipts/s.json', 'receipts/s.json', 7],
      ['results.md', 'results.md', 5],
    ])
  })

  it('reports non-KEY folders and loose files as ignored', () => {
    const p = plan({ [MAIN_RTT]: [f('notes/x/a.md'), f('README.md'), f('BCIN-1/loose.md')] })
    expect(p.moves).toEqual([])
    expect(p.ignored.map((i) => i.path)).toEqual([`${MAIN_RTT}/BCIN-1/loose.md`, `${MAIN_RTT}/README.md`, `${MAIN_RTT}/notes`])
  })
})

describe('rule 2: today qa-runs folders', () => {
  const oldest = Date.UTC(2026, 10, 21, 4, 7, 30)
  const trees = {
    [`${QA}/BCVE-11754`]: [
      f('tc-01-login.png', 10, oldest + 60_000),
      f('results.md', 3, oldest),
      f('raw/tc-02.png', 4, oldest + 1),
    ],
    [`${QA}/20261121-grok`]: [f('x.md')],
    [`${QA}/BCVE-99999`]: [f('y.md')],
  }

  it('names the run folder after the oldest file mtime (UTC) with -claude', () => {
    expect(byId(plan(trees), 'qa-runs/BCVE-11754').to).toBe(`${DEST}/BCVE-11754/20261121T0407Z-claude`)
  })

  it('puts top-level tc-*.png into screenshots/ and keeps everything else', () => {
    const m = byId(plan(trees), 'qa-runs/BCVE-11754')
    expect(m.from).toBe(`${QA}/BCVE-11754`)
    expect(m.files.map((x) => [x.fromRel, x.toRel])).toEqual([
      ['raw/tc-02.png', 'raw/tc-02.png'],
      ['results.md', 'results.md'],
      ['tc-01-login.png', 'screenshots/tc-01-login.png'],
    ])
  })

  it('ignores date-named and unlisted key folders', () => {
    expect(plan(trees).moves.map((m) => m.id)).toEqual(['qa-runs/BCVE-11754'])
  })

  it('never lists qaRunsRoot itself for removal', () => {
    const p = plan(trees)
    expect(p.removeIfEmpty).toContain(`${QA}/BCVE-11754`)
    expect(p.removeIfEmpty).not.toContain(QA)
  })
})

describe('rule 3: worktree rtt-verify runs', () => {
  const qa = { [`${QA}/BCVE-11755`]: [f('results.md', 1, Date.UTC(2026, 10, 21, 3, 0))] }

  it('merges a listed key jira-bot evidence.json into the rule-2 run folder', () => {
    const p = plan({ ...qa, [WT_RTT]: [f('BCVE-11755/20261121T0522Z-jira-bot/receipts/evidence.json', 9)] })
    const m = byId(p, 'wt/wt1/BCVE-11755/20261121T0522Z-jira-bot')
    expect(m.from).toBe(`${WT_RTT}/BCVE-11755/20261121T0522Z-jira-bot`)
    expect(m.to).toBe(`${DEST}/BCVE-11755/20261121T0300Z-claude`)
    expect(m.files).toEqual([{ fromRel: 'receipts/evidence.json', toRel: 'receipts/evidence.json', size: 9, mtimeMs: expect.any(Number) }])
  })

  it('moves other worktree runs as-is', () => {
    const p = plan({ ...qa, [WT_RTT]: [f('BCIN-7/20261119T0000Z-claude/results.md'), f('BCIN-8/20261121T0522Z-jira-bot/receipts/evidence.json')] })
    expect(byId(p, 'wt/wt1/BCIN-7/20261119T0000Z-claude').to).toBe(`${DEST}/BCIN-7/20261119T0000Z-claude`)
    expect(byId(p, 'wt/wt1/BCIN-8/20261121T0522Z-jira-bot').to).toBe(`${DEST}/BCIN-8/20261121T0522Z-jira-bot`)
  })

  it('falls back to as-is when a listed key has no qa-runs folder', () => {
    const p = plan({ [WT_RTT]: [f('BCVE-11757/20261121T0522Z-jira-bot/receipts/evidence.json')] })
    expect(byId(p, 'wt/wt1/BCVE-11757/20261121T0522Z-jira-bot').to).toBe(`${DEST}/BCVE-11757/20261121T0522Z-jira-bot`)
  })
})

describe('rule 4: removeIfEmpty', () => {
  it('lists source dirs, KEY dirs and rtt-verify roots, deepest path first', () => {
    const p = plan({
      [MAIN_RTT]: [f('BCIN-1/r1/receipts/s.json')],
      [WT_RTT]: [f('BCIN-2/r2/a.md')],
    })
    expect(p.removeIfEmpty).toEqual([
      `${WT_RTT}/BCIN-2/r2`,
      `${WT_RTT}/BCIN-2`,
      WT_RTT,
      `${MAIN_RTT}/BCIN-1/r1/receipts`,
      `${MAIN_RTT}/BCIN-1/r1`,
      `${MAIN_RTT}/BCIN-1`,
      MAIN_RTT,
    ])
  })

  it('plans nothing for empty or missing trees', () => {
    expect(plan({})).toEqual({ mainRoot: MAIN, moves: [], removeIfEmpty: [], ignored: [] })
  })

  it('does not mutate the trees input', () => {
    const trees = Object.freeze({ [MAIN_RTT]: Object.freeze([Object.freeze(f('BCIN-1/r/a.md'))]) })
    expect(() => plan(trees)).not.toThrow()
  })
})
