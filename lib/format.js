// Event times are entered and shown in Indian Standard Time.
const TZ = 'Asia/Kolkata';
const OFFSET = '+05:30';

export function fmt(d, tz = TZ) {
  if (!d) return '';
  return new Date(d).toLocaleString('en-IN', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' });
}

export function fmtDay(d, tz = TZ) {
  if (!d) return '';
  return new Date(d).toLocaleDateString('en-IN', { timeZone: tz, dateStyle: 'full' });
}

export function fmtTime(d, tz = TZ) {
  if (!d) return '';
  return new Date(d).toLocaleTimeString('en-IN', { timeZone: tz, timeStyle: 'short' });
}

// For <input type="datetime-local">
export function toInput(d) {
  if (!d) return '';
  return new Date(d).toLocaleString('sv-SE', { timeZone: TZ }).replace(' ', 'T').slice(0, 16);
}

export function fromInput(s) {
  if (!s) return null;
  const d = new Date(`${s}:00${OFFSET}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function slugify(s) {
  return String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
export const isUuid = (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s));
