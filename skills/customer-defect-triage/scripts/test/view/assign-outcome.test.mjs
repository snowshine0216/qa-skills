import { describe, expect, it } from 'vitest'
import { parseJsonText, postJson } from '../../../static/api.js'
import {
  applyAssignOutcome, classifyAssignResult, mutationAnnouncement,
} from '../../../static/assign-outcome.mjs'

describe('parseJsonText', () => {
  it('does not throw on empty or non-JSON bodies', () => {
    expect(parseJsonText('')).toEqual({ ok: false, body: null })
    expect(parseJsonText('   ')).toEqual({ ok: false, body: null })
    expect(parseJsonText('<html>nope</html>')).toEqual({ ok: false, body: null })
    expect(parseJsonText('{"ok":true}')).toEqual({ ok: true, body: { ok: true } })
  })
})

describe('classifyAssignResult', () => {
  it('treats 200/202 with an unreadable body as an unknown committed write', () => {
    for (const status of [200, 202]) {
      const outcome = classifyAssignResult({
        result: { response: { status }, body: null, parseOk: false },
        issueKey: 'BCDA-1',
      })
      expect(outcome).toMatchObject({ reload: true, tone: 'unknown' })
      expect(outcome.message).not.toMatch(/error/i)
    }
  })

  it('treats a transport miss with no response as unknown, not a local 500', () => {
    const outcome = classifyAssignResult({
      result: { response: null, body: null, parseOk: false, transport: true },
      issueKey: 'BCDA-1',
    })
    expect(outcome).toMatchObject({ reload: true, tone: 'unknown' })
    expect(outcome).not.toEqual(mutationAnnouncement(500, 'BCDA-1'))
  })

  it('keeps readable 200/202/409/500 tones', () => {
    expect(classifyAssignResult({
      result: { response: { status: 200 }, body: {}, parseOk: true },
      issueKey: 'BCDA-1',
    })).toMatchObject({ reload: true, tone: 'pending-confirm' })
    expect(classifyAssignResult({
      result: { response: { status: 202 }, body: {}, parseOk: true },
      issueKey: 'BCDA-1',
    })).toMatchObject({ reload: false, tone: 'reconciling' })
    expect(classifyAssignResult({
      result: { response: { status: 409 }, body: {}, parseOk: true },
      issueKey: 'BCDA-1',
    })).toMatchObject({ reload: false, tone: 'stale' })
    expect(classifyAssignResult({
      result: { response: { status: 500 }, body: { error: 'local' }, parseOk: true },
      issueKey: 'BCDA-1',
    })).toMatchObject({ reload: false, tone: 'error' })
  })
})

describe('applyAssignOutcome', () => {
  const body = {
    commandId: 'cmd-keep',
    recordedOperatorAccountId: 'op-1',
    operatorDirectoryVersion: 'dir-1',
  }

  it('keeps the commandId on unknown and error outcomes', () => {
    for (const outcome of [
      mutationAnnouncement('unknown', 'BCDA-1'),
      mutationAnnouncement(500, 'BCDA-1'),
      mutationAnnouncement(409, 'BCDA-1'),
    ]) {
      const drafts = []
      applyAssignOutcome({
        outcome,
        body,
        issueKey: 'BCDA-1',
        setDraft: (_key, patch) => { drafts.push(patch) },
        announce: () => {},
        writeOperator: () => {},
        operators: { version: 'dir-1', operators: [] },
        resolveOperator: () => null,
      })
      expect(drafts[0].commandId).toBe('cmd-keep')
    }
  })

  it('clears the draft commandId after a readable 200', () => {
    const drafts = []
    applyAssignOutcome({
      outcome: mutationAnnouncement(200, 'BCDA-1'),
      body,
      issueKey: 'BCDA-1',
      setDraft: (_key, patch) => { drafts.push(patch) },
      announce: () => {},
      writeOperator: () => {},
      operators: { version: 'dir-1', operators: [{ accountId: 'op-1', displayName: 'Pat' }] },
      resolveOperator: (value) => value,
    })
    expect(drafts[0]).toEqual({ commandId: null, error: null })
  })
})

describe('postJson', () => {
  it('returns a sent-unknown result when fetch throws before a response', async () => {
    const previous = globalThis.fetch
    globalThis.fetch = async () => {
      throw new TypeError('network')
    }
    try {
      const result = await postJson('/api/issues/BCDA-1/assign', { commandId: 'cmd-1' })
      expect(result).toMatchObject({ response: null, parseOk: false, transport: true })
    } finally {
      globalThis.fetch = previous
    }
  })

  it('does not throw when a 200 body is not JSON', async () => {
    const previous = globalThis.fetch
    globalThis.fetch = async () => new Response('thanks', { status: 200 })
    try {
      const result = await postJson('/api/issues/BCDA-1/assign', { commandId: 'cmd-1' })
      expect(result.response.status).toBe(200)
      expect(result.parseOk).toBe(false)
      expect(result.body).toBeNull()
    } finally {
      globalThis.fetch = previous
    }
  })
})
