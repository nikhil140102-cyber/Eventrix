import crypto from 'node:crypto';
import { db } from './db.js';

// ID documents are stored encrypted (AES-256-GCM) inside the database. The key comes from DOCUMENTS_KEY,
// or from AUTH_SECRET if that is not set. Not a 'use server' file: nothing here is callable from the browser.

export const MAX_DOC_BYTES = 4 * 1024 * 1024; // hosts like Vercel refuse request bodies above about 4.5 MB
export const DOC_TYPES = [
  ['aadhaar', 'Aadhaar'],
  ['pan', 'PAN'],
  ['passport', 'Passport'],
  ['other', 'Other ID'],
];
export const DOC_LABEL = Object.fromEntries(DOC_TYPES);

function key() {
  const secret = process.env.DOCUMENTS_KEY || process.env.AUTH_SECRET || 'dev-only-secret-change-me-before-production';
  return crypto.createHash('sha256').update(`avacast-documents:${secret}`).digest();
}

export function seal(buffer) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(buffer), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]);
}

export function unseal(blob) {
  const b = Buffer.from(blob);
  const d = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]);
}

// Only PDF, JPEG and PNG are accepted, judged by the file's first bytes and not by its name.
export function sniff(buf) {
  if (buf.length > 4 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' };
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.length > 7 && buf[0] === 0x89 && buf.subarray(1, 4).toString('latin1') === 'PNG') return { mime: 'image/png', ext: 'png' };
  return null;
}

// Deletes documents past their retention date. Returns how many were removed.
export async function purgeExpiredDocuments() {
  const rows = await db.rows('delete from guest_documents where delete_after < now() returning id');
  return rows.length;
}
