import { digestValue } from '../evidence/codec.mjs'

export function normalizeIdentity(input) {
  const id = 'checkin-' + digestValue({ concernId: input?.concernRef?.id ?? null })
  if (input?.id !== undefined && input.id !== id) throw new Error('INVALID_CHECKIN')
  return { ...input, id }
}
