import Link from 'next/link';
import EventFrame, { Hid, loadAdminEvent } from '@/components/EventFrame.js';
import Act from '@/components/Act.js';
import RowEdit from '@/components/RowEdit.js';
import * as S from '@/app/actions/setup.js';
import * as T from '@/app/actions/travel.js';
import { db } from '@/lib/db.js';
import { toInput } from '@/lib/format.js';
import { eventPeople, personLabel } from '@/lib/eventtools.js';
import { eventFeatures } from '@/lib/features.js';
import { DateField } from '@/components/PlanControls.js';

export const dynamic = 'force-dynamic';
const ALL_VIEWS = [['cab', 'Cab', 'Cabs'], ['flight', 'Flight', 'Flights'], ['hotel', 'Hotel', 'Hotels']];
const STATUS = ['booked', 'changed', 'delayed', 'cancelled'];

const COPY = {
  cab: { provider: 'Cab company', pPh: 'Cab company or driver', ref: 'Booking no.', rPh: 'Booking no.', from: 'Pick-up time', to: 'Drop time (optional)', details: 'Notes', dPh: 'Luggage, flight to meet, special request...' },
  flight: { provider: 'Airline', pPh: 'Airline', ref: 'PNR', rPh: 'PNR / booking no.', from: 'Departure', to: 'Arrival', details: 'Flight no., seat...', dPh: 'Flight no., seat, baggage...' },
  hotel: { provider: 'Hotel', pPh: 'Hotel name', ref: 'Booking reference', rPh: 'Booking no.', from: 'Check-in', to: 'Check-out', details: 'Address, room type...', dPh: 'Hotel address, room type, meal plan...' },
};

export default async function TravelTab({ params, searchParams }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { event: e } = await loadAdminEvent(slug, 'travel.manage');
  const [rows, guests, options] = await Promise.all([
    db.rows(`select b.*, coalesce(g.full_name, u.full_name) as full_name, coalesce(g.email, u.email) as email, g.side from travel_bookings b left join users u on u.id = b.user_id left join guests g on g.id = b.guest_id where b.event_id = $1 order by lower(coalesce(g.full_name, u.full_name)), b.starts_at nulls last`, [e.id]),
    eventPeople(e.id),
    db.rows('select id, kind, leg, name, flight_no, on_date, check_in, chosen from travel_options where event_id = $1 order by kind desc, chosen desc, leg, position', [e.id]),
  ]);
  const on = await eventFeatures(e.id);
  const VIEWS = ALL_VIEWS.filter(([k]) => on.has(k)).length ? ALL_VIEWS.filter(([k]) => on.has(k)) : ALL_VIEWS; // none on: the frame sends you to Setup
  const view = VIEWS.some(([k]) => k === sp.view) ? sp.view : VIEWS[0][0];
  const counts = Object.fromEntries(VIEWS.map(([k]) => [k, rows.filter((b) => b.kind === k).length]));
  const mine = rows.filter((b) => b.kind === view);
  const other = view === 'cab' ? rows.filter((b) => b.kind === 'other') : [];
  const c = COPY[view];
  const label = VIEWS.find(([k]) => k === view);
  const isCab = view === 'cab';
  const optsForView = options.filter((o) => o.kind === view);

  const table = (list, kindOfRow) => (
    <table className="tbl-pad sticky-first travel-tbl">
      <thead><tr>
        <th>Guest / host</th><th>{COPY[kindOfRow]?.provider || 'Provider'}</th><th>{COPY[kindOfRow]?.ref || 'Reference'}</th>
        {kindOfRow === 'cab' ? <><th>Pick up from</th><th>Drop at</th></> : null}
        <th>{COPY[kindOfRow]?.details || 'Details'}</th>
        <th>{COPY[kindOfRow]?.from || 'From'}</th><th>{COPY[kindOfRow]?.to || 'To'}</th>
        {kindOfRow === 'cab' ? <><th>Driver name</th><th>Driver phone</th><th>Vehicle no.</th></> : null}
        <th>Status</th><th className="sticky-act">Actions</th>
      </tr></thead>
      <tbody>
        {list.map((b) => {
          const fid = `b-${b.id}`;
          const k = kindOfRow;
          return (
            <tr key={b.id}>
              <td style={{ minWidth: 150 }}><b>{b.full_name || b.email}</b>{b.side === 'host' ? <span className="muted small"> · host</span> : null}<div className="muted small">{b.email}</div></td>
              <td><input form={fid} type="hidden" name="kind" defaultValue={b.kind} /><input form={fid} name="provider" defaultValue={b.provider} placeholder={COPY[k]?.pPh || 'Provider'} /></td>
              <td><input form={fid} name="reference" defaultValue={b.reference} placeholder={COPY[k]?.rPh || 'Booking no.'} /></td>
              {k === 'cab' ? <><td><input form={fid} name="from_place" defaultValue={b.from_place} placeholder="Airport, hotel..." /></td><td><input form={fid} name="to_place" defaultValue={b.to_place} placeholder="Venue, hotel..." /></td></> : null}
              <td style={{ minWidth: 200 }}><input form={fid} name="details" defaultValue={b.details} placeholder={COPY[k]?.dPh || 'Details'} /></td>
              <td><DateField form={fid} name="starts_at" defaultValue={toInput(b.starts_at)} text="From" label="From" type="datetime-local" /></td>
              <td><DateField form={fid} name="ends_at" defaultValue={toInput(b.ends_at)} text="To" label="To" type="datetime-local" /></td>
              {k === 'cab' ? <>
                <td><input form={fid} name="driver_name" defaultValue={b.driver_name} placeholder="Optional" /></td>
                <td><input form={fid} name="driver_phone" defaultValue={b.driver_phone} placeholder="Optional" inputMode="tel" /></td>
                <td><input form={fid} name="vehicle_no" defaultValue={b.vehicle_no} placeholder="Optional" /></td>
              </> : null}
              <td><select form={fid} name="status" defaultValue={b.status}>{STATUS.map((st) => <option key={st}>{st}</option>)}</select></td>
              <td className="sticky-act"><div className="stack">
                <form id={fid} action={S.updateBooking}><Hid eventId={e.id} tab="travel" id={b.id} extra={{ view }} /><RowEdit /></form>
                <form action={S.deleteBooking}><Hid eventId={e.id} tab="travel" id={b.id} extra={{ view }} /><Act k="remove" /></form>
              </div></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  return (
    <EventFrame event={e} tab="travel" sp={sp}>
      <nav className="tabs" aria-label="Travel type">
        {VIEWS.map(([k, , plural]) => (
          <Link key={k} href={`/admin/events/${e.slug}/travel?view=${k}`} className={`tab${k === view ? ' act' : ''}`}>{plural}{counts[k] ? <span className="muted small"> {counts[k]}</span> : null}</Link>
        ))}
      </nav>

      <div className="card tight">
        <div className="toolbar"><b>{label[2]}</b><span className="muted small">{isCab
          ? 'Cab pick-ups and drops for each guest. Driver name, phone and vehicle number are optional; add them once the driver is assigned and the guest sees them in their itinerary.'
          : 'Type in what you handle for each guest. If something changes, set the status to changed or delayed and edit the details; the guest sees the update in their itinerary.'}</span></div>
        {table(mine, view)}
        {mine.length === 0 ? <div className="empty">{`No ${label[2].toLowerCase()} yet. Add one below.`}</div> : null}
      </div>

      {other.length ? (
        <div className="card tight">
          <div className="toolbar"><b>Other bookings</b><span className="muted small">Older bookings of another kind.</span></div>
          {table(other, 'other')}
        </div>
      ) : null}

      {!isCab && optsForView.length && guests.length ? (
        <form action={T.assignOption} className="card">
          <h2>Give a {view} to guests</h2>
          <p className="muted small">Pick one of the options from the Hotel &amp; flights tab and tick the guests who take it. Their details are filled in for you; you can edit each booking above afterwards.</p>
          <Hid eventId={e.id} tab="travel" />
          <label htmlFor="as_opt">Option</label>
          <select id="as_opt" name="option_id" required defaultValue="">
            <option value="" disabled>Choose a {view}</option>
            {optsForView.map((o) => <option key={o.id} value={o.id}>{o.kind === 'flight' ? 'Flight' : 'Hotel'}: {o.name}{o.flight_no ? ` ${o.flight_no}` : ''}{o.leg ? ` (${o.leg})` : ''}{o.chosen ? ' - picked' : ''}</option>)}
          </select>
          <label>Guests</label>
          <div className="pick-list">{guests.map((g) => <label key={g.id} className="tog-row"><input type="checkbox" name="guest_id" value={g.id} /> {personLabel(g)}</label>)}</div>
          <button>Add to the chosen guests</button>
        </form>
      ) : null}

      <form action={S.addBooking} className="card">
        <h2>Add a {label[1].toLowerCase()}</h2>
        <Hid eventId={e.id} tab="travel" extra={{ kind: view }} />
        <div className="form-grid">
          <div><label htmlFor="b_guest">Guest or host</label><select id="b_guest" name="guest_id" required defaultValue=""><option value="" disabled>Choose a guest or host</option>{guests.map((g) => <option key={g.id} value={g.id}>{personLabel(g)}</option>)}</select></div>
          <div><label htmlFor="b_provider">{c.provider}</label><input id="b_provider" name="provider" placeholder={c.pPh} /></div>
          <div><label htmlFor="b_ref">{c.ref}</label><input id="b_ref" name="reference" placeholder={c.rPh} /></div>
          <div><label htmlFor="b_status">Status</label><select id="b_status" name="status" defaultValue="booked">{STATUS.map((st) => <option key={st}>{st}</option>)}</select></div>
          <div><label htmlFor="b_from">{c.from}</label><input id="b_from" name="starts_at" type="datetime-local" /></div>
          <div><label htmlFor="b_to">{c.to}</label><input id="b_to" name="ends_at" type="datetime-local" /></div>
          {isCab ? <>
            <div><label htmlFor="b_fp">Pick up from</label><input id="b_fp" name="from_place" placeholder="Airport, hotel..." /></div>
            <div><label htmlFor="b_tp">Drop at</label><input id="b_tp" name="to_place" placeholder="Venue, hotel..." /></div>
          </> : null}
        </div>
        {isCab ? (
          <>
            <h3 style={{ margin: '14px 0 6px' }}>Driver details <span className="muted small">(optional)</span></h3>
            <div className="form-grid">
              <div><label htmlFor="b_dn">Driver name</label><input id="b_dn" name="driver_name" /></div>
              <div><label htmlFor="b_dp">Driver phone</label><input id="b_dp" name="driver_phone" inputMode="tel" /></div>
              <div><label htmlFor="b_vn">Vehicle number</label><input id="b_vn" name="vehicle_no" placeholder="RJ14 AB 1234" /></div>
            </div>
          </>
        ) : null}
        <label htmlFor="b_details">{c.details}</label><textarea id="b_details" name="details" style={{ minHeight: 70 }} placeholder={c.dPh} />
        <button>Add {label[1].toLowerCase()}</button>
      </form>
      <p className="muted small">Delay notifications by email or WhatsApp come in a later phase. For now use the Email tab and the &quot;itinerary update&quot; sample to tell guests to check their page.</p>
    </EventFrame>
  );
}
