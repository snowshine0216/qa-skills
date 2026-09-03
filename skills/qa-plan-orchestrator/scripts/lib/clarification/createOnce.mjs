import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export function writeCreateOnce(path, content) {
  mkdirSync(dirname(path), { recursive: true })
  try {
    writeFileSync(path, content, { flag: 'wx' })
    return { created: true }
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    return { created: false }
  }
}

export function writeJsonCreateOnce(path, value) {
  return writeCreateOnce(path, `${JSON.stringify(value, null, 2)}\n`)
}

export function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}
