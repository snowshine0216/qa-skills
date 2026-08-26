export function nextAfterAuthor(author = {}) {
  if (author.spawn) {
    return { action: 'spawn', manifestPath: author.spawn.manifestPath }
  }
  if (author.fail) {
    return { action: 'fail', stderr: String(author.fail.stderr ?? '') }
  }
  if (author.task?.stages?.author?.status !== 'completed') {
    return { action: 'fail', stderr: 'author is not complete' }
  }
  return { action: 'continue' }
}
