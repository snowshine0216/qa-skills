// Integration tests for the Claude Code transcript locator against real temp folders.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { isSafeSessionId, locateSession, projectsDirOf, readLines } from '../sessionFiles.mjs'

let tmp
let projects
beforeEach(() => {
  tmp = realpathSync(mkdtempSync(join(tmpdir(), 'rt-sessionfiles-')))
  projects = join(tmp, 'projects')
  mkdirSync(projects)
})
afterEach(() => rmSync(tmp, { recursive: true, force: true }))

const write = (path, text) => {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, text)
}
const subagentsDir = () => join(projects, '-repo', 'sess-1', 'subagents')
const mainLog = () => join(projects, '-repo', 'sess-1.jsonl')

describe('locateSession', () => {
  it('finds the main transcript and each subagent with agentType and model from its meta.json', () => {
    write(mainLog(), '{}\n')
    write(join(subagentsDir(), 'agent-a1.jsonl'), '{}\n')
    write(join(subagentsDir(), 'agent-a1.meta.json'), JSON.stringify({ agentType: 'automation-review-judge', model: 'claude-sonnet-5-5', extra: 1 }))
    write(join(subagentsDir(), 'agent-b2.jsonl'), '{}\n')
    write(join(subagentsDir(), 'notes.txt'), 'ignored')
    const res = locateSession({ projectsDir: projects, sessionId: 'sess-1' })
    expect(res).toEqual({
      projDir: join(projects, '-repo'),
      mainLog: mainLog(),
      subagents: [
        { id: 'a1', transcript: join(subagentsDir(), 'agent-a1.jsonl'), agentType: 'automation-review-judge', model: 'claude-sonnet-5-5' },
        { id: 'b2', transcript: join(subagentsDir(), 'agent-b2.jsonl'), agentType: null, model: null },
      ],
    })
  })

  it('an unreadable or malformed meta.json gives agentType null, never an error', () => {
    write(mainLog(), '{}\n')
    write(join(subagentsDir(), 'agent-c3.jsonl'), '{}\n')
    write(join(subagentsDir(), 'agent-c3.meta.json'), '{not json')
    write(join(subagentsDir(), 'agent-d4.jsonl'), '{}\n')
    write(join(subagentsDir(), 'agent-d4.meta.json'), JSON.stringify({ agentType: 42 }))
    write(join(subagentsDir(), 'agent-e5.jsonl'), '{}\n')
    mkdirSync(join(subagentsDir(), 'agent-e5.meta.json'))
    const subs = locateSession({ projectsDir: projects, sessionId: 'sess-1' }).subagents
    expect(subs.map((s) => [s.id, s.agentType, s.model])).toEqual([['c3', null, null], ['d4', null, null], ['e5', null, null]])
  })

  it('a session without a subagents folder has no subagents', () => {
    write(mainLog(), '{}\n')
    expect(locateSession({ projectsDir: projects, sessionId: 'sess-1' }).subagents).toEqual([])
  })

  it('no transcript for the session, or no projects dir, is null', () => {
    expect(locateSession({ projectsDir: projects, sessionId: 'sess-1' })).toBeNull()
    expect(locateSession({ projectsDir: join(tmp, 'nope'), sessionId: 'sess-1' })).toBeNull()
  })

  it('an unsafe session id is never used as a path', () => {
    write(join(projects, 'x.jsonl'), '{}\n')
    expect(locateSession({ projectsDir: join(projects, 'sub'), sessionId: '../x' })).toBeNull()
    expect(isSafeSessionId('../x')).toBe(false)
    expect(isSafeSessionId(undefined)).toBe(false)
    expect(isSafeSessionId('sess-1.a_b')).toBe(true)
  })
})

describe('projectsDirOf and readLines', () => {
  it('uses CLAUDE_PROJECTS_DIR, else ~/.claude/projects', () => {
    expect(projectsDirOf({ CLAUDE_PROJECTS_DIR: '/p' })).toBe('/p')
    expect(projectsDirOf({})).toBe(join(homedir(), '.claude', 'projects'))
  })

  it('reads a file as lines', () => {
    write(join(tmp, 'f.jsonl'), 'a\nb\n')
    expect(readLines(join(tmp, 'f.jsonl'))).toEqual(['a', 'b', ''])
  })
})
