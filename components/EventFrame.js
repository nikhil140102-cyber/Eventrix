import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import Dash from '@/components/Dash.js';
import { Alert, Badge, PageHead } from '@/components/ui.js';
import { requireUser } from '@/lib/auth.js';
import { can } from '@/lib/permissions.js';
import { db } from '@/lib/db.js';
import { fmt, whereText } from '@/lib/format.js';
import { eventFeatures } from '@/lib/features.js';

// [path, label, feature that must be on for the tab to show (or null)]
const TABS = [
  ['', 'Details', null],
  ['setup', 'Setup', null],
  ['plan', 'Plan', null],
  ['checklist', 'Checklist', 'checklist'],
  ['registrations', 'Registrations', null],
  ['guests', 'Guests', null],
  ['hosts', 'Hosts', null],
  ['itinerary', 'Itinerary', null],
  ['agenda', 'Agenda', null],
  ['travel', 'Travel', 'travel'],
  ['documents', 'Documents', 'documents'],
  ['contacts', 'Contacts', null],
  ['polls', 'Polls', null],
  ['feedback', 'Feedback', null],
  ['email', 'Email', null],
];

// Hidden fields every event form sends so the action knows the event and which tab to return to.
export function Hid({ eventId, tab = '', id, extra = {} }) {
  return (
    <>
      <input type="hidden" name="event_id" value={eventId} />
      <input type="hidden" name="tab" value={tab} />
      {id ? <input type="hidden" name="id" value={id} /> : null}
      {Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
    </>
  );
}

// Loads the event for an admin page and checks access. Call it first, then query the tab's data.
export async function loadAdminEvent(slug, need) {
  const user = await requireUser();
  const event = await db.one('select * from events where slug = $1', [slug]);
  if (!event) notFound();
  if (!(await can(user.id, 'event.edit', event.id))) redirect('/forbidden');
  if (need && !(await can(user.id, need, event.id))) redirect('/forbidden');
  return { user, event };
}

// Frame for every tab of an event in the admin area: header, tabs and alerts around the tab content.
export default async function EventFrame({ event, tab = '', sp = {}, children }) {
  const features = await eventFeatures(event.id);
  const base = `/admin/events/${event.slug}`;
  return (
    <Dash active={`event:${event.slug}`}>
      <PageHead
        crumb={<><Link href="/admin/events">Events</Link> / {event.title}</>}
        title={<>{event.title} <Badge>{event.status}</Badge></>}
        sub={`${fmt(event.starts_at, event.timezone) || 'Date to be announced'} · ${whereText(event)}`}
      >
        {event.status === 'open' ? <Link className="btn secondary small" href={`/e/${event.slug}`}>Public page</Link> : null}
        <Link className="btn secondary small" href={`/staff/${event.slug}`}>Event-day view</Link>
      </PageHead>
      <nav className="tabs">
        {TABS.filter(([, , f]) => !f || features.has(f) || f === tab).map(([key, label]) => (
          <Link key={key} href={key ? `${base}/${key}` : base} className={`tab${key === tab ? ' act' : ''}`}>{label}</Link>
        ))}
      </nav>
      <Alert error={sp.error} notice={sp.notice} />
      {children}
    </Dash>
  );
}
