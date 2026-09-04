import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import {
  classifyFailureLayer,
  assertRuntimeEvidenceFiles,
  redactRuntimeEvidence,
  validateFailureLayerInput,
  validateRuntimeEvidence as rawValidateRuntimeEvidence,
} from '../../lib/diagnosis/runtime-evidence.mjs'

const action = { id: 'run-1', startedAt: 100, completedAt: 200 }
const network = [{ actionId: 'run-1', timestamp: 150, method: 'POST', url: '/api/run', status: 200, body: '{"ok":true}' }]
const consoleEvents = [{ actionId: 'run-1', timestamp: 160, level: 'error', message: 'render failed', source: null, stack: null }]
const INSPECT_MD = fileURLToPath(new URL('../../../references/inspect.md', import.meta.url))
const validateRuntimeEvidence = (value) => rawValidateRuntimeEvidence({
  networkArtifact: 'analysis/network/captures.json', consoleArtifact: 'analysis/console/events.json', ...value,
})

function installDocumentedCaptureHook(page) {
  const guide = readFileSync(INSPECT_MD, 'utf8')
  const [, body] = guide.match(/--raw run-code 'async page => \{([\s\S]*?)\n\}' > "\$HOOK_RAW"/) ?? []
  if (!body) throw new Error('capture hook was not found in inspect.md')
  return new Function(`return async page => {${body}\n}`)()(page)
}

describe('runtime evidence', () => {
  it('documents an action-correlated dual-stream capture with durable redaction', () => {
    const guide = readFileSync(INSPECT_MD, 'utf8')
    expect(guide).toContain('runtime-action.json')
    expect(guide).toMatch(/console[\s\S]{0,500}stack/i)
    expect(guide).toContain('CAPTURE_RAW')
    expect(guide).toContain('actionId')
    expect(guide).toMatch(/query|form|Bearer/i)
  })

  it('requires hooks before a correlated action and both evidence streams', () => {
    expect(validateRuntimeEvidence({
      hooksInstalledAt: 90, action, network, consoleEvents,
    })).toEqual({ valid: true, errors: [] })
    expect(validateRuntimeEvidence({
      hooksInstalledAt: 120, action, network, consoleEvents,
    }).errors).toContain('runtime hooks must be installed before the replayed action')
  })

  it('records a response-acquisition rejection before allowing the action capture to settle', async () => {
    const handlers = new Map()
    const page = {
      on: (event, handler) => handlers.set(event, handler),
    }
    await installDocumentedCaptureHook(page)
    page.__cdaAction = { id: 'response-rejection', startedAt: Date.now() }
    const request = {
      url: () => '/api/dossiers/123',
      method: () => 'POST',
      postData: () => null,
      response: () => Promise.reject(new Error('response unavailable')),
    }

    handlers.get('request')(request)
    handlers.get('console')({
      type: () => 'error', text: () => 'replay failed', location: () => ({ url: 'app.js' }),
    })
    await handlers.get('requestfinished')(request)

    const responseFailure = page.__cdaCaptures.find((row) => row.actionId === 'response-rejection')
    expect(responseFailure?.failure).toContain('response unavailable')
    expect(page.__cdaActionInFlight).toBe(0)
    expect(page.__cdaCaptures).toHaveLength(1)
    expect(page.__cdaConsole).toHaveLength(1)
    expect(page.__cdaCaptures.length > 0 && page.__cdaConsole.length > 0 && page.__cdaActionInFlight === 0).toBe(true)
  })

  it('reuses persistent listeners while resetting capture state for a repeated same-session action', async () => {
    const handlers = new Map()
    let registrations = 0
    const page = {
      on: (event, handler) => { registrations += 1; handlers.set(event, handler) },
    }
    const initial = await installDocumentedCaptureHook(page)
    page.__cdaCaptures.push({ actionId: 'old-action' })
    page.__cdaConsole.push({ actionId: 'old-action' })
    page.__cdaAction = { id: 'old-action', startedAt: Date.now() }
    page.__cdaActionInFlight = 2
    page.__cdaLastActionNetworkAt = Date.now()

    const repeated = await installDocumentedCaptureHook(page)

    expect(repeated).toMatchObject({ hooked: false, hooksInstalledAt: initial.hooksInstalledAt })
    expect(registrations).toBe(4)
    expect(page.__cdaCaptures).toEqual([])
    expect(page.__cdaConsole).toEqual([])
    expect(page.__cdaActionInFlight).toBe(0)
    expect(page.__cdaAction).toBeUndefined()
    const interCommandRequest = {
      url: () => '/api/dossiers/inter-command', method: () => 'GET', postData: () => null,
      response: async () => ({ status: () => 200, text: async () => '{"old":true}' }),
    }
    handlers.get('request')(interCommandRequest)
    page.__cdaAction = { id: 'new-action', startedAt: Date.now() }
    await handlers.get('requestfinished')(interCommandRequest)
    expect(page.__cdaActionInFlight).toBe(0)
    const request = {
      url: () => '/api/dossiers/456', method: () => 'GET', postData: () => null,
      response: async () => ({ status: () => 200, text: async () => '{"ok":true}' }),
    }
    handlers.get('request')(request)
    await handlers.get('requestfinished')(request)

    expect(page.__cdaCaptures).toEqual([expect.objectContaining({ actionId: 'new-action', status: 200 })])
  })

  it('rejects a non-canonical runtime-evidence schema', () => {
    expect(rawValidateRuntimeEvidence({
      hooksInstalledAt: Number.NaN, action: { id: 'run-1', startedAt: 200, completedAt: 100 },
      network, consoleEvents,
    }).valid).toBe(false)
  })

  it('requires every public action, network, and console field', () => {
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action: { startedAt: 100, completedAt: 200 }, network, consoleEvents }).valid).toBe(false)
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action, network: [{ actionId: 'run-1', timestamp: 150 }], consoleEvents }).valid).toBe(false)
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action, network, consoleEvents: [{ actionId: 'run-1', timestamp: 160 }]}).valid).toBe(false)
  })

  it.each([
    { method: '', url: '/api/run', status: 200 },
    { method: 'POST', url: '', status: 200 },
    { method: 'POST', url: '/api/run', status: 99 },
  ])('rejects invalid network row contract %o', (row) => {
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action, network: [{ actionId: 'run-1', timestamp: 150, ...row }], consoleEvents }).valid).toBe(false)
  })

  it.each([
    { level: 'log', message: 'x' },
    { level: 'error', message: '' },
  ])('rejects invalid console row contract %o', (row) => {
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action, network, consoleEvents: [{ ...consoleEvents[0], ...row }]}).valid).toBe(false)
  })

  it('rejects missing, symlinked, and mismatched runtime artifacts', () => {
    const root = mkdtempSync(join(tmpdir(), 'cda-runtime-'))
    const dir = join(root, 'analysis/network'); mkdirSync(dir, { recursive: true })
    const runtime = { hooksInstalledAt: 90, action, network, consoleEvents, networkArtifact: 'analysis/network/captures.json', consoleArtifact: 'analysis/console/events.json' }
    expect(() => assertRuntimeEvidenceFiles({ runRoot: root, runtime })).toThrow()
    writeFileSync(join(dir, 'captures.json'), JSON.stringify(network))
    mkdirSync(join(root, 'analysis/console'), { recursive: true })
    symlinkSync(join(dir, 'captures.json'), join(root, 'analysis/console/events.json'))
    expect(() => assertRuntimeEvidenceFiles({ runRoot: root, runtime })).toThrow()
    writeFileSync(join(root, 'analysis/console/events.json'), JSON.stringify([{ ...consoleEvents[0], message: 'different' }]))
    expect(() => assertRuntimeEvidenceFiles({ runRoot: root, runtime })).toThrow(/does not match/)
  })

  it('accepts semantically equal JSON artifact streams with reordered keys', () => {
    const root = mkdtempSync(join(tmpdir(), 'cda-runtime-'))
    mkdirSync(join(root, 'analysis/network'), { recursive: true })
    mkdirSync(join(root, 'analysis/console'), { recursive: true })
    const runtime = { hooksInstalledAt: 90, action, network, consoleEvents, networkArtifact: 'analysis/network/captures.json', consoleArtifact: 'analysis/console/events.json' }
    writeFileSync(join(root, runtime.networkArtifact), JSON.stringify(network.map(({ actionId, timestamp, method, url, status, body }) => ({ status, body, url, method, timestamp, actionId }))))
    writeFileSync(join(root, runtime.consoleArtifact), JSON.stringify(consoleEvents.map(({ actionId, timestamp, level, message, source, stack }) => ({ stack, source, message, level, timestamp, actionId }))))
    expect(() => assertRuntimeEvidenceFiles({ runRoot: root, runtime })).not.toThrow()
  })

  it('executes the embedded Python sanitizer and writes no raw secret to durable outputs', () => {
    const guide = readFileSync(INSPECT_MD, 'utf8')
    const [, python] = guide.match(/python3 - .*?<<'PY'\n([\s\S]*?)\nPY/) ?? []
    expect(python).toBeTruthy()
    const root = mkdtempSync(join(tmpdir(), 'cda-python-'))
    const capture = join(root, 'capture.json'); const hooks = join(root, 'hooks.json')
    const net = join(root, 'network.json'); const console = join(root, 'console.json')
    const actionPath = join(root, 'action.json'); const runtimePath = join(root, 'runtime.json'); const script = join(root, 'sanitize.py')
    const escapedJsonSecret = JSON.stringify({ password: 'abc"SUPERSECRET', safe: 'ok' })
    const malformedJsonSecret = JSON.stringify({ password: 'abc"LEAK', safe: 'ok' }).slice(0, -1)
    const compoundJsonSecrets = ['accesstoken', 'mytoken', 'sessiontoken', 'userpassword', 'clientcredential']
      .map((key) => JSON.stringify({ [key]: 'compound-secret', safe: 'ok' }))
    const fallbackSecrets = [
      'password="abc\\"LEAK"&safe=ok',
      `)]}',\n${escapedJsonSecret}`,
      `payload=${escapedJsonSecret}`,
      'Bearer [REDACTED] then mytoken=SUPERSECRET',
      'user[password]=SUPERSECRET',
      '?access%5Ftoken=SUPERSECRET',
      '(password=LEAK_PAREN)',
      'https://host/#access_token=LEAK_FRAGMENT',
      'meta|client_secret=LEAK_PIPE',
      '%42earer%20SUPERSECRET',
      '?password.value=SUPERSECRET',
      'https://user:SUPERSECRET@host/api/dossiers/1',
      String.raw`payload={"pass\u0077ord":"SUPERSECRET"}`,
      'https%3A%2F%2Fuser%3ASUPERSECRET%40host%2Fapi',
      'ｐａｓｓｗｏｒｄ＝SUPERSECRET',
      'paſſword=SUPERSECRET',
      'https://user:a8Q%2Fz9@host/api/dossiers/1',
      'https://:a8Qz9@host/api/dossiers/1',
      '%EF%BD%90%EF%BD%81%EF%BD%93%EF%BD%93%EF%BD%97%EF%BD%8F%EF%BD%92%EF%BD%84=a8Qz9',
      'password%3DLEAK_BAD%ZZ',
      '%ZZpassword%3DLEAK_BAD_PREFIX',
      '?%70assword=a8Qz9&bad=%ZZ',
      '?%70assword=a8Qz9&bad=%FF',
    ]
    writeFileSync(script, python)
    const secrets = [
      'password=very-secret-value words here',
      'pass=very-secret-value&safe=diagnostic',
      'pwd=very-secret-value&safe=diagnostic',
      'sessionid=very-secret-value&safe=diagnostic',
      'apiKey=very-secret-value&safe=diagnostic',
      'accessToken=very-secret-value&safe=diagnostic',
      'clientSecret=very-secret-value&safe=diagnostic',
      'Authorization: Bearer [REDACTED]',
      'request Bearer [REDACTED] diagnostic suffix',
      'Bearer [REDACTED] but token=live-secret',
      'Bearer [REDACTED] then Bearer live-secret',
      escapedJsonSecret,
      malformedJsonSecret,
      ...compoundJsonSecrets,
      ...fallbackSecrets,
    ]
    const networkRows = secrets.map((postData) => ({ ...network[0], postData }))
    writeFileSync(capture, JSON.stringify({ settled: true, timedOut: false, inFlight: 0, quietFor: 750, action, network: networkRows, consoleEvents }))
    writeFileSync(hooks, JSON.stringify({ hooksInstalledAt: 90 }))
    execFileSync('python3', [script, capture, hooks, net, console, actionPath, runtimePath], { timeout: SMALL_BINARY_TIMEOUT_MS })
    const durableNetwork = JSON.parse(readFileSync(net, 'utf8'))
    const durableRuntime = JSON.parse(readFileSync(runtimePath, 'utf8'))
    expect(durableNetwork).toHaveLength(secrets.length)
    for (const path of [net, console, actionPath, runtimePath]) {
      expect(readFileSync(path, 'utf8')).not.toMatch(/very-secret-value|live-secret|abc|SUPERSECRET|LEAK|compound-secret|a8Qz9/)
    }
    expect(durableNetwork[secrets.indexOf('request Bearer [REDACTED] diagnostic suffix')].postData).toContain('diagnostic suffix')
    for (const [index, secret] of secrets.entries()) {
      if (secret.includes('safe=diagnostic')) expect(durableNetwork[index].postData).toBe('<REDACTED: sensitive payload>')
    }
    expect(JSON.parse(durableNetwork[secrets.indexOf(escapedJsonSecret)].postData)).toMatchObject({ safe: 'ok', password: '[REDACTED]' })
    expect(durableRuntime.network).toEqual(durableNetwork)
    const structuredNetwork = [{
      ...network[0],
      headers: { 'ａｕｔｈｏｒｉｚａｔｉｏｎ': 'SUPERSECRET' },
      body: JSON.stringify({ 'ｐａｓｓｗｏｒｄ': 'SUPERSECRET', nested: [{ 'paſſword': 'LEAK' }], safe: 'ok' }),
    }]
    writeFileSync(capture, JSON.stringify({ settled: true, timedOut: false, inFlight: 0, quietFor: 750, action, network: structuredNetwork, consoleEvents }))
    execFileSync('python3', [script, capture, hooks, net, console, actionPath, runtimePath], { timeout: SMALL_BINARY_TIMEOUT_MS })
    for (const path of [net, runtimePath]) expect(readFileSync(path, 'utf8')).not.toMatch(/SUPERSECRET|LEAK/)
    const durable = JSON.parse(readFileSync(net, 'utf8'))[0]
    expect(durable.headers['ａｕｔｈｏｒｉｚａｔｉｏｎ']).toBe('[REDACTED]')
    expect(JSON.parse(durable.body)).toMatchObject({ 'ｐａｓｓｗｏｒｄ': '[REDACTED]', nested: [{ 'paſſword': '[REDACTED]' }], safe: 'ok' })
  })

  it('embedded Python fails closed for a timed-out in-flight action', () => {
    const [, python] = readFileSync(INSPECT_MD, 'utf8').match(/python3 - .*?<<'PY'\n([\s\S]*?)\nPY/) ?? []
    const root = mkdtempSync(join(tmpdir(), 'cda-timeout-'))
    const paths = ['capture.json', 'hooks.json', 'network.json', 'console.json', 'action.json', 'runtime.json', 'sanitize.py'].map((name) => join(root, name))
    const [capture, hooks, net, console, actionPath, runtimePath, script] = paths
    writeFileSync(capture, JSON.stringify({ settled: false, timedOut: true, inFlight: 1, quietFor: 0, action, network, consoleEvents }))
    writeFileSync(hooks, JSON.stringify({ hooksInstalledAt: 90 })); writeFileSync(script, python)
    expect(() => execFileSync('python3', [script, capture, hooks, net, console, actionPath, runtimePath], { timeout: SMALL_BINARY_TIMEOUT_MS })).toThrow()
    expect(() => readFileSync(runtimePath, 'utf8')).toThrow()
  })

  it('requires every retained row to correlate to the complete action window', () => {
    expect(validateRuntimeEvidence({
      hooksInstalledAt: 90, action,
      network: [...network, { ...network[0], actionId: 'other' }], consoleEvents,
    }).errors).toContain('every network row must correlate to the replayed action')
    expect(validateRuntimeEvidence({
      hooksInstalledAt: 90, action, network,
      consoleEvents: [...consoleEvents, { ...consoleEvents[0], timestamp: 201 }],
    }).errors).toContain('every console row must correlate to the replayed action')
  })

  it('rejects empty or uncorrelated streams', () => {
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action, network: [], consoleEvents }).valid).toBe(false)
    expect(validateRuntimeEvidence({
      hooksInstalledAt: 90,
      action,
      network: [{ ...network[0], actionId: 'other' }],
      consoleEvents,
    }).errors).toContain('every network row must correlate to the replayed action')
  })

  it('redaction violations cannot pass', () => {
    expect(validateRuntimeEvidence({
      hooksInstalledAt: 90,
      action,
      network: [{ ...network[0], postData: 'token=not-redacted' }],
      consoleEvents,
    }).errors).toContain('runtime evidence contains an unredacted sensitive value')
  })

  it.each([
    { headers: { Authorization: 'Bearer secret-value' } },
    { headers: { cookie: 'session=secret-value' } },
    { url: 'https://host/api?token=secret-value&safe=yes' },
    { postData: 'password=secret-value&name=Jane' },
    { body: '{"nested":{"secret":"secret-value"}}' },
  ])('redacts sensitive keys and nested URL, form, and JSON strings', (unsafeNetwork) => {
    const redacted = redactRuntimeEvidence({ network: [{ ...network[0], ...unsafeNetwork }], consoleEvents })
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action, ...redacted })).toEqual({ valid: true, errors: [] })
    expect(JSON.stringify(redacted)).not.toContain('secret-value')
  })

  it('structurally redacts escaped JSON secrets while preserving safe fields and rejects raw or malformed variants', () => {
    const escaped = JSON.stringify({
      password: 'abc"SUPERSECRET', safe: 'ok', nested: [{ token: 'nested-secret' }],
    })
    const redacted = redactRuntimeEvidence({ network: [{ ...network[0], body: escaped }], consoleEvents })

    expect(JSON.stringify(redacted)).not.toMatch(/abc|SUPERSECRET|nested-secret/)
    expect(JSON.parse(redacted.network[0].body)).toEqual({
      password: '[REDACTED]', safe: 'ok', nested: [{ token: '[REDACTED]' }],
    })
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action, network: [{ ...network[0], body: escaped }], consoleEvents }).valid).toBe(false)
    expect(validateRuntimeEvidence({
      hooksInstalledAt: 90, action,
      network: [{ ...network[0], body: escaped.slice(0, -2) }], consoleEvents,
    }).valid).toBe(false)
  })

  it.each(['accesstoken', 'mytoken', 'sessiontoken', 'userpassword', 'clientcredential'])('redacts lowercase compound JSON key %s without losing safe evidence', (key) => {
    const body = JSON.stringify({ [key]: 'compound-secret', safe: 'ok' })
    const redacted = redactRuntimeEvidence({ network: [{ ...network[0], body }], consoleEvents })

    expect(JSON.parse(redacted.network[0].body)).toEqual({ [key]: '[REDACTED]', safe: 'ok' })
    expect(JSON.stringify(redacted)).not.toContain('compound-secret')
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action, network: [{ ...network[0], body }], consoleEvents }).valid).toBe(false)
  })

  it('normalizes structured object and parsed JSON keys before redaction and validation', () => {
    const direct = {
      headers: { 'ａｕｔｈｏｒｉｚａｔｉｏｎ': 'SUPERSECRET' },
      nested: [{ 'paſſword': 'LEAK' }],
    }
    const body = JSON.stringify({ 'ｐａｓｓｗｏｒｄ': 'SUPERSECRET', nested: [{ 'paſſword': 'LEAK' }], safe: 'ok' })
    const raw = { network: [{ ...network[0], ...direct, body }], consoleEvents }
    const redacted = redactRuntimeEvidence(raw)

    expect(redacted.network[0].headers['ａｕｔｈｏｒｉｚａｔｉｏｎ']).toBe('[REDACTED]')
    expect(redacted.network[0].nested[0]['paſſword']).toBe('[REDACTED]')
    expect(JSON.parse(redacted.network[0].body)).toMatchObject({ 'ｐａｓｓｗｏｒｄ': '[REDACTED]', nested: [{ 'paſſword': '[REDACTED]' }], safe: 'ok' })
    expect(JSON.stringify(redacted)).not.toMatch(/SUPERSECRET|LEAK/)
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action, ...raw }).valid).toBe(false)
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action, ...redacted })).toEqual({ valid: true, errors: [] })
  })

  it('replaces malformed JSON-shaped payloads before validation or durable output', () => {
    const malformed = JSON.stringify({ password: 'abc"LEAK', safe: 'ok' }).slice(0, -1)
    const redacted = redactRuntimeEvidence({ network: [{ ...network[0], body: malformed }], consoleEvents })

    expect(redacted.network[0].body).toBe('<REDACTED: sensitive payload>')
    expect(JSON.stringify(redacted)).not.toContain('LEAK')
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action, ...redacted })).toEqual({ valid: true, errors: [] })
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action, network: [{ ...network[0], body: malformed }], consoleEvents }).valid).toBe(false)
  })

  it.each([
    'password="abc\\"LEAK"&safe=ok',
    `)]}',\n${JSON.stringify({ password: 'abc"LEAK', safe: 'ok' })}`,
    `payload=${JSON.stringify({ password: 'abc"LEAK', safe: 'ok' })}`,
    'Bearer [REDACTED] then mytoken=SUPERSECRET',
    'user[password]=SUPERSECRET',
    '?access%5Ftoken=SUPERSECRET',
    '(password=LEAK_PAREN)',
    'https://host/#access_token=LEAK_FRAGMENT',
    'meta|client_secret=LEAK_PIPE',
    '%42earer%20SUPERSECRET',
    '?password.value=SUPERSECRET',
    'https://user:SUPERSECRET@host/api/dossiers/1',
    String.raw`payload={"pass\u0077ord":"SUPERSECRET"}`,
    'https%3A%2F%2Fuser%3ASUPERSECRET%40host%2Fapi',
    'ｐａｓｓｗｏｒｄ＝SUPERSECRET',
    'paſſword=SUPERSECRET',
    'https://user:a8Q%2Fz9@host/api/dossiers/1',
    'https://:a8Qz9@host/api/dossiers/1',
    '%EF%BD%90%EF%BD%81%EF%BD%93%EF%BD%93%EF%BD%97%EF%BD%8F%EF%BD%92%EF%BD%84=a8Qz9',
    'password%3DLEAK_BAD%ZZ',
    '%ZZpassword%3DLEAK_BAD_PREFIX',
    '?%70assword=a8Qz9&bad=%ZZ',
    '?%70assword=a8Qz9&bad=%FF',
  ])('replaces unsafe non-JSON fallback payload %j wholesale and rejects its raw form', (payload) => {
    const redacted = redactRuntimeEvidence({ network: [{ ...network[0], postData: payload }], consoleEvents })

    expect(redacted.network[0].postData).toBe('<REDACTED: sensitive payload>')
    expect(JSON.stringify(redacted)).not.toMatch(/LEAK|SUPERSECRET|a8Qz9/)
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action, ...redacted })).toEqual({ valid: true, errors: [] })
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action, network: [{ ...network[0], postData: payload }], consoleEvents }).valid).toBe(false)
  })

  it('does not throw on malformed percent encoding and fails closed when a sensitive assignment remains visible', () => {
    const payload = '%E0%A4%A?password=LEAK'
    expect(() => redactRuntimeEvidence({ network: [{ ...network[0], postData: payload }], consoleEvents })).not.toThrow()
    const redacted = redactRuntimeEvidence({ network: [{ ...network[0], postData: payload }], consoleEvents })

    expect(redacted.network[0].postData).toBe('<REDACTED: sensitive payload>')
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action, network: [{ ...network[0], postData: payload }], consoleEvents }).valid).toBe(false)
  })

  it.each([
    { postData: 'pass=alias-secret&safe=diagnostic' },
    { postData: 'pwd=alias-secret&safe=diagnostic' },
    { postData: 'sessionid=alias-secret&safe=diagnostic' },
    { headers: { apiKey: 'alias-secret' } },
    { headers: { accessToken: 'alias-secret' } },
    { headers: { clientSecret: 'alias-secret' } },
  ])('replaces non-JSON secret aliases and camelCase keys with a whole-payload sentinel: %o', (unsafeNetwork) => {
    const redacted = redactRuntimeEvidence({ network: [{ ...network[0], ...unsafeNetwork }], consoleEvents })
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action, ...redacted })).toEqual({ valid: true, errors: [] })
    expect(JSON.stringify(redacted)).not.toContain('alias-secret')
    if (unsafeNetwork.postData) expect(redacted.network[0].postData).toBe('<REDACTED: sensitive payload>')
  })

  it('fails closed for an unsafe bearer value that was not redacted', () => {
    expect(validateRuntimeEvidence({
      hooksInstalledAt: 90,
      action,
      network: [{ ...network[0], headers: { Authorization: 'Bearer secret-value' } }],
      consoleEvents,
    }).valid).toBe(false)
  })

  it.each([
    { headers: { 'Set-Cookie': 'sid=secret-value' } },
    { headers: { 'X-Auth-Token': 'secret-value' } },
    { headers: { 'x-api-key': 'secret-value' } },
    { postData: 'access_token=secret-value&client_secret=secret-value' },
    { body: '{"cookies":"secret-value","passwords":"secret-value"}' },
  ])('recognizes compound and common sensitive names: %o', (unsafeNetwork) => {
    const redacted = redactRuntimeEvidence({ network: [{ ...network[0], ...unsafeNetwork }], consoleEvents })
    expect(validateRuntimeEvidence({ hooksInstalledAt: 90, action, ...redacted }).valid).toBe(true)
    expect(JSON.stringify(redacted)).not.toContain('secret-value')
  })

  it('accepts a sanitized Bearer sentinel', () => {
    expect(validateRuntimeEvidence({
      hooksInstalledAt: 90, action,
      network: [{ ...network[0], headers: { Authorization: 'Bearer [REDACTED]' } }], consoleEvents,
    }).valid).toBe(true)
  })

  it('redacts a whitespace-bearing Bearer value without retaining a suffix', () => {
    const redacted = redactRuntimeEvidence({
      network: [{ ...network[0], postData: 'Authorization: Bearer secret value remainder' }], consoleEvents,
    })
    expect(JSON.stringify(redacted)).not.toMatch(/secret|remainder/)
  })

  it('preserves diagnostic text following a redacted Bearer sentinel', () => {
    const value = 'request with Bearer [REDACTED] failed in renderer'
    const redacted = redactRuntimeEvidence({ network: [{ ...network[0], postData: value }], consoleEvents })
    expect(redacted.network[0].postData).toBe(value)
  })

  it.each([
    'Bearer [REDACTED] but token=live-secret',
    'Bearer [REDACTED] then Bearer live-secret',
  ])('redacts a later compound secret after a Bearer sentinel', (value) => {
    const redacted = redactRuntimeEvidence({ network: [{ ...network[0], postData: value }], consoleEvents })
    expect(redacted.network[0].postData).not.toContain('live-secret')
    expect(redacted.network[0].postData).toBe('<REDACTED: sensitive payload>')
  })

  it('redacts a whitespace-bearing auth form value without retaining its tail', () => {
    const redacted = redactRuntimeEvidence({
      network: [{ ...network[0], postData: 'auth=Bearer live secret tail' }], consoleEvents,
    })
    expect(redacted.network[0].postData).toBe('<REDACTED: sensitive payload>')
  })

  it('redacts a multi-word password value without retaining its tail', () => {
    const redacted = redactRuntimeEvidence({ network: [{ ...network[0], postData: 'password=one two three' }], consoleEvents })
    expect(redacted.network[0].postData).toBe('<REDACTED: sensitive payload>')
  })

  it('documents private temporary raw files, cleanup, settlement, and evidence assembly', () => {
    const guide = readFileSync(INSPECT_MD, 'utf8')
    expect(guide).toMatch(/mktemp|TMPDIR/)
    expect(guide).toMatch(/chmod 600/)
    expect(guide).toMatch(/trap.*rm/i)
    expect(guide).toMatch(/settle|settlement/i)
    expect(guide).toContain('hooksInstalledAt')
    expect(guide).toContain('runtime-evidence.json')
    expect(guide).toMatch(/actionId[\s\S]{0,300}request/i)
    expect(guide).toMatch(/quiet|debounce/i)
    expect(guide).toContain('settled')
    expect(guide).toContain('timedOut')
    expect(guide).toContain('page.__cdaRequestActions.set')
    expect(guide).toMatch(/bound\.actionId !== page\.__cdaAction\?\.id/) 
    expect(guide).toMatch(/filter\(\(row\) => row\.actionId === actionId\)/)
  })
})

describe('failure-layer input validation', () => {
  it('rejects non-boolean, null evidence, and contradictory layer inputs', () => {
    expect(validateFailureLayerInput({ serverContractSatisfied: 'yes' }).valid).toBe(false)
    expect(validateFailureLayerInput({ clientFailureEvidence: null }).valid).toBe(false)
    expect(validateFailureLayerInput({ serverContractSatisfied: true, serverContractViolated: true }).valid).toBe(false)
    expect(classifyFailureLayer({ serverContractSatisfied: 'yes' })).toBe('unresolved')
  })
})

describe('failure-layer classification', () => {
  it('classifies client failure only with satisfied server contract and client evidence', () => {
    expect(classifyFailureLayer({
      serverContractSatisfied: true,
      clientFailureEvidence: ['console/render.txt'],
      discriminatingEvidence: ['analysis/client-control.md'],
    })).toBe('frontend-client')
  })

  it('classifies server failure only with supported contract violation and discriminating evidence', () => {
    expect(classifyFailureLayer({
      serverContractViolated: true,
      serverFailureEvidence: ['analysis/response.json'],
      discriminatingEvidence: ['analysis/server-control.md'],
    })).toBe('backend-server')
  })

  it('keeps lone console exceptions and HTTP failures unresolved', () => {
    expect(classifyFailureLayer({ clientFailureEvidence: ['console/error.txt'] })).toBe('unresolved')
    expect(classifyFailureLayer({ serverFailureEvidence: ['network/500.json'] })).toBe('unresolved')
  })

  it('requires load-bearing evidence on both layers for a cross-layer finding', () => {
    expect(classifyFailureLayer({
      crossLayerEvidence: ['analysis/client-server-control.md'],
      clientFailureEvidence: ['console/error.txt'],
      serverFailureEvidence: ['network/response.json'],
      discriminatingEvidence: ['analysis/client-server-control.md'],
    })).toBe('cross-layer')
  })
})
