// The fixed Stage 8 policy for long-lived, non-product error signatures.
const rule = (value) => Object.freeze(value)

export const C3_LIFETIME_ALLOWLIST = Object.freeze([
  rule({ urlPattern: 'mstr-vi-react-10' }),
  rule({ messagePattern: 'mstr-vi-react-10[78]' }),
  rule({ urlPattern: '?type=55' }),
  rule({ urlPattern: 'gstatic.com' }),
  rule({ urlPattern: 'huaban.com' }),
  rule({ urlPattern: 'chinacloudapi.cn' }),
  rule({ urlPattern: 'i.pinimg.com' }),
  rule({ urlPattern: 'telemetry' }),
  rule({ urlPattern: '/api/auth/identityToken' }),
  rule({ urlPattern: '/api/folders/preDefined' }),
  rule({ urlPattern: 'ptm.gif' }),
  rule({ urlPattern: '/api/documents/', messagePattern: 'ERR_ABORTED' }),
])
