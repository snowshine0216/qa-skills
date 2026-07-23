// Unit tests for the defect-recall benchmark fixture sanitizer:
// redact (lib/redaction.mjs) -> typed stable placeholders -> secret-scan gate ->
// sha256 of sanitized bytes. Pure; never mutates its input. Also asserts every
// COMMITTED fixture file under benchmarks/defect-recall/fixtures/ passes the scan.
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import { sanitizeFixture, scanForSecrets } from '../../../benchmarks/defect-recall/sanitizeFixture.mjs'
import { FIXTURE_ROOT } from '../../../benchmarks/defect-recall/lib/corpus.mjs'

describe('typed stable placeholders', () => {
  it('assigns typed placeholders numbered by first appearance, stable per value', () => {
    const input = 'host tec-l-1183620 then tec-l-9999999 then tec-l-1183620 again'
    const { sanitized } = sanitizeFixture(input)
    expect(sanitized).toBe('host <HOST_1> then <HOST_2> then <HOST_1> again')
  })

  it('covers GUIDs, object IDs, tokens, credentials, and private URLs', () => {
    const guid = '0f6a1a3c-9d2e-4b7f-8a10-3c5d7e9f1b2d'
    const oid = 'A1B2C3D4E5F60718293A4B5C6D7E8F90'
    const input = [
      `guid ${guid}`,
      `object ${oid}`,
      'jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig-part_here',
      'passwd: hunter2secret',
      'url http://10.23.33.67:8025/inbox',
    ].join('\n')
    const { sanitized, secretFindings } = sanitizeFixture(input)
    expect(sanitized).toContain('guid <GUID_1>')
    expect(sanitized).toContain('object <OBJECT_ID_1>')
    expect(sanitized).toContain('jwt <TOKEN_1>')
    expect(sanitized).toContain('passwd: <CREDENTIAL_1>')
    expect(sanitized).toContain('url <PRIVATE_URL_1>')
    expect(sanitized).not.toContain(guid)
    expect(sanitized).not.toContain(oid)
    expect(secretFindings).toEqual([])
  })

  it('reuses a caller-supplied redaction map for cross-file stability without mutating it', () => {
    const first = sanitizeFixture('reach tec-l-1183620 now')
    expect(first.sanitized).toBe('reach <HOST_1> now')
    const mapBefore = { ...first.redactions }
    const second = sanitizeFixture('later tec-l-7777777 vs tec-l-1183620', first.redactions)
    expect(second.sanitized).toBe('later <HOST_2> vs <HOST_1>')
    expect(first.redactions).toEqual(mapBefore)
    expect(second.redactions).not.toBe(first.redactions)
  })
})

describe('composition with lib/redaction and the secret-scan gate', () => {
  it('applies redactEvidence first, and redacted output produces no scan findings', () => {
    const { sanitized, secretFindings } = sanitizeFixture(
      'header authorization: Bearer abc.def.ghi on host.labs.microstrategy.com',
    )
    expect(sanitized).toContain('[REDACTED]')
    expect(sanitized).not.toContain('abc.def.ghi')
    expect(sanitized).not.toContain('host.labs.microstrategy.com')
    expect(secretFindings).toEqual([])
  })

  it('reports residual secret patterns the earlier stages did not neutralize', () => {
    const { secretFindings } = sanitizeFixture('cookie value JSESSIONID=ABC123DEF is left raw')
    expect(secretFindings.length).toBeGreaterThan(0)
    expect(secretFindings.map(({ pattern }) => pattern)).toContain('containsSecret')
    for (const finding of secretFindings) {
      expect(JSON.stringify(finding)).not.toContain('ABC123DEF')
    }
  })
})

describe('immutability and hashing', () => {
  it('never mutates a structured input and sanitizes nested strings', () => {
    const input = Object.freeze({
      env: Object.freeze({ host: 'box tec-l-1183620', note: 'plain' }),
      list: Object.freeze(['ip 10.23.39.175']),
    })
    const { sanitized } = sanitizeFixture(input)
    expect(input.env.host).toBe('box tec-l-1183620')
    expect(sanitized.env.host).toBe('box <HOST_1>')
    expect(sanitized.list[0]).not.toContain('10.23.39.175')
    expect(sanitized).not.toBe(input)
  })

  it('returns the sha256 of the exact sanitized bytes', () => {
    const { sanitized, sha256 } = sanitizeFixture('stable text, nothing secret')
    expect(sanitized).toBe('stable text, nothing secret')
    expect(sha256).toBe(createHash('sha256').update(sanitized, 'utf8').digest('hex'))
    expect(sanitizeFixture('stable text, nothing secret').sha256).toBe(sha256)
  })
})

async function listFilesRecursive(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const nested = await Promise.all(entries.map((entry) => {
    const path = join(dir, entry.name)
    return entry.isDirectory() ? listFilesRecursive(path) : Promise.resolve([path])
  }))
  return nested.flat()
}

describe('committed fixtures are sanitized', () => {
  it('every file under fixtures/ passes the secret scan with zero findings', async () => {
    const files = await listFilesRecursive(FIXTURE_ROOT)
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      const text = await readFile(file, 'utf8')
      expect({ file, findings: scanForSecrets(text) }).toEqual({ file, findings: [] })
    }
  })
})
