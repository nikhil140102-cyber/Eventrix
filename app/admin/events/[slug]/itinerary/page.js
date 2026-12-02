import EventFrame, { Hid, loadAdminEvent } from '@/components/EventFrame.js';
import Act from '@/components/Act.js';
import * as S from '@/app/actions/setup.js';
import { importItinerary } from '@/app/actions/imports.js';
import SheetImport from '@/components/SheetImport.js';
import { db } from '@/lib/db.js';
import { toInput } from '@/lib/format.js';

export const dynamic = 'force-dynamic';
const TYPES = ['pickup', 'transfer', 'flight', 'hotel', 'meal', 'session', 'other'];

export default async function ItineraryTab({ params, searchParams }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { event: e } = await loadAdminEvent(slug, 'itinerary.manage');
  const [items, groups, guests] = await Promise.all([
    db.rows(
      `select i.*, u.full_name as guest, g.name as group_name from itinerary_items i
         left join users u on u.id = i.user_id left join event_groups g on g.id = i.group_id
        where i.event_id = $1 order by i.starts_at nulls last, i.created_at`,
      [e.id]
    ),
    db.rows('select id, name from event_groups where event_id = $1 order by position', [e.id]),
    db.rows(`select u.id, u.full_name, u.email from registrations r join users u on u.id = r.user_id where r.event_id = $1 and r.status in ('confirmed','attended') order by u.full_name limit 300`, [e.id]),
  ]);
  return (
    <EventFrame event={e} tab="itinerary" sp={sp}>
      <SheetImport action={importItinerary} fields={{ event_id: e.id }} sampleBase={`/admin/events/${e.slug}/template?kind=itinerary`}
        title="Import the itinerary from Excel" help="One item per row: Type, Title, Starts, Ends, Where, Notes. Imported items are for everyone; give one to a guest or group afterwards. Only Title is required." />
      <div className="card tight">
        <div className="toolbar"><b>Itinerary</b><span className="muted small">What guests see in their timeline : airport pickups, transfers, meals. Each item is for everyone, one group or one guest. Times are IST.</span></div>
        <table className="tbl-pad sticky-first">
          <thead><tr><th>Type</th><th>Title</th><th>Starts</th><th>Ends</th><th>Where</th><th>Notes</th><th>For</th><th className="sticky-act">Actions</th></tr></thead>
          <tbody>
            {items.map((i) => {
              const fid = `i-${i.id}`;
              return (
                <tr key={i.id}>
                  <td><select form={fid} name="type" defaultValue={i.type}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></td>
                  <td style={{ minWidth: 170 }}><input form={fid} name="title" defaultValue={i.title} style={{ fontWeight: 600 }} /></td>
                  <td><input form={fid} name="starts_at" type="datetime-local" defaultValue={toInput(i.starts_at)} /></td>
                  <td><input form={fid} name="ends_at" type="datetime-local" defaultValue={toInput(i.ends_at)} /></td>
                  <td><input form={fid} name="location" defaultValue={i.location} /></td>
                  <td style={{ minWidth: 180 }}><input form={fid} name="notes" defaultValue={i.notes} /></td>
                  <td className="muted small">{i.user_id ? i.guest || 'One guest' : i.group_id ? `Group: ${i.group_name}` : 'Everyone'}</td>
                  <td className="sticky-act"><div className="stack">
                    <form id={fid} action={S.updateItineraryItem}><Hid eventId={e.id} tab="itinerary" id={i.id} /><Act k="save" /></form>
                    <form action={S.deleteItineraryItem}><Hid eventId={e.id} tab="itinerary" id={i.id} /><Act k="remove" /></form>
                  </div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {items.length === 0 ? <div className="empty">No itinerary items yet.</div> : null}
      </div>
      <form action={S.addItineraryItem} className="card">
        <h2>Add an item</h2>
        <Hid eventId={e.id} tab="itinerary" />
        <div className="form-grid">
          <div><label htmlFor="it_type">Type</label><select id="it_type" name="type" defaultValue="pickup">{TYPES.map((t) => <option key={t}>{t}</option>)}</select></div>
          <div><label htmlFor="it_title">Title</label><input id="it_title" name="title" required placeholder="Airport pickup, Jaipur T2" /></div>
          <div><label htmlFor="it_start">Starts</label><input id="it_start" name="starts_at" type="datetime-local" /></div>
          <div><label htmlFor="it_end">Ends</label><input id="it_end" name="ends_at" type="datetime-local" /></div>
          <div><label htmlFor="it_loc">Where</label><input id="it_loc" name="location" /></div>
          <div><label htmlFor="it_notes">Notes</label><input id="it_notes" name="notes" /></div>
          <div><label htmlFor="it_who">For</label><select id="it_who" name="who" defaultValue="all"><option value="all">Everyone</option><option value="group">One group</option><option value="guest">One guest</option></select></div>
          <div><label htmlFor="it_group">Group (if &quot;One group&quot;)</label><select id="it_group" name="group_id" defaultValue=""><option value="">–</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div>
          <div><label htmlFor="it_guest">Guest (if &quot;One guest&quot;)</label><select id="it_guest" name="user_id" defaultValue=""><option value="">–</option>{guests.map((g) => <option key={g.id} value={g.id}>{g.full_name || g.email}</option>)}</select></div>
        </div>
        <button>Add to itinerary</button>
      </form>
    </EventFrame>
  );
}
