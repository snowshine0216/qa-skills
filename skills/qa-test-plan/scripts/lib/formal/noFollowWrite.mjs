// I/O: write a record file through one descriptor opened with O_NOFOLLOW, so a symlink planted where the record goes
// is refused (ELOOP) instead of followed. Truncates by default; append: true appends (runs.jsonl).
import { closeSync, constants, openSync, writeSync } from 'node:fs';

const { O_APPEND, O_CREAT, O_NOFOLLOW, O_TRUNC, O_WRONLY } = constants;

export function writeNoFollow(path, text, { append = false } = {}) {
  const fd = openSync(path, O_WRONLY | O_CREAT | O_NOFOLLOW | (append ? O_APPEND : O_TRUNC), 0o644);
  try {
    writeSync(fd, text);
  } finally {
    closeSync(fd);
  }
}
