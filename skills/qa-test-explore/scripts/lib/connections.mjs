// Which of the shared exploration account's connections are ours to close. Pure.
// The account is shared with people, so only connections created inside one of our own login windows qualify.
const toMs = value => (typeof value === 'number' ? value : Date.parse(value ?? ''));

const sameUser = (connection, user) =>
  String(connection.username ?? connection.userName ?? '').toLowerCase() === user.toLowerCase();

function widened(windows, slackMs) {
  return windows
    .map(({ start, end }) => ({ start: toMs(start) - slackMs, end: toMs(end) + slackMs }))
    .filter(({ start, end }) => Number.isFinite(start) && Number.isFinite(end));
}

function insideOne(connection, spans) {
  const created = toMs(connection.dateConnectionCreated);
  if (!Number.isFinite(created)) return false;
  return spans.some(({ start, end }) => created >= start && created <= end);
}

export function ourConnections({ connections, user, windows, slackMs = 5000 }) {
  if (!user) return { close: [], kept: 0 };
  const mine = connections.filter(connection => sameUser(connection, user));
  const spans = widened(windows, slackMs);
  const close = mine.filter(connection => insideOne(connection, spans)).map(connection => connection.id);
  return { close, kept: mine.length - close.length };
}
