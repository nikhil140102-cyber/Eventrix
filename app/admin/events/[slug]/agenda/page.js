import EventFrame, { Hid, loadAdminEvent } from '@/components/EventFrame.js';
import * as A from '@/app/actions/admin.js';
import { db } from '@/lib/db.js';
import { toInput } from '@/lib/format.js';

export const dynamic = 'force-dynamic';

export default async function AgendaTab({ params, searchParams }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { event: e } = await loadAdminEvent(slug, 'event.edit');
  const sessions = await db.rows('select * from event_sessions where event_id = $1 order by position, starts_at', [e.id]);
  return (
    <EventFrame event={e} tab="agenda" sp={sp}>
      <div className="card tight">
        <div className="toolbar"><b>Agenda</b><span className="muted small">Edit any row and press Save. Times are in IST. Lower numbers show first.</span></div>
        <table className="tbl-pad">
          <thead><tr><th style={{ width: 70 }}>Order</th><th>Session</th><th>Speaker</th><th>Starts</th><th>Ends</th><th>Actions</th></tr></thead>
          <tbody>
            {sessions.map((s) => {
              const fid = `s-${s.id}`;
              return (
                <tr key={s.id}>
                  <td><input form={fid} name="position" type="number" defaultValue={s.position} /></td>
                  <td style={{ minWidth: 240 }}><input form={fid} name="title" defaultValue={s.title} style={{ fontWeight: 600 }} /></td>
                  <td><input form={fid} name="speaker" defaultValue={s.speaker} /></td>
                  <td><input form={fid} name="starts_at" type="datetime-local" defaultValue={toInput(s.starts_at)} /></td>
                  <td><input form={fid} name="ends_at" type="datetime-local" defaultValue={toInput(s.ends_at)} /></td>
                  <td><div className="stack">
                    <form id={fid} action={A.updateSession}><Hid eventId={e.id} tab="agenda" id={s.id} /><button className="small">Save</button></form>
                    <form action={A.deleteSession}><Hid eventId={e.id} tab="agenda" id={s.id} /><button className="small danger">Remove</button></form>
                  </div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {sessions.length === 0 ? <div className="empty">No sessions yet.</div> : null}
      </div>
      <form action={A.addSession} className="card">
        <h2>Add a session</h2>
        <Hid eventId={e.id} tab="agenda" />
        <div className="form-grid">
          <div><label htmlFor="s_title">Session title</label><input id="s_title" name="title" required /></div>
          <div><label htmlFor="s_speaker">Speaker</label><input id="s_speaker" name="speaker" /></div>
          <div><label htmlFor="s_start">Starts</label><input id="s_start" name="starts_at" type="datetime-local" /></div>
          <div><label htmlFor="s_end">Ends</label><input id="s_end" name="ends_at" type="datetime-local" /></div>
        </div>
        <button>Add session</button>
      </form>
    </EventFrame>
  );
}
