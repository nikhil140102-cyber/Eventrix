import EventFrame, { Hid, loadAdminEvent } from '@/components/EventFrame.js';
import * as A from '@/app/actions/admin.js';
import { importGuests } from '@/app/actions/imports.js';
import ImportCard from '@/components/ImportCard.js';
import { can } from '@/lib/permissions.js';
import { db } from '@/lib/db.js';

export const dynamic = 'force-dynamic';

export default async function GuestsTab({ params, searchParams }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { event: e, user } = await loadAdminEvent(slug, 'guest.view');
  const manage = await can(user.id, 'guest.manage', e.id);
  const guests = await db.rows('select * from guests where event_id = $1 order by full_name', [e.id]);
  return (
    <EventFrame event={e} tab="guests" sp={sp}>
      {manage ? <ImportCard event={e} kind="guests" action={importGuests} importId={sp.import} /> : null}
      <div className="card tight">
        <div className="toolbar"><b>Guest list</b><span className="muted small">{guests.length} invited guests. Registered attendees are added to the attendee guest list automatically.</span></div>
        <table className="tbl-pad">
          <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Company</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {guests.map((g) => {
              const fid = `g-${g.id}`;
              return (
                <tr key={g.id}>
                  <td><input form={fid} name="full_name" defaultValue={g.full_name} style={{ fontWeight: 600 }} disabled={!manage} /></td>
                  <td><input form={fid} name="email" type="email" defaultValue={g.email} placeholder="no email" disabled={!manage} /></td>
                  <td><input form={fid} name="phone" defaultValue={g.phone || ''} placeholder="no phone" disabled={!manage} /></td>
                  <td><input form={fid} name="company" defaultValue={g.company} disabled={!manage} /></td>
                  <td><select form={fid} name="status" defaultValue={g.status} disabled={!manage}><option>invited</option><option>confirmed</option><option>attended</option></select></td>
                  <td>{manage ? (
                    <div className="stack">
                      <form id={fid} action={A.updateGuest}><Hid eventId={e.id} tab="guests" id={g.id} /><button className="small">Save</button></form>
                      <form action={A.deleteGuest}><Hid eventId={e.id} tab="guests" id={g.id} /><button className="small danger">Remove</button></form>
                    </div>) : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {guests.length === 0 ? <div className="empty">No guests yet.</div> : null}
      </div>
      {manage ? (
        <form action={A.addGuest} className="card">
          <h2>Add a guest</h2>
          <Hid eventId={e.id} tab="guests" />
          <div className="form-grid">
            <div><label htmlFor="g_name">Name</label><input id="g_name" name="full_name" required /></div>
            <div><label htmlFor="g_email">Email</label><input id="g_email" name="email" type="email" /></div>
            <div><label htmlFor="g_phone">Phone</label><input id="g_phone" name="phone" /></div>
            <div><label htmlFor="g_company">Company</label><input id="g_company" name="company" /></div>
            <div><label htmlFor="g_status">Status</label><select id="g_status" name="status"><option>invited</option><option>confirmed</option><option>attended</option></select></div>
          </div>
          <button>Add guest</button>
        </form>
      ) : null}
    </EventFrame>
  );
}
