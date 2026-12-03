import Link from 'next/link';
import EventFrame, { Hid, loadAdminEvent } from '@/components/EventFrame.js';
import { Stat } from '@/components/ui.js';
import { AutoCheck, DocPicker } from '@/components/DocPicker.js';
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
    `select g.id as guest_id, g.full_name, g.email, g.phone, g.side,
            coalesce((select json_agg(json_build_object('id', d.id, 'type', d.doc_type, 'status', d.status, 'file', d.file_name, 'size', d.size, 'at', d.uploaded_at, 'note', d.note, 'delete_after', d.delete_after) order by d.uploaded_at)
                        from guest_documents d where d.guest_id = g.id), '[]'::json) as docs
       from guests g
      where g.event_id = $1 and g.status <> 'not_attended' order by g.side, g.full_name`,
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
        <Stat value={total} label="Guests and hosts" />
        <Stat value={have} label="Uploaded" note={`${total - have} still to upload`} tone={total - have ? 'amber' : undefined} />
        <Stat value={waiting} label="To review" tone={waiting ? 'amber' : undefined} />
        <Stat value={verified} label="Verified" />
      </div>
      <div className="card tight">
        <div className="toolbar">
          <b>ID documents</b>
          <span className="muted small">For hotel pre-check-in. Everyone on the Guests and Hosts lists is listed here: guests upload their own from their portal, or you can upload for them here. Pick the document type in the drop-down (a tick means it is uploaded), open it with the link, and tick the last box once it is checked. Files are stored encrypted, opened only here and by the guest, and deleted automatically after the retention period. Every time someone on the team opens one it is written to the audit log.</span>
          <span style={{ marginLeft: 'auto' }} className="row">
            <Link className={`btn small ${missingOnly ? '' : 'secondary'}`} href={missingOnly ? here : `${here}?show=missing`}>{missingOnly ? 'Show everyone' : 'Only people with nothing uploaded'}</Link>
            <Link className="btn small secondary" href={`/admin/events/${e.slug}/email?template=bulk_documents_reminder&group=no_documents`}>Email the ones who have not</Link>
          </span>
        </div>
        <table className="tbl-pad sticky-first wide-tbl doc-tbl">
          <thead><tr><th>Guest / host</th><th>Document</th><th>Link</th><th>Upload</th><th className="ctr">Checked</th></tr></thead>
          <tbody>
            {shown.map((p) => {
              const byType = Object.fromEntries(p.docs.map((d) => [d.type, { id: d.id, status: d.status, file: d.file, size: d.size, note: d.note }]));
              const allChecked = p.docs.length > 0 && p.docs.every((d) => d.status === 'verified');
              const uf = `u-${p.guest_id}`;
              return (
                <tr key={p.guest_id}>
                  <td className="doc-guest"><b>{p.full_name || p.email}</b>{p.side === 'host' ? <span className="muted small"> · host</span> : null}<div className="muted small">{p.email}</div>{p.phone ? <div className="muted small">{p.phone}</div> : null}</td>
                  <DocPicker formId={uf} types={DOC_TYPES} docs={byType} eventId={e.id} reviewAction={reviewDocument} />
                  <td>
                    <form id={uf} action={uploadDocumentForGuest} className="doc-up one">
                      <Hid eventId={e.id} tab="documents" extra={{ guest_id: p.guest_id }} />
                      <input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" aria-label="File" required />
                      <label className="small" title="Tick to confirm the guest agreed that we keep it for check-in"><input type="checkbox" name="consent" /> Agreed</label>
                      <button className="small" style={{ marginTop: 0 }}>Upload</button>
                    </form>
                  </td>
                  <td className="ctr">
                    {p.docs.length ? (
                      <form action={setGuestChecked}>
                        <Hid eventId={e.id} tab="documents" extra={{ guest_id: p.guest_id, checked: allChecked ? '0' : '1' }} />
                        <AutoCheck checked={allChecked} label="Documents checked" />
                      </form>
                    ) : <span className="muted">–</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {shown.length === 0 ? <div className="empty">{missingOnly ? 'Everyone has uploaded something.' : 'Nobody is on the Guests or Hosts list yet.'}</div> : null}
      </div>
    </EventFrame>
  );
}
