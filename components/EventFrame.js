import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import Dash from '@/components/Dash.js';
import { Alert, Badge, PageHead } from '@/components/ui.js';
import { getCurrentUser, requireUser } from '@/lib/auth.js';
import { can } from '@/lib/permissions.js';
import { db } from '@/lib/db.js';
import { fmt, whereText } from '@/lib/format.js';
import { FEATURES, eventFeatures } from '@/lib/features.js';

// [path, label, module that must be on for the tab to show (or null), permission needed to see it (or null)]
const TABS = [
  ['', 'Details', null, null],
  ['setup', 'Setup', null, 'event.setup'],
  ['plan', 'Plan', 'plan', 'plan.manage'],
  ['checklist', 'Checklist', 'checklist', 'plan.manage'],
  ['registrations', 'Registrations', null, 'registration.view'],
  ['guests', 'Guests', null, 'guest.view'],
  ['hosts', 'Hosts', null, 'guest.view'],
  ['itinerary', 'Itinerary', 'itinerary', 'itinerary.manage'],
  ['travel', 'Guest travel', 'travel', 'travel.manage'],
  ['hotel', 'Hotel & flights', 'hotel_flight', 'travel.manage'],
  ['cab', 'Cab', 'cab', 'travel.manage'],
  ['budget', 'Budget', 'budget', 'budget.view'],
  ['documents', 'Documents', 'documents', 'document.review'],
  ['contacts', 'Contacts', 'support', 'contact.manage'],
  ['polls', 'Polls', 'polls', null],
  ['feedback', 'Feedback', 'feedback', null],
  ['email', 'Email', null, 'email.send'],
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
  const me = await getCurrentUser();
  const perms = [...new Set(TABS.map((t) => t[3]).filter(Boolean))];
  const shown = new Set((await Promise.all(perms.map(async (p) => ((me && (await can(me.id, p, event.id))) ? p : null)))).filter(Boolean));
  const base = `/admin/events/${event.slug}`;
  // A module that is switched off for this event has no tab; opening its address sends you to Setup to turn it back on.
  const gate = TABS.find(([k]) => k === tab);
  if (gate && gate[2] && !features.has(gate[2])) {
    const f = FEATURES.find((x) => x.key === gate[2]);
    redirect(`${base}/setup?error=${encodeURIComponent(`${f ? f.label : gate[1]} is switched off for this event. Turn it on below to use the ${gate[1]} tab.`)}`);
  }
  return (
    <Dash active={`event:${event.slug}`}>
      <PageHead
        crumb={<><Link href="/admin/events">Events</Link> / {event.title}</>}
        title={<>{event.title} <Badge>{event.status}</Badge></>}
        sub={`${fmt(event.starts_at, event.timezone) || 'Date to be announced'} · ${whereText(event)}`}
      >
        {event.status === 'open' ? <Link className="btn secondary small" href={`/e/${event.slug}`}>Public page</Link> : null}
        <Link className="btn secondary small" href={`/staff/${event.slug}`}>Event-day view</Link>
        <Link className="btn secondary small" href={`/reception/${event.slug}`}>Reception desk</Link>
      </PageHead>
      <nav className="tabs">
        {TABS.filter(([, , f, perm]) => (!f || features.has(f)) && (!perm || shown.has(perm))).map(([key, label]) => (
          <Link key={key} href={key ? `${base}/${key}` : base} className={`tab${key === tab ? ' act' : ''}`}>{label}</Link>
        ))}
      </nav>
      <Alert error={sp.error} notice={sp.notice} />
      {children}
    </Dash>
  );
}
