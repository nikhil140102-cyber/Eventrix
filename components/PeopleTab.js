import EventFrame, { Hid, loadAdminEvent } from '@/components/EventFrame.js';
import Act from '@/components/Act.js';
import * as A from '@/app/actions/admin.js';
import { importGuests } from '@/app/actions/imports.js';
import ImportCard from '@/components/ImportCard.js';
import { can } from '@/lib/permissions.js';
import { db } from '@/lib/db.js';

// Shared by the Guests tab (side="guest") and the Hosts tab (side="host"): same table, same actions, filtered by type.
export default async function PeopleTab({ params, searchParams, side = 'guest' }) {
  const isHost = side === 'host';
  const tab = isHost ? 'hosts' : 'guests';
  const { slug } = await params;
  const sp = await searchParams;
  const { event: e, user } = await loadAdminEvent(slug, 'guest.view');
  const manage = await can(user.id, 'guest.manage', e.id);
  const everyone = await db.rows('select * from guests where event_id = $1 order by side, full_name', [e.id]);
  const guests = everyone.filter((g) => g.side === side);
  const count = (f) => guests.filter(f).length;
  const cab = everyone.filter((g) => g.needs_cab);
  const stats = isHost ? [
    ['Hosts', guests.length],
    ['Arrived', count((g) => g.status === 'attended')],
    ['Not attended', count((g) => g.status === 'not_attended')],
    ['Using a cab', count((g) => g.needs_cab)],
  ] : [
    ['Attended', count((g) => g.status === 'attended')],
    ['Not attended', count((g) => g.status === 'not_attended')],
    ['Using a cab', count((g) => g.needs_cab)],
    ['Companies', new Set(guests.map((g) => g.company.trim().toLowerCase()).filter(Boolean)).size],
    ['Hosts arrived', everyone.filter((g) => g.side === 'host' && g.status === 'attended').length],
    ['Guests arrived', count((g) => g.status === 'attended')],
  ];
  const STATUS = [['invited', 'Invited'], ['confirmed', 'Confirmed'], ['attended', 'Attended'], ['not_attended', 'Not attended']];
  return (
    <EventFrame event={e} tab={tab} sp={sp}>
      {manage && !isHost ? <ImportCard event={e} kind="guests" action={importGuests} importId={sp.import} /> : null}
      <div className="statrow">{stats.map(([l, n]) => <div key={l} className="mini"><b>{n}</b><span>{l}</span></div>)}</div>
      <div className="card tight">
        <div className="toolbar"><b>{isHost ? 'Host list' : 'Guest list'}</b><span className="muted small">{isHost ? `${guests.length} ${guests.length === 1 ? 'host' : 'hosts'} from your side. Anyone can be switched between Host and Guest in the Type column.` : `${guests.length} invited guests. Registered attendees are added to the attendee guest list automatically.`}</span></div>
        <div className="scroll-x"><table className="tbl-pad guest-tbl">
          <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Company</th><th>Designation</th><th>Invited by</th><th>Type</th><th>Cab</th><th>Status</th><th>Reason if not attended</th><th className="sticky-act">Actions</th></tr></thead>
          <tbody>
            {guests.map((g) => {
              const fid = `g-${g.id}`;
              return (
                <tr key={g.id}>
                  <td><input form={fid} name="full_name" defaultValue={g.full_name} style={{ fontWeight: 600 }} disabled={!manage} /></td>
                  <td><input form={fid} name="email" type="email" defaultValue={g.email} placeholder="no email" disabled={!manage} /></td>
                  <td><input form={fid} name="phone" defaultValue={g.phone || ''} placeholder="no phone" disabled={!manage} /></td>
                  <td><input form={fid} name="company" defaultValue={g.company} disabled={!manage} /></td>
                  <td><input form={fid} name="designation" defaultValue={g.designation} disabled={!manage} /></td>
                  <td><input form={fid} name="invited_by" defaultValue={g.invited_by} disabled={!manage} /></td>
                  <td><select form={fid} name="side" defaultValue={g.side} disabled={!manage}><option value="guest">Guest</option><option value="host">Host</option></select></td>
                  <td><input form={fid} name="needs_cab" type="checkbox" defaultChecked={g.needs_cab} disabled={!manage} aria-label="Needs a cab" /></td>
                  <td><select form={fid} name="status" defaultValue={g.status} disabled={!manage}>{STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                  <td><input form={fid} name="absence_reason" defaultValue={g.absence_reason} disabled={!manage} /></td>
                  <td className="sticky-act">{manage ? (
                    <div className="stack">
                      <form id={fid} action={A.updateGuest}><Hid eventId={e.id} tab={tab} id={g.id} /><Act k="save" /></form>
                      <form action={A.deleteGuest}><Hid eventId={e.id} tab={tab} id={g.id} /><Act k="remove" /></form>
                    </div>) : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
        {guests.length === 0 ? <div className="empty">{isHost ? 'No hosts yet.' : 'No guests yet.'}</div> : null}
      </div>
      {!isHost ? (
      <div className="card tight">
        <div className="toolbar"><b>Cab pickup list</b><span className="muted small">{cab.length} {cab.length === 1 ? 'guest needs' : 'guests need'} a cab. Tick &ldquo;Cab&rdquo; in the guest list above to add someone.</span>{cab.length ? <a className="btn small secondary" href={`/admin/events/${e.slug}/cab-list`}>Download for the cab vendor</a> : null}</div>
        {cab.length === 0 ? <div className="empty">No one is on the cab list yet.</div> : (
          <div className="scroll-x"><table className="tbl-pad cab-tbl">
            <thead><tr><th>Name</th><th>Phone</th><th>Pick-up address</th><th>Drop address</th><th>Remarks</th><th></th></tr></thead>
            <tbody>{cab.map((g) => {
              const cid = `cab-${g.id}`;
              return (
                <tr key={g.id}>
                  <td><b>{g.full_name}</b></td>
                  <td className="muted">{g.phone || '-'}</td>
                  <td><input form={cid} name="pickup_address" defaultValue={g.pickup_address} disabled={!manage} /></td>
                  <td><input form={cid} name="drop_address" defaultValue={g.drop_address} disabled={!manage} /></td>
                  <td><input form={cid} name="cab_remarks" defaultValue={g.cab_remarks} disabled={!manage} /></td>
                  <td>{manage ? <form id={cid} action={A.updateCabDetails}><Hid eventId={e.id} tab={tab} id={g.id} /><Act k="save" /></form> : null}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </div>
      ) : null}
      {manage ? (
        <form action={A.addGuest} className="card">
          <h2>{isHost ? 'Add a host' : 'Add a guest'}</h2>
          <Hid eventId={e.id} tab={tab} />
          <div className="form-grid">
            <div><label htmlFor="g_name">Name</label><input id="g_name" name="full_name" required /></div>
            <div><label htmlFor="g_email">Email</label><input id="g_email" name="email" type="email" /></div>
            <div><label htmlFor="g_phone">Phone</label><input id="g_phone" name="phone" /></div>
            <div><label htmlFor="g_company">Company</label><input id="g_company" name="company" /></div>
            <div><label htmlFor="g_desig">Designation</label><input id="g_desig" name="designation" /></div>
            <div><label htmlFor="g_by">Invited by</label><input id="g_by" name="invited_by" /></div>
            <div><label htmlFor="g_side">Type</label><select id="g_side" name="side" defaultValue={side}><option value="guest">Guest</option><option value="host">Host</option></select></div>
            <div><label htmlFor="g_status">Status</label><select id="g_status" name="status" defaultValue="invited">{STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <div><label className="tog"><input type="checkbox" name="needs_cab" /><i /> Needs a cab</label></div>
          </div>
          <button>{isHost ? 'Add host' : 'Add guest'}</button>
        </form>
      ) : null}
    </EventFrame>
  );
}
