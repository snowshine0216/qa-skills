const OPERATIONAL_GENERATION_READ_CODES = Object.freeze([
  'EACCES', 'EPERM', 'EIO', 'EMFILE', 'ENOSPC',
])

export function isOperationalGenerationReadError(error) {
  return OPERATIONAL_GENERATION_READ_CODES.includes(error?.code)
}
