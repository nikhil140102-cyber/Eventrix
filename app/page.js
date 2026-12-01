import { redirect } from 'next/navigation';
import Link from 'next/link';
import Shell from '@/components/Shell.js';
import { db } from '@/lib/db.js';
import { formatLabel, whereText } from '@/lib/format.js';
import { getCurrentUser, homePathFor } from '@/lib/auth.js';

export const dynamic = 'force-dynamic';

const day = (d, tz, opt) => new Date(d).toLocaleDateString('en-IN', { timeZone: tz || 'Asia/Kolkata', ...opt });

// Before login the home page shows the open events as cards; a card opens the event's public page with all its details.
// Signed-in people go straight to their own home. Public event pages (/e/<slug>) stay open so registration links keep working.
export default async function Home() {
  const user = await getCurrentUser();
  if (!user) {
    const events = await db.rows(
      `select slug, title, description, venue, format, starts_at, timezone from events where status = 'open' order by starts_at nulls last, title`
    );
    return (
      <Shell wide>
        <section className="hero">
          <h1>Upcoming events</h1>
          <p className="muted">Pick an event to see everything about it and register. Team members and guests with an account can <Link href="/login">log in</Link>.</p>
        </section>
        {events.length === 0 ? <div className="card"><p className="muted" style={{ margin: 0 }}>No events are open for registration right now. Please check back soon.</p></div> : (
          <div className="pubgrid">
            {events.map((e) => (
              <Link key={e.slug} href={`/e/${e.slug}`} className="pcard">
                <span className="pdate">
                  {e.starts_at ? <><b>{day(e.starts_at, e.timezone, { day: 'numeric' })}</b><i>{day(e.starts_at, e.timezone, { month: 'short' })}</i></> : <b>TBA</b>}
                </span>
                <span className="pbody">
                  <strong>{e.title}</strong>
                  <small className="muted">{e.starts_at ? `${day(e.starts_at, e.timezone, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })} · ` : ''}{whereText(e)}</small>
                  {e.description ? <span className="pdesc">{e.description}</span> : null}
                  <span className="pmeta"><em>{formatLabel(e.format).split(' (')[0]}</em><span className="pgo">View details &rarr;</span></span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </Shell>
    );
  }
  if (user.must_change_password) redirect('/change-password');
  const path = await homePathFor(user.id);
  if (path !== '/') redirect(path);
  return (
    <Shell>
      <div className="card narrow">
        <h1>No access yet</h1>
        <p className="muted">You are signed in, but your account has no events or tools assigned. Ask an organiser to add you.</p>
      </div>
    </Shell>
  );
}
