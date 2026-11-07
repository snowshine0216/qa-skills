// A feature folder is a Jira key, optionally followed by a lowercase platform slug:
// `BCIN-1140` or `BCIN-1140-web`. Both hold a plan whose header Jira is the base key.
// The slug starts with a letter, so a numeric tail (`BCIN-1140-2`) is never a slug.
export const JIRA_KEY = '[A-Z][A-Z0-9_]*-\\d+';
const SLUG = '[a-z][a-z0-9]*(?:-[a-z0-9]+)*';

// The anchored pattern source for a feature folder name; group 1 is the base Jira key.
export function featureFolderPattern(keyPattern = JIRA_KEY) {
  return `^(${keyPattern})(?:-${SLUG})?$`;
}

// Returns the base Jira key of a feature folder name, or null when the name is not one.
export function featureFolderKey(folder, keyPattern = JIRA_KEY) {
  if (typeof folder !== 'string') return null;
  return new RegExp(featureFolderPattern(keyPattern)).exec(folder)?.[1] ?? null;
}
