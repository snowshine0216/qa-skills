const RULES = Object.freeze([
  {
    type: 'authorization',
    pattern: /authorization\s*:\s*[^\r\n]+/gi,
    replacement: () => 'Authorization: [REDACTED]',
  },
  {
    type: 'cookie',
    pattern: /((?:set-)?cookie\s*:\s*)[^\r\n]+/gi,
    replacement: (prefix) => `${prefix}[REDACTED]`,
  },
  {
    type: 'connection-string',
    pattern: /\b((?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis):\/\/)[^@\s/:]+:[^@\s]+@/gi,
    replacement: (scheme) => `${scheme}[REDACTED]@`,
  },
  {
    type: 'password',
    pattern: /(\bpassword\s*[:=]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^,;\r\n}\]]+)/gi,
    replacement: (prefix) => `${prefix}[REDACTED]`,
  },
  {
    type: 'url-token',
    pattern: /([?&](?:token|access_token|api[_-]?key)=)[^&#\s]+/gi,
    replacement: (prefix) => `${prefix}[REDACTED]`,
  },
  {
    type: 'signed-url',
    pattern: /([?&](?:x-amz-signature|signature|sig)=)[^&#\s]+/gi,
    replacement: (prefix) => `${prefix}[REDACTED]`,
  },
  {
    type: 'token',
    pattern: /(?<![?&])(\b(?:token|access[_-]?token|api[_-]?key|x-api-key)\s*[:=]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^,;\r\n}\]]+)/gi,
    replacement: (prefix) => `${prefix}[REDACTED]`,
  },
  {
    type: 'secret',
    pattern: /(\b(?:client[_-]?secret|api[_-]?secret|secret)\s*[:=]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^,;\r\n}\]]+)/gi,
    replacement: (prefix) => `${prefix}[REDACTED]`,
  },
])

const SENSITIVE_KEYS = Object.freeze([
  { pattern: /^authorization$/i, type: 'authorization' },
  { pattern: /^(?:set-)?cookie$/i, type: 'cookie' },
  { pattern: /^password$/i, type: 'password' },
  { pattern: /^(?:token|access[_-]?token|api[_-]?key|x-api-key)$/i, type: 'token' },
  { pattern: /^(?:client[_-]?secret|api[_-]?secret|secret)$/i, type: 'secret' },
])

const sensitiveKeyType = (key) =>
  SENSITIVE_KEYS.find(({ pattern }) => pattern.test(key))?.type ?? null

const applyRule = ({ text, findings }, rule) => {
  const matchCount = [...text.matchAll(rule.pattern)].length
  return {
    text: text.replace(rule.pattern, (...args) => rule.replacement(...args.slice(1, -2))),
    findings: [
      ...findings,
      ...Array.from({ length: matchCount }, () => ({ type: rule.type })),
    ],
  }
}

export const redactText = (input) =>
  RULES.reduce(applyRule, { text: String(input), findings: [] })

const redactValue = (value, path) => {
  if (typeof value === 'string') {
    const result = redactText(value)
    return {
      value: result.text,
      findings: result.findings.map((finding) => ({ ...finding, path })),
    }
  }
  if (Array.isArray(value)) {
    const results = value.map((item, index) => redactValue(item, `${path}[${index}]`))
    return {
      value: results.map((result) => result.value),
      findings: results.flatMap((result) => result.findings),
    }
  }
  if (value && typeof value === 'object') {
    const results = Object.entries(value).map(([key, item]) => {
      const itemPath = `${path}.${key}`
      const type = sensitiveKeyType(key)
      return [key, type
        ? { value: '[REDACTED]', findings: [{ type, path: itemPath }] }
        : redactValue(item, itemPath)]
    })
    return {
      value: Object.fromEntries(results.map(([key, result]) => [key, result.value])),
      findings: results.flatMap(([, result]) => result.findings),
    }
  }
  return { value, findings: [] }
}

const normalizedPath = (path) => path.replace(/\[\d+\]/g, '')

const allowedPath = (path, allowedPaths) => {
  const normalized = normalizedPath(path).replace(/^\$\./, '')
  return allowedPaths.some((allowed) =>
    normalized === allowed || normalized.startsWith(`${allowed}.`) || allowed.startsWith(`${normalized}.`))
}

const redactAllowlistedValue = (value, path, allowedPaths) => {
  if (Array.isArray(value)) {
    const results = value.map((item, index) => redactAllowlistedValue(item, `${path}[${index}]`, allowedPaths))
    return { value: results.map((result) => result.value), findings: results.flatMap((result) => result.findings) }
  }
  if (value && typeof value === 'object') {
    const results = Object.entries(value).map(([key, item]) => {
      const itemPath = `${path}.${key}`
      const result = allowedPath(itemPath, allowedPaths)
        ? redactAllowlistedValue(item, itemPath, allowedPaths)
        : { value: undefined, findings: [{ type: 'disallowed-field', path: itemPath }] }
      return [key, result]
    })
    return {
      value: Object.fromEntries(results.flatMap(([key, result]) => result.value === undefined ? [] : [[key, result.value]])),
      findings: results.flatMap(([, result]) => result.findings),
    }
  }
  return redactValue(value, path)
}

export const redactRecord = (record, options = {}) => {
  const result = options.allowedPaths
    ? redactAllowlistedValue(record, '$', options.allowedPaths)
    : redactValue(record, '$')
  const quarantine = result.findings.length > 0
    ? { required: true, findingCount: result.findings.length }
    : { required: false, findingCount: 0 }
  return { record: result.value, findings: result.findings, quarantine }
}
