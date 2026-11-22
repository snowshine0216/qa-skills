// Integration tests for the Claude Code transcript locator against real temp folders.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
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

  it('refuses a symlinked transcript with TRANSCRIPT_SYMLINK instead of following it', () => {
    write(join(tmp, 'elsewhere.jsonl'), 'secret\n')
    symlinkSync(join(tmp, 'elsewhere.jsonl'), join(tmp, 'link.jsonl'))
    expect(() => readLines(join(tmp, 'link.jsonl'))).toThrow(expect.objectContaining({ code: 'TRANSCRIPT_SYMLINK' }))
  })

  it('refuses a transcript over the size cap with TRANSCRIPT_TOO_LARGE', () => {
    write(join(tmp, 'big.jsonl'), 'x'.repeat(100))
    expect(() => readLines(join(tmp, 'big.jsonl'), { maxBytes: 99 })).toThrow(expect.objectContaining({ code: 'TRANSCRIPT_TOO_LARGE' }))
    expect(readLines(join(tmp, 'big.jsonl'), { maxBytes: 100 })).toHaveLength(1)
  })
})

describe('locateSession and symlinks', () => {
  it('locates a symlinked main transcript, so its read reports TRANSCRIPT_SYMLINK rather than no transcript', () => {
    write(join(tmp, 'real.jsonl'), '{}\n')
    mkdirSync(join(projects, '-repo'))
    symlinkSync(join(tmp, 'real.jsonl'), mainLog())
    expect(locateSession({ projectsDir: projects, sessionId: 'sess-1' })).toMatchObject({ mainLog: mainLog() })
  })

  it('never follows a symlinked project folder or subagents folder', () => {
    write(join(tmp, 'other', 'sess-1.jsonl'), '{}\n')
    symlinkSync(join(tmp, 'other'), join(projects, '-linked'))
    expect(locateSession({ projectsDir: projects, sessionId: 'sess-1' })).toBeNull()
    write(mainLog(), '{}\n')
    write(join(tmp, 'subs', 'agent-a1.jsonl'), '{}\n')
    mkdirSync(join(projects, '-repo', 'sess-1'))
    symlinkSync(join(tmp, 'subs'), subagentsDir())
    expect(locateSession({ projectsDir: projects, sessionId: 'sess-1' }).subagents).toEqual([])
  })
})
