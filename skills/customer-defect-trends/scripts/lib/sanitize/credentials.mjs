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

export const redactCredentials = (input) =>
  RULES.reduce(applyRule, { text: String(input), findings: [] })
