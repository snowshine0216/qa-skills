import { createHash } from 'node:crypto';
import { copyFile, mkdir, readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';

async function walk(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const nested = await Promise.all(entries.map(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return entry.isFile() ? [path] : [];
  }));
  return nested.flat();
}

/** Map of feature-relative path -> sha256 for every regular file under `dir` (empty when absent). */
export async function digestFiles(dir) {
  const files = await walk(dir);
  const pairs = await Promise.all(files.map(async file => {
    const digest = createHash('sha256').update(await readFile(file)).digest('hex');
    return [relative(dir, file), digest];
  }));
  return new Map(pairs);
}

/** Copy the listed feature-relative paths from `fromDir` to `toDir`, creating folders as needed. */
export async function copyFiles({ fromDir, toDir, paths }) {
  for (const path of paths) {
    const target = join(toDir, path);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(join(fromDir, path), target);
  }
}
