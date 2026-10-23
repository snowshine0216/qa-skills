import { lstat } from 'node:fs/promises';
import { planError } from '../errors.mjs';

export async function assertSafeMutexStorage(path) {
  // SQLite may write these companions while opening or recovering the mutex.
  for (const suffix of ['', '-journal', '-wal', '-shm']) {
    await assertSafeFile(path + suffix);
  }
}

async function assertSafeFile(path) {
  const stat = await lstat(path).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (stat && (!stat.isFile() || stat.nlink !== 1)) {
    throw planError(path, 'unsafe writeback mutex storage; expected a single-link regular file');
  }
}
