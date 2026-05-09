/**
 * parseArgs — parse --key value pairs from an argv array.
 * @param {string[]} argv
 * @returns {Record<string, string>}
 */
export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      out[argv[i].slice(2)] = argv[i + 1];
      i++;
    }
  }
  return out;
}

/**
 * makeMustGet — create a mustGet helper bound to a script name prefix.
 * @param {string} name  Script name used in error messages (e.g. 'inject_pause')
 * @returns {(obj: Record<string,string>, key: string) => string}
 */
export function makeMustGet(name) {
  return function mustGet(obj, key) {
    if (!obj[key]) {
      console.error(`${name}: missing required --${key}`);
      process.exit(1);
    }
    return obj[key];
  };
}
