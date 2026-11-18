// Failure signature: sha8 of the normalized first failure message. Pure.
import { sha8 } from '../../../../../../lib/qa-review/index.mjs'

export const normalizeMessage = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replace(/\d/g, '#')
    .replace(/["'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

export const signatureOf = (text) => sha8(normalizeMessage(text))
