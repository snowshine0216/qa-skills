const FORBIDDEN_KEY = /body|description|display|email|text/i

export const bodyFree = (value) => !value || typeof value !== 'object'
  ? true
  : Array.isArray(value)
    ? value.every(bodyFree)
    : Object.entries(value).every(([key, item]) => !FORBIDDEN_KEY.test(key) && bodyFree(item))

export const requireBodyFree = (value) => {
  if (!bodyFree(value)) throw new Error('Persisted research objects must be body-free')
  return value
}
