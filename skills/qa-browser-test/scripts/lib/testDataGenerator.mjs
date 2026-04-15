// I/O + Pure: test data file operations for qa-browser-test prerequisites.
//
// Pure functions: canAutoGenerate, buildTextFileContent, buildCsvContent
// I/O functions: writeTestDataFile, generateStandaloneFiles, copyExistingFiles

import { copyFile, mkdir, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const AUTO_GENERATE_EXTENSIONS = new Set(['.txt', '.csv'])

// Pure: check if a prerequisite's file type can be auto-generated
export function canAutoGenerate(prereq) {
  return AUTO_GENERATE_EXTENSIONS.has(prereq.file_extension)
}

// Pure: build newline-separated text content
export function buildTextFileContent(spec) {
  const count = spec.valueCount || 10
  const lines = []
  for (let i = 1; i <= count; i += 1) {
    lines.push(`value_${i}`)
  }
  return lines.join('\n') + '\n'
}

// Pure: build CSV content with header and data rows
export function buildCsvContent(spec) {
  const rows = spec.rowCount || 10
  const cols = spec.columnCount || 1
  const headers = []
  for (let c = 1; c <= cols; c += 1) {
    headers.push(`col_${c}`)
  }
  const lines = [headers.join(',')]
  for (let r = 1; r <= rows; r += 1) {
    const cells = []
    for (let c = 1; c <= cols; c += 1) {
      cells.push(`val_r${r}_c${c}`)
    }
    lines.push(cells.join(','))
  }
  return lines.join('\n') + '\n'
}

// I/O: validate file name against path traversal, then write file
export async function writeTestDataFile(outputDir, fileName, content) {
  const resolvedPath = resolve(outputDir, fileName)
  const resolvedDir = resolve(outputDir)
  if (!resolvedPath.startsWith(resolvedDir + '/') && resolvedPath !== resolvedDir) {
    throw new Error(`path traversal detected: ${fileName}`)
  }
  await mkdir(outputDir, { recursive: true })
  const { writeFile } = await import('node:fs/promises')
  await writeFile(resolvedPath, content, 'utf8')
}

// I/O: copy files from source to target directory.
// Returns { copied: string[], failed: string[] }.
// Does not throw on individual file failure (logs and continues).
export async function copyExistingFiles(sourceDir, targetDir, fileNames) {
  const copied = []
  const failed = []

  if (fileNames.length === 0) return { copied, failed }

  // Check source directory exists
  let sourceFiles
  try {
    sourceFiles = new Set(await readdir(sourceDir))
  } catch {
    // Source dir does not exist, all files fail
    return { copied: [], failed: [...fileNames] }
  }

  await mkdir(targetDir, { recursive: true })

  for (const fileName of fileNames) {
    try {
      // Path traversal guard
      const resolvedTarget = resolve(targetDir, fileName)
      if (!resolvedTarget.startsWith(resolve(targetDir) + '/')) {
        failed.push(fileName)
        continue
      }

      if (!sourceFiles.has(fileName)) {
        failed.push(fileName)
        continue
      }

      const src = join(sourceDir, fileName)
      const dst = join(targetDir, fileName)
      await copyFile(src, dst)
      copied.push(fileName)
    } catch {
      failed.push(fileName)
    }
  }

  return { copied, failed }
}

// I/O: generate standalone test data files for auto-generable prerequisites.
// Returns { generated: string[], skipped: string[] }.
export async function generateStandaloneFiles(prerequisites, outputDir) {
  const generated = []
  const skipped = []

  for (const prereq of prerequisites) {
    // Skip already-ready or non-auto-generable
    if (prereq.ready || !canAutoGenerate(prereq)) {
      skipped.push(prereq.object_name)
      continue
    }

    try {
      let content
      if (prereq.file_extension === '.txt') {
        content = buildTextFileContent({ valueCount: 10 })
      } else if (prereq.file_extension === '.csv') {
        content = buildCsvContent({ rowCount: 10, columnCount: 1 })
      } else {
        skipped.push(prereq.object_name)
        continue
      }

      await writeTestDataFile(outputDir, prereq.object_name, content)
      generated.push(prereq.object_name)
    } catch {
      skipped.push(prereq.object_name)
    }
  }

  return { generated, skipped }
}
