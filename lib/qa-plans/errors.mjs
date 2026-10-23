export function planError(filePath, problem) {
  return Object.assign(new Error(`${filePath}: ${problem}`), { filePath, problem });
}
