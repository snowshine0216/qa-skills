// Shared refusal and shape helpers for the ai-qa/v1 results block validators.
export class InvalidBlock extends Error {}
export const refuse = reason => { throw new InvalidBlock(reason) }
export const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
export const isText = value => typeof value === 'string' && value.trim() !== ''
export const TC_ID = /^[A-Za-z0-9_.-]{3,64}$/
export const isTcId = value => typeof value === 'string' && TC_ID.test(value)
export const isRelativePath = value => isText(value) && !/^(?:[/\\~]|[A-Za-z]:)/.test(value)
export const hasOnlyKeys = (value, allowed) => Object.keys(value).every(key => allowed.includes(key))
export const hasExactKeys = (value, keys) => isObject(value) &&
  Object.keys(value).sort().join('|') === [...keys].sort().join('|')
// Copies only the keys that are present, so an absent optional field stays absent.
export const presentFields = (value, keys) =>
  Object.fromEntries(keys.filter(key => value[key] !== undefined).map(key => [key, value[key]]))
