import Link from 'next/link';
import EventFrame, { Hid, loadAdminEvent } from '@/components/EventFrame.js';
import { Badge, Stat } from '@/components/ui.js';
import { reviewDocument, uploadDocumentForGuest } from '@/app/actions/documents.js';
import { db } from '@/lib/db.js';
import { fmt } from '@/lib/format.js';
import { DOC_LABEL, DOC_TYPES, purgeExpiredDocuments } from '@/lib/docstore.js';

export const dynamic = 'force-dynamic';

export default async function DocumentsTab({ params, searchParams }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { event: e } = await loadAdminEvent(slug, 'document.review');
  await purgeExpiredDocuments();
  const missingOnly = sp.show === 'missing';
  const people = await db.rows(
    `select r.id as registration_id, u.full_name, u.email, u.phone,
            coalesce((select json_agg(json_build_object('id', d.id, 'type', d.doc_type, 'status', d.status, 'file', d.file_name, 'size', d.size, 'at', d.uploaded_at, 'note', d.note, 'delete_after', d.delete_after) order by d.uploaded_at)
                        from guest_documents d where d.registration_id = r.id), '[]'::json) as docs
       from registrations r join users u on u.id = r.user_id
      where r.event_id = $1 and r.status in ('confirmed','attended') order by u.full_name`,
    [e.id]
  );
  const total = people.length;
  const have = people.filter((p) => p.docs.length > 0).length;
  const verified = people.filter((p) => p.docs.some((d) => d.status === 'verified')).length;
  const waiting = people.filter((p) => p.docs.some((d) => d.status === 'uploaded')).length;
  const shown = missingOnly ? people.filter((p) => p.docs.length === 0) : people;
  const here = `/admin/events/${e.slug}/documents`;

  return (
    <EventFrame event={e} tab="documents" sp={sp}>
      <div className="grid stats">
        <Stat value={total} label="Guests expected" />
        <Stat value={have} label="Uploaded" note={`${total - have} still to upload`} tone={total - have ? 'amber' : undefined} />
        <Stat value={waiting} label="To review" tone={waiting ? 'amber' : undefined} />
        <Stat value={verified} label="Verified" />
      </div>
      <div className="card tight">
        <div className="toolbar">
          <b>ID documents</b>
          <span className="muted small">For hotel pre-check-in. Everyone confirmed from the registrations is listed here: guests upload their own from their portal, or you can upload for them in the last column. Files are stored encrypted, opened only here and by the guest, and deleted automatically after the retention period. Every time someone on the team opens one it is written to the audit log.</span>
          <span style={{ marginLeft: 'auto' }} className="row">
            <Link className={`btn small ${missingOnly ? '' : 'secondary'}`} href={missingOnly ? here : `${here}?show=missing`}>{missingOnly ? 'Show everyone' : 'Only people with nothing uploaded'}</Link>
            <Link className="btn small secondary" href={`/admin/events/${e.slug}/email?template=bulk_documents_reminder&group=no_documents`}>Email the ones who have not</Link>
          </span>
        </div>
        <table className="tbl-pad sticky-first wide-tbl">
          <thead><tr><th>Guest</th><th>Documents</th><th>Upload for them</th></tr></thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.registration_id}>
                <td style={{ minWidth: 200 }}><b>{p.full_name || p.email}</b><div className="muted small">{p.email}{p.phone ? ` · ${p.phone}` : ''}</div></td>
                <td>
                  {p.docs.length === 0 ? <span className="muted small">Nothing uploaded. Ask them to upload, or to call the support number.</span> : p.docs.map((d) => (
                    <div key={d.id} className="act-row" style={{ alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ flex: 1, minWidth: 220 }}>
                        <b>{DOC_LABEL[d.type] || d.type}</b> <Badge tone={d.status === 'verified' ? 'green' : d.status === 'rejected' ? 'red' : 'amber'}>{d.status}</Badge>
                        <div className="muted small">{d.file} · {Math.max(1, Math.round(d.size / 1024))} KB · uploaded {fmt(d.at)} · deleted automatically after {fmt(d.delete_after)}</div>
                        {d.note ? <div className="muted small">Note: {d.note}</div> : null}
                      </div>
                      <a className="btn small secondary" href={`/documents/${d.id}`} target="_blank" rel="noreferrer" style={{ marginTop: 0 }}>View</a>
                      <form action={reviewDocument} className="row" style={{ gap: 6 }}>
                        <Hid eventId={e.id} tab="documents" id={d.id} />
                        <input name="note" placeholder="Note (optional)" style={{ width: 150 }} />
                        <button name="decision" value="verify" className="small" style={{ marginTop: 0 }}>Verify</button>
                        <button name="decision" value="reject" className="small secondary" style={{ marginTop: 0 }}>Reject</button>
                        <button name="decision" value="delete" className="small danger" style={{ marginTop: 0 }}>Delete</button>
                      </form>
                    </div>
                  ))}
                </td>
                <td style={{ minWidth: 250 }}>
                  <form action={uploadDocumentForGuest} className="doc-up">
                    <Hid eventId={e.id} tab="documents" extra={{ registration_id: p.registration_id }} />
                    <select name="doc_type" aria-label="Document type" defaultValue="aadhaar">{DOC_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                    <input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" aria-label="File" required />
                    <label className="small"><input type="checkbox" name="consent" /> Guest agreed we keep it for check-in</label>
                    <label className="small"><input type="checkbox" name="verified" /> Already checked, mark verified</label>
                    <button className="small" style={{ marginTop: 0 }}>Upload</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 ? <div className="empty">{missingOnly ? 'Everyone has uploaded something.' : 'Nobody is confirmed yet.'}</div> : null}
      </div>
    </EventFrame>
  );
}
