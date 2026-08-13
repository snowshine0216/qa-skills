import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { hashText } from './paths.mjs'

export const loadJson = async (runtime, path, label = 'Document') => {
  const value = await runtime.readJson(path)
  if (value == null) throw new Error(`${label} not found: ${path}`)
  return value
}

export const loadText = async (runtime, path, label = 'Document') => {
  const value = await runtime.readText(path)
  if (value == null) throw new Error(`${label} not found: ${path}`)
  return value
}

export const loadJsonl = async (runtime, path, label = 'Ledger') => {
  const text = await loadText(runtime, path, label)
  return text.trim() ? text.trim().split('\n').map((line) => JSON.parse(line)) : []
}

export const writeJson = async (path, value) => {
  await mkdir(dirname(path), { recursive: true })
  const bytes = `${JSON.stringify(value, null, 2)}\n`
  await writeFile(path, bytes)
  return { path, bytes }
}

export const writeMarkdown = async (path, markdown) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, markdown.endsWith('\n') ? markdown : `${markdown}\n`)
  return path
}

export const hashFile = async (runtime, path) => hashText(await loadText(runtime, path))
