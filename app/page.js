import Link from 'next/link';
import Shell from '@/components/Shell.js';
import { Badge } from '@/components/ui.js';
import { db } from '@/lib/db.js';
import { fmt } from '@/lib/format.js';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const events = await db.rows(`select slug, title, description, venue, starts_at, timezone, status from events where status = 'open' order by starts_at nulls last`);
  return (
    <Shell>
      <div className="hero">
        <h1>Upcoming events</h1>
        <p className="muted">Register to get your login by email, then use the portal for the agenda, guest list, polls and feedback.</p>
      </div>
      {events.length === 0 ? <p className="card muted">No events are open for registration right now.</p> : null}
      {events.map((e) => (
        <div key={e.slug} className="card">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0 }}>{e.title}</h2>
            <Badge>{e.status}</Badge>
          </div>
          <p className="muted">{fmt(e.starts_at, e.timezone) || 'Date to be announced'} · {e.venue || 'Venue to be announced'}</p>
          <p>{e.description}</p>
          <Link className="btn" href={`/e/${e.slug}`}>View and register</Link>
        </div>
      ))}
    </Shell>
  );
}
