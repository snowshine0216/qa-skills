// Objects the run opened (from Library editor and consumption URLs) and which of them lie outside the run folder. Pure.
const HEX = '[0-9A-Fa-f]{32}';
const OBJECT_URL = new RegExp(`/app/(?:config/${HEX}/)?${HEX}/(${HEX})(?=[/?#]|$)`);

const unique = ids => [...new Set(ids)];

export function objectIdsFromUrls(urls) {
  const ids = urls.map(url => OBJECT_URL.exec(url ?? '')?.[1]).filter(Boolean);
  return unique(ids.map(id => id.toUpperCase()));
}

export function touchedOutside({ touched, runFolderIds }) {
  const inside = new Set(runFolderIds.map(id => id.toUpperCase()));
  return unique(touched.map(id => id.toUpperCase())).filter(id => !inside.has(id));
}
