import EventFrame, { Hid, loadAdminEvent } from '@/components/EventFrame.js';
import Act from '@/components/Act.js';
import * as S from '@/app/actions/setup.js';
import * as T from '@/app/actions/travel.js';
import { db } from '@/lib/db.js';
import { toInput } from '@/lib/format.js';

export const dynamic = 'force-dynamic';
const KINDS = ['flight', 'hotel', 'other'];
const STATUS = ['booked', 'changed', 'delayed', 'cancelled'];

export default async function TravelTab({ params, searchParams }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { event: e } = await loadAdminEvent(slug, 'travel.manage');
  const [rows, guests, options] = await Promise.all([
    db.rows(`select b.*, u.full_name, u.email from travel_bookings b join users u on u.id = b.user_id where b.event_id = $1 order by u.full_name, b.starts_at nulls last`, [e.id]),
    db.rows(`select u.id, u.full_name, u.email from registrations r join users u on u.id = r.user_id where r.event_id = $1 and r.status in ('confirmed','attended') order by u.full_name limit 300`, [e.id]),
    db.rows('select id, kind, leg, name, flight_no, on_date, check_in, chosen from travel_options where event_id = $1 order by kind desc, chosen desc, leg, position', [e.id]),
  ]);
  return (
    <EventFrame event={e} tab="travel" sp={sp}>
      <div className="card tight">
        <div className="toolbar"><b>Tickets and hotel stay</b><span className="muted small">Type in what you handle for each guest. A guest only sees the parts you add (flights only, or hotel only). If something changes, set the status to changed or delayed and edit the details.</span></div>
        <table className="tbl-pad sticky-first">
          <thead><tr><th>Guest</th><th>Kind</th><th>Provider</th><th>Reference</th><th>Details</th><th>From</th><th>To</th><th>Status</th><th className="sticky-act">Actions</th></tr></thead>
          <tbody>
            {rows.map((b) => {
              const fid = `b-${b.id}`;
              return (
                <tr key={b.id}>
                  <td style={{ minWidth: 150 }}><b>{b.full_name || b.email}</b><div className="muted small">{b.email}</div></td>
                  <td><select form={fid} name="kind" defaultValue={b.kind}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select></td>
                  <td><input form={fid} name="provider" defaultValue={b.provider} placeholder="Airline or hotel" /></td>
                  <td><input form={fid} name="reference" defaultValue={b.reference} placeholder="PNR / booking no." /></td>
                  <td style={{ minWidth: 200 }}><input form={fid} name="details" defaultValue={b.details} placeholder="Flight no., seat, room type..." /></td>
                  <td><input form={fid} name="starts_at" type="datetime-local" defaultValue={toInput(b.starts_at)} /></td>
                  <td><input form={fid} name="ends_at" type="datetime-local" defaultValue={toInput(b.ends_at)} /></td>
                  <td><select form={fid} name="status" defaultValue={b.status}>{STATUS.map((s) => <option key={s}>{s}</option>)}</select></td>
                  <td className="sticky-act"><div className="stack">
                    <form id={fid} action={S.updateBooking}><Hid eventId={e.id} tab="travel" id={b.id} /><Act k="save" /></form>
                    <form action={S.deleteBooking}><Hid eventId={e.id} tab="travel" id={b.id} /><Act k="remove" /></form>
                  </div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 ? <div className="empty">No bookings yet.</div> : null}
      </div>
      {options.length && guests.length ? (
        <form action={T.assignOption} className="card">
          <h2>Give a flight or hotel to guests</h2>
          <p className="muted small">Pick one of the options from the Hotel &amp; flights tab and tick the guests who take it. Their flight number, arrival time, hotel, check-in and check-out are filled in for you; you can edit each booking above afterwards.</p>
          <Hid eventId={e.id} tab="travel" />
          <label htmlFor="as_opt">Option</label>
          <select id="as_opt" name="option_id" required defaultValue="">
            <option value="" disabled>Choose a flight or hotel</option>
            {options.map((o) => <option key={o.id} value={o.id}>{o.kind === 'flight' ? 'Flight' : 'Hotel'}: {o.name}{o.flight_no ? ` ${o.flight_no}` : ''}{o.leg ? ` (${o.leg})` : ''}{o.chosen ? ' - picked' : ''}</option>)}
          </select>
          <label>Guests</label>
          <div className="pick-list">{guests.map((g) => <label key={g.id} className="tog-row"><input type="checkbox" name="user_id" value={g.id} /> {g.full_name || g.email}</label>)}</div>
          <button>Add to the chosen guests</button>
        </form>
      ) : null}
      <form action={S.addBooking} className="card">
        <h2>Add a booking</h2>
        <Hid eventId={e.id} tab="travel" />
        <div className="form-grid">
          <div><label htmlFor="b_guest">Guest</label><select id="b_guest" name="user_id" required defaultValue=""><option value="" disabled>Choose a guest</option>{guests.map((g) => <option key={g.id} value={g.id}>{g.full_name || g.email}</option>)}</select></div>
          <div><label htmlFor="b_kind">Kind</label><select id="b_kind" name="kind" defaultValue="flight">{KINDS.map((k) => <option key={k}>{k}</option>)}</select></div>
          <div><label htmlFor="b_provider">Airline or hotel</label><input id="b_provider" name="provider" /></div>
          <div><label htmlFor="b_ref">Booking reference</label><input id="b_ref" name="reference" /></div>
          <div><label htmlFor="b_from">From (departure or check-in)</label><input id="b_from" name="starts_at" type="datetime-local" /></div>
          <div><label htmlFor="b_to">To (arrival or check-out)</label><input id="b_to" name="ends_at" type="datetime-local" /></div>
          <div><label htmlFor="b_status">Status</label><select id="b_status" name="status" defaultValue="booked">{STATUS.map((s) => <option key={s}>{s}</option>)}</select></div>
        </div>
        <label htmlFor="b_details">Details</label><textarea id="b_details" name="details" style={{ minHeight: 70 }} placeholder="Flight number, seat, hotel address, room type..." />
        <button>Add booking</button>
      </form>
      <p className="muted small">Delay notifications by email or WhatsApp come in a later phase. For now use the Email tab and the &quot;itinerary update&quot; sample to tell guests to check their page.</p>
    </EventFrame>
  );
}
