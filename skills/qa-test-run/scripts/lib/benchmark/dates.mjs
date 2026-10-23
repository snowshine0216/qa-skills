// Prototype timestamps without an offset belong to the owner's Asia/Shanghai zone.
export function timestamp(value, filePath = 'timestamp') {
  const raw = String(value).trim();
  const normalized = /^\d{8}-\d{4}$/.test(raw)
    ? raw.replace(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})$/, '$1-$2-$3T$4:$5')
    : raw.replace(' ', 'T');
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?$/i.exec(normalized);
  const zoned = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized) ? normalized : `${normalized}+08:00`;
  const result = Date.parse(zoned);
  const calendar = parts && new Date(`${parts[1]}-${parts[2]}-${parts[3]}T00:00:00Z`);
  if (!parts || !Number.isFinite(result) || calendar.getUTCDate() !== Number(parts[3]) || Number(parts[4]) > 23) {
    throw new Error(`${filePath}: invalid run timestamp: ${value}`);
  }
  return result;
}
