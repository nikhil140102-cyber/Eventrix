'use server';

import { redirect } from 'next/navigation';
import { db } from '@/lib/db.js';
import { guard, str, url } from '@/lib/guard.js';
import { requireUser } from '@/lib/auth.js';
import { can } from '@/lib/permissions.js';
import { audit } from '@/lib/audit.js';
import { isUuid } from '@/lib/format.js';
import { eventFeatures } from '@/lib/features.js';
import { getSetting } from '@/lib/settings.js';
import { DOC_LABEL, MAX_DOC_BYTES, purgeExpiredDocuments, seal, sniff } from '@/lib/docstore.js';
import { backTo, eventById } from '@/lib/eventtools.js';

// Every export here is callable from the browser, so each one checks its own permission.

/* ---------- The guest uploads and removes their own document ---------- */

export async function uploadDocument(formData) {
  const user = await requireUser();
  const e = await eventById(str(formData, 'event_id'));
  const back = (p) => url(`/portal/${e.slug}`, p);
  const reg = await db.one(`select id, status from registrations where event_id = $1 and user_id = $2`, [e.id, user.id]);
  if (!reg || !['confirmed', 'attended'].includes(reg.status) || !(await can(user.id, 'portal.view', e.id))) redirect('/forbidden');
  if (!(await eventFeatures(e.id)).has('documents')) redirect('/forbidden');

  const type = str(formData, 'doc_type');
  if (!DOC_LABEL[type]) redirect(back({ error: 'Please choose which document you are uploading.' }));
  if (formData.get('consent') !== 'on') redirect(back({ error: 'Please tick the box to agree that we may keep this document for the hotel check-in.' }));
  const file = formData.get('file');
  if (!file || typeof file === 'string' || !file.size) redirect(back({ error: 'Please choose a file to upload.' }));
  if (file.size > MAX_DOC_BYTES) redirect(back({ error: 'That file is too large. The limit is 4 MB.' }));
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = sniff(buf);
  if (!kind) redirect(back({ error: 'Please upload a PDF, JPG or PNG file.' }));

  const days = Math.max(1, Number(await getSetting('document_retention_days')) || 30);
  const base = e.ends_at || e.starts_at || new Date();
  const deleteAfter = new Date(new Date(base).getTime() + days * 86400 * 1000);
  const safeName = String(file.name || `document.${kind.ext}`).replace(/[^\w.\- ]+/g, '_').slice(0, 80);
  await db.query(
    `insert into guest_documents (event_id, registration_id, user_id, doc_type, file_name, mime, size, blob, consented_at, delete_after)
     values ($1,$2,$3,$4,$5,$6,$7,$8,now(),$9::timestamptz)
     on conflict (registration_id, doc_type) do update set
       file_name = excluded.file_name, mime = excluded.mime, size = excluded.size, blob = excluded.blob,
       status = 'uploaded', note = '', consented_at = now(), uploaded_at = now(), delete_after = excluded.delete_after,
       reviewed_by = null, reviewed_at = null`,
    [e.id, reg.id, user.id, type, safeName, kind.mime, buf.length, seal(buf), deleteAfter.toISOString()]
  );
  await audit(db, user.id, 'document.uploaded', 'event', e.id, { type });
  redirect(back({ notice: `${DOC_LABEL[type]} uploaded. The team will check it before your hotel check-in.` }));
}

export async function deleteMyDocument(formData) {
  const user = await requireUser();
  const id = str(formData, 'id');
  const d = isUuid(id) ? await db.one('select d.id, d.status, d.event_id, e.slug from guest_documents d join events e on e.id = d.event_id where d.id = $1 and d.user_id = $2', [id, user.id]) : null;
  if (!d) redirect('/forbidden');
  if (d.status === 'verified') redirect(url(`/portal/${d.slug}`, { error: 'A verified document cannot be removed here. Ask the team if you need it deleted.' }));
  await db.query('delete from guest_documents where id = $1', [d.id]);
  await audit(db, user.id, 'document.deleted', 'event', d.event_id, { by: 'guest' });
  redirect(url(`/portal/${d.slug}`, { notice: 'Your document was deleted.' }));
}

/* ---------- The team reviews (document.review) ---------- */

export async function reviewDocument(formData) {
  const e = await eventById(str(formData, 'event_id'));
  const actor = await guard('document.review', e.id);
  const id = str(formData, 'id');
  const decision = str(formData, 'decision');
  const d = isUuid(id) ? await db.one('select id from guest_documents where id = $1 and event_id = $2', [id, e.id]) : null;
  const back = (p) => backTo(e, formData, p, 'documents');
  if (!d || !['verify', 'reject', 'delete'].includes(decision)) redirect(back({ error: 'Document not found.' }));
  if (decision === 'delete') {
    await db.query('delete from guest_documents where id = $1', [d.id]);
    await audit(db, actor.id, 'document.deleted', 'event', e.id, { by: 'team' });
    redirect(back({ notice: 'Document deleted.' }));
  }
  await db.query(
    `update guest_documents set status = $2, note = $3, reviewed_by = $4, reviewed_at = now() where id = $1`,
    [d.id, decision === 'verify' ? 'verified' : 'rejected', str(formData, 'note'), actor.id]
  );
  await audit(db, actor.id, decision === 'verify' ? 'document.verified' : 'document.rejected', 'event', e.id);
  redirect(back({ notice: decision === 'verify' ? 'Marked as verified.' : 'Marked as rejected. The guest sees the note and can upload again.' }));
}

// The last column of the Documents tab: mark every document of one guest as checked (or undo it).
export async function setGuestChecked(formData) {
  const e = await eventById(str(formData, 'event_id'));
  const actor = await guard('document.review', e.id);
  const back = (p) => backTo(e, formData, p, 'documents');
  const rid = str(formData, 'registration_id');
  const reg = isUuid(rid) ? await db.one('select id from registrations where id = $1 and event_id = $2', [rid, e.id]) : null;
  if (!reg) redirect(back({ error: 'Guest not found.' }));
  const on = str(formData, 'checked') === '1';
  if (on) {
    await db.query(`update guest_documents set status = 'verified', reviewed_by = $2, reviewed_at = now() where registration_id = $1 and event_id = $3`, [reg.id, actor.id, e.id]);
  } else {
    await db.query(`update guest_documents set status = 'uploaded', reviewed_by = null, reviewed_at = null where registration_id = $1 and event_id = $2`, [reg.id, e.id]);
  }
  await audit(db, actor.id, on ? 'document.verified' : 'document.unchecked', 'event', e.id);
  redirect(back({ notice: on ? 'Marked as checked.' : 'Check removed.' }));
}

// The team uploads a document for a confirmed guest (for example one they sent on WhatsApp), for the hotel pre-check-in.
export async function uploadDocumentForGuest(formData) {
  const e = await eventById(str(formData, 'event_id'));
  const actor = await guard('document.review', e.id);
  const back = (p) => backTo(e, formData, p, 'documents');
  if (!(await eventFeatures(e.id)).has('documents')) redirect('/forbidden');
  const rid = str(formData, 'registration_id');
  const reg = isUuid(rid) ? await db.one(`select id, user_id, status from registrations where id = $1 and event_id = $2`, [rid, e.id]) : null;
  if (!reg || !['confirmed', 'attended'].includes(reg.status)) redirect(back({ error: 'Only confirmed guests can have documents uploaded.' }));
  const type = str(formData, 'doc_type');
  if (!DOC_LABEL[type]) redirect(back({ error: 'Please choose which document you are uploading.' }));
  if (formData.get('consent') !== 'on') redirect(back({ error: 'Please tick the box to confirm the guest agreed that we keep this document for the hotel check-in.' }));
  const file = formData.get('file');
  if (!file || typeof file === 'string' || !file.size) redirect(back({ error: 'Please choose a file to upload.' }));
  if (file.size > MAX_DOC_BYTES) redirect(back({ error: 'That file is too large. The limit is 4 MB.' }));
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = sniff(buf);
  if (!kind) redirect(back({ error: 'Please upload a PDF, JPG or PNG file.' }));
  const days = Math.max(1, Number(await getSetting('document_retention_days')) || 30);
  const base = e.ends_at || e.starts_at || new Date();
  const deleteAfter = new Date(new Date(base).getTime() + days * 86400 * 1000);
  const safeName = String(file.name || `document.${kind.ext}`).replace(/[^\w.\- ]+/g, '_').slice(0, 80);
  const verified = formData.get('verified') === 'on';
  await db.query(
    `insert into guest_documents (event_id, registration_id, user_id, doc_type, file_name, mime, size, blob, consented_at, delete_after, status, reviewed_by, reviewed_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,now(),$9::timestamptz,$10,$11,$12)
     on conflict (registration_id, doc_type) do update set
       file_name = excluded.file_name, mime = excluded.mime, size = excluded.size, blob = excluded.blob,
       status = excluded.status, note = '', consented_at = now(), uploaded_at = now(), delete_after = excluded.delete_after,
       reviewed_by = excluded.reviewed_by, reviewed_at = excluded.reviewed_at`,
    [e.id, reg.id, reg.user_id, type, safeName, kind.mime, buf.length, seal(buf), deleteAfter.toISOString(), verified ? 'verified' : 'uploaded', verified ? actor.id : null, verified ? new Date().toISOString() : null]
  );
  await audit(db, actor.id, 'document.uploaded', 'event', e.id, { type, by: 'team' });
  redirect(back({ notice: `${DOC_LABEL[type]} uploaded${verified ? ' and marked as verified' : ''}.` }));
}

// Runs the retention rule now (it also runs whenever the Documents tab or the Platform page is opened).
export async function purgeDocumentsNow() {
  const actor = await guard('platform.manage');
  const n = await purgeExpiredDocuments();
  await audit(db, actor.id, 'document.purged', 'platform', 'documents', { removed: n });
  redirect(url('/admin/platform', { notice: n ? `${n} expired ${n === 1 ? 'document was' : 'documents were'} deleted.` : 'No documents are past their retention date.' }));
}
