import Link from 'next/link';
import EventFrame, { Hid, loadAdminEvent } from '@/components/EventFrame.js';
import { Stat } from '@/components/ui.js';
import { reviewDocument, setGuestChecked, uploadDocumentForGuest } from '@/app/actions/documents.js';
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
          <span className="muted small">For hotel pre-check-in. Everyone confirmed from the registrations is listed here: guests upload their own from their portal, or you can upload for them here. Tick the last column once their documents are checked. Files are stored encrypted, opened only here and by the guest, and deleted automatically after the retention period. Every time someone on the team opens one it is written to the audit log.</span>
          <span style={{ marginLeft: 'auto' }} className="row">
            <Link className={`btn small ${missingOnly ? '' : 'secondary'}`} href={missingOnly ? here : `${here}?show=missing`}>{missingOnly ? 'Show everyone' : 'Only people with nothing uploaded'}</Link>
            <Link className="btn small secondary" href={`/admin/events/${e.slug}/email?template=bulk_documents_reminder&group=no_documents`}>Email the ones who have not</Link>
          </span>
        </div>
        <table className="tbl-pad sticky-first wide-tbl doc-tbl">
          <thead><tr><th>Guest</th><th>Upload for them</th>{DOC_TYPES.map(([k, l]) => <th key={k}>{l}</th>)}<th className="ctr">Checked</th></tr></thead>
          <tbody>
            {shown.map((p) => {
              const byType = Object.fromEntries(p.docs.map((d) => [d.type, d]));
              const allChecked = p.docs.length > 0 && p.docs.every((d) => d.status === 'verified');
              return (
                <tr key={p.registration_id}>
                  <td style={{ minWidth: 200 }}><b>{p.full_name || p.email}</b><div className="muted small">{p.email}{p.phone ? ` · ${p.phone}` : ''}</div></td>
                  <td style={{ minWidth: 420 }}>
                    <form action={uploadDocumentForGuest} className="doc-up one">
                      <Hid eventId={e.id} tab="documents" extra={{ registration_id: p.registration_id }} />
                      <select name="doc_type" aria-label="Document type" defaultValue="aadhaar">{DOC_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                      <input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" aria-label="File" required />
                      <label className="small" title="Tick to confirm the guest agreed that we keep it for check-in"><input type="checkbox" name="consent" /> Agreed</label>
                      <button className="small" style={{ marginTop: 0 }}>Upload</button>
                    </form>
                  </td>
                  {DOC_TYPES.map(([k, l]) => {
                    const d = byType[k];
                    return (
                      <td key={k} className="doc-cell">
                        {d ? (
                          <div className="doc-link">
                            <a href={`/documents/${d.id}`} target="_blank" rel="noreferrer" title={`${d.file} · ${Math.max(1, Math.round(d.size / 1024))} KB · uploaded ${fmt(d.at)} · deleted automatically after ${fmt(d.delete_after)}`}>View</a>
                            <i className={`ddot ${d.status}`} title={d.status} />
                            <details className="doc-more">
                              <summary aria-label={`More for ${l}`} title="Note, reject or delete">⋯</summary>
                              <form action={reviewDocument}>
                                <Hid eventId={e.id} tab="documents" id={d.id} />
                                <input name="note" placeholder="Note (optional)" defaultValue={d.note || ''} />
                                <div className="row" style={{ gap: 6 }}>
                                  <button name="decision" value="reject" className="small secondary">Reject</button>
                                  <button name="decision" value="delete" className="small danger">Delete</button>
                                </div>
                              </form>
                            </details>
                          </div>
                        ) : <span className="muted">–</span>}
                      </td>
                    );
                  })}
                  <td className="ctr">
                    {p.docs.length ? (
                      <form action={setGuestChecked}>
                        <Hid eventId={e.id} tab="documents" extra={{ registration_id: p.registration_id, checked: allChecked ? '0' : '1' }} />
                        <button className={`tick${allChecked ? ' on' : ''}`} aria-label={allChecked ? 'Checked: click to undo' : 'Mark as checked'} title={allChecked ? 'Checked. Click to undo.' : 'Mark all their documents as checked'}>{allChecked ? '✓' : ''}</button>
                      </form>
                    ) : <span className="muted">–</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {shown.length === 0 ? <div className="empty">{missingOnly ? 'Everyone has uploaded something.' : 'Nobody is confirmed yet.'}</div> : null}
      </div>
    </EventFrame>
  );
}
