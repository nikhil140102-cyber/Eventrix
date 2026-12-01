import Link from 'next/link';
import Dash from '@/components/Dash.js';
import { Alert, Badge, PageHead, Progress } from '@/components/ui.js';
import { createEvent } from '@/app/actions/admin.js';
import { guard } from '@/lib/guard.js';
import { can } from '@/lib/permissions.js';
import { db } from '@/lib/db.js';
import { fmt } from '@/lib/format.js';
import { KINDS } from '@/lib/features.js';

export const dynamic = 'force-dynamic';

export default async function EventsList({ searchParams }) {
  const sp = await searchParams;
  const user = await guard('event.edit', null);
  const events = await db.rows('select d.*, p.stages, p.tasks, p.done_tasks from v_event_dashboard d join v_event_plan p on p.event_id = d.event_id order by d.starts_at nulls last');
  const canCreate = await can(user.id, 'event.create');
  return (
    <Dash active="events">
      <PageHead title="Events" sub="Create an event, then work through its plan stage by stage.">{canCreate ? <a className="btn" href="#new" style={{ marginTop: 0 }}>+ New event</a> : null}</PageHead>
      <Alert error={sp.error} notice={sp.notice} />
      <div className="grid two">
        {events.map((e) => (
          <Link key={e.event_id} href={`/admin/events/${e.slug}`} style={{ color: 'inherit', textDecoration: 'none' }}>
            <div className="card hover flat">
              <div className="row between"><h2 style={{ margin: 0 }}>{e.title}</h2><Badge>{e.status}</Badge></div>
              <p className="muted small">{e.starts_at ? fmt(e.starts_at) : 'Date to be announced'}</p>
              <div className="row" style={{ gap: 22, margin: '12px 0' }}>
                <div><b className="big">{e.registrations}</b><div className="muted small">registered</div></div>
                <div><b className="big">{e.attended}</b><div className="muted small">checked in</div></div>
                <div><b className="big">{e.done_tasks}/{e.tasks}</b><div className="muted small">plan tasks</div></div>
              </div>
              {e.tasks ? <Progress value={e.done_tasks} max={e.tasks} /> : null}
            </div>
          </Link>
        ))}
      </div>
      {canCreate ? (
        <form action={createEvent} className="card" id="new">
          <h2>New event</h2>
          <div className="form-grid">
            <div><label htmlFor="title">Title</label><input id="title" name="title" required /></div>
            <div><label htmlFor="slug">Web address (optional)</label><input id="slug" name="slug" placeholder="my-event-2027" /></div>
            <div><label htmlFor="starts_at">Starts (IST)</label><input id="starts_at" name="starts_at" type="datetime-local" /></div>
            <div><label htmlFor="ends_at">Ends (IST)</label><input id="ends_at" name="ends_at" type="datetime-local" /></div>
            <div><label htmlFor="venue">Venue</label><input id="venue" name="venue" /></div>
            <div><label htmlFor="capacity">Capacity (places)</label><input id="capacity" name="capacity" type="number" min="0" /></div>
            <div><label htmlFor="kind">Kind of event</label><select id="kind" name="kind" defaultValue="mice">{KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select></div>
          </div>
          <label htmlFor="description">Description</label><textarea id="description" name="description" />
          <button>Create event</button>
        </form>
      ) : null}
    </Dash>
  );
}
