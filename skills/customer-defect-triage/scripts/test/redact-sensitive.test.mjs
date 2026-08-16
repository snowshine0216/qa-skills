import { describe, expect, it, vi } from 'vitest'
import { redactRecord, redactText } from '../lib/redact-sensitive.mjs'
import { writeSourceRecord } from '../lib/source-store.mjs'

describe('redactText', () => {
  it.each([
    ['password: CustomerPass123', 'password: [REDACTED]', 'password'],
    ['password: "two word secret"', 'password: [REDACTED]', 'password'],
    ['Authorization: Bearer abc.def', 'Authorization: [REDACTED]', 'authorization'],
    ['https://host/path?token=secret', 'https://host/path?token=[REDACTED]', 'url-token'],
    ['token: synthetic-token', 'token: [REDACTED]', 'token'],
    ['api_key: synthetic-key', 'api_key: [REDACTED]', 'token'],
    ['X-API-Key: synthetic-key', 'X-API-Key: [REDACTED]', 'token'],
    ['client_secret = synthetic-value', 'client_secret = [REDACTED]', 'secret'],
    ['Cookie: session=synthetic-cookie', 'Cookie: [REDACTED]', 'cookie'],
    ['https://host/path?X-Amz-Signature=synthetic-signature', 'https://host/path?X-Amz-Signature=[REDACTED]', 'signed-url'],
    ['postgres://synthetic-user:synthetic-pass@db.test/app', 'postgres://[REDACTED]@db.test/app', 'connection-string'],
  ])('redacts %s without retaining the removed value', (input, expected, type) => {
    const result = redactText(input)
    expect(result.text).toBe(expected)
    expect(result.findings).toEqual([{ type }])
    expect(JSON.stringify(result.findings)).not.toContain('synthetic-value')
    expect(JSON.stringify(result.findings)).not.toContain('CustomerPass123')
  })
})

describe('redactRecord', () => {
  it('uses a recursive allowlist and quarantines residual unsafe paths without values', () => {
    const result = redactRecord({
      issueKey: 'BCDA-1',
      safe: { status: { id: '3', name: 'In Progress' } },
      customerName: 'Acme',
      modelReasoning: 'internal chain',
    }, { allowedPaths: ['issueKey', 'safe.status.id', 'safe.status.name'] })

    expect(result.record).toEqual({
      issueKey: 'BCDA-1', safe: { status: { id: '3', name: 'In Progress' } },
    })
    expect(result.findings).toEqual([
      { type: 'disallowed-field', path: '$.customerName' },
      { type: 'disallowed-field', path: '$.modelReasoning' },
    ])
    expect(result.quarantine).toEqual({ required: true, findingCount: 2 })
    expect(JSON.stringify(result)).not.toContain('Acme')
    expect(JSON.stringify(result)).not.toContain('internal chain')
  })
  it('recursively redacts strings and reports JSON paths without secret values', () => {
    const source = {
      issueKey: 'BCDA-1',
      fields: { descriptionText: 'password=synthetic-password' },
      comments: [{ bodyText: 'Authorization: Basic synthetic-credential' }],
    }

    const result = redactRecord(source)

    expect(result.record.fields.descriptionText).toBe('password=[REDACTED]')
    expect(result.record.comments[0].bodyText).toBe('Authorization: [REDACTED]')
    expect(result.findings).toEqual([
      { type: 'password', path: '$.fields.descriptionText' },
      { type: 'authorization', path: '$.comments[0].bodyText' },
    ])
    expect(JSON.stringify(result)).not.toContain('synthetic-password')
    expect(JSON.stringify(result)).not.toContain('synthetic-credential')
  })

  it('redacts values whose structured property names are sensitive', () => {
    const result = redactRecord({
      credentials: {
        password: 'two word secret',
        api_key: 'synthetic-key',
        client_secret: 'synthetic-client-secret',
        authorization: 'Basic synthetic-credential',
      },
    })

    expect(result.record.credentials).toEqual({
      password: '[REDACTED]',
      api_key: '[REDACTED]',
      client_secret: '[REDACTED]',
      authorization: '[REDACTED]',
    })
    expect(result.findings).toEqual([
      { type: 'password', path: '$.credentials.password' },
      { type: 'token', path: '$.credentials.api_key' },
      { type: 'secret', path: '$.credentials.client_secret' },
      { type: 'authorization', path: '$.credentials.authorization' },
    ])
    expect(JSON.stringify(result)).not.toContain('two word secret')
    expect(JSON.stringify(result)).not.toContain('synthetic-key')
    expect(JSON.stringify(result)).not.toContain('synthetic-client-secret')
    expect(JSON.stringify(result)).not.toContain('synthetic-credential')
  })
})

describe('writeSourceRecord', () => {
  it('writes only sanitized JSON through an atomic rename', async () => {
    const mkdir = vi.fn(async () => {})
    const writeFile = vi.fn(async () => {})
    const rename = vi.fn(async () => {})
    const source = {
      schemaVersion: 1,
      issueKey: 'BCDA-1',
      fields: { descriptionText: 'password: synthetic-password' },
    }

    const result = await writeSourceRecord('/safe/output', source, {
      mkdir, writeFile, rename, nonce: () => 'fixed',
    })

    expect(mkdir).toHaveBeenCalledWith('/safe/output', { recursive: true })
    expect(writeFile).toHaveBeenCalledTimes(1)
    expect(writeFile.mock.calls[0][0]).toBe('/safe/output/.BCDA-1.fixed.tmp')
    expect(writeFile.mock.calls[0][1]).not.toContain('synthetic-password')
    expect(rename).toHaveBeenCalledWith(
      '/safe/output/.BCDA-1.fixed.tmp', '/safe/output/BCDA-1.json'
    )
    expect(result.path).toBe('/safe/output/BCDA-1.json')
    expect(result.findings).toEqual([{ type: 'password', path: '$.fields.descriptionText' }])
  })

  it('rejects an issue key that could escape the output directory', async () => {
    await expect(writeSourceRecord('/safe/output', {
      schemaVersion: 1,
      issueKey: '../BCDA-1',
      fields: {},
    })).rejects.toThrow('Unsafe Jira issue key')
  })

  it('quarantines a v2 record with residual unsafe fields without publishing it', async () => {
    const writeFile = vi.fn(async () => {})
    const result = await writeSourceRecord('/safe/output', {
      schemaVersion: 'customer-defect-triage/source-record/v2', issueKey: 'BCDA-1',
      sourcePolicyVersion: 'customer-defect-source-v2', redactionProfileVersion: 'v2',
      sourceRevision: 'revision', fields: { summary: 'Acme incident' }, comments: [], changelog: [], checksum: 'a',
    }, { mkdir: vi.fn(async () => {}), writeFile, rename: vi.fn(async () => {}) })

    expect(writeFile).not.toHaveBeenCalled()
    expect(result).toMatchObject({ path: null, quarantine: { required: true } })
    expect(JSON.stringify(result)).not.toContain('Acme incident')
  })
})
