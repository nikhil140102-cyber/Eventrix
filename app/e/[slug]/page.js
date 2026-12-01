import { notFound } from 'next/navigation';
import Link from 'next/link';
import Shell from '@/components/Shell.js';
import { Alert } from '@/components/ui.js';
import { registerForEvent } from '@/app/actions/register.js';
import { db } from '@/lib/db.js';
import { fmt, fmtTime } from '@/lib/format.js';

export const dynamic = 'force-dynamic';

export default async function EventPage({ params, searchParams }) {
  const { slug } = await params;
  const sp = await searchParams;
  const event = await db.one(`select * from events where slug = $1 and status in ('open','closed')`, [slug]);
  if (!event) notFound();
  const sessions = await db.rows('select * from event_sessions where event_id = $1 order by position, starts_at', [event.id]);
  const contacts = await db.rows('select * from event_contacts where event_id = $1 and group_id is null and not is_escalation order by position', [event.id]);
  const open = event.status === 'open';

  return (
    <Shell>
      <h1>{event.title}</h1>
      <p className="muted">{fmt(event.starts_at, event.timezone) || 'Date to be announced'} · {event.venue || 'Venue to be announced'}</p>
      <Alert error={sp.error} />
      {sp.registered && sp.pending ? (
        <p className="alert ok">
          Thank you. We have your registration and will email you once it is accepted. You can <Link href="/login">log in</Link> any time to see its status.
        </p>
      ) : sp.registered ? (
        <p className="alert ok">
          You are registered. <Link href="/login">Log in</Link> with your email and the password you chose to open your portal.
        </p>
      ) : null}
      <div className="card"><p>{event.description}</p></div>

      {sessions.length > 0 ? (
        <div className="card">
          <h2>Agenda</h2>
          <table>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id}><td style={{ width: 110 }}>{fmtTime(s.starts_at, event.timezone)}</td><td><b>{s.title}</b>{s.speaker ? <div className="muted small">{s.speaker}</div> : null}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {contacts.length > 0 ? (
        <div className="card">
          <h2>Need help?</h2>
          {contacts.map((c) => (
            <p key={c.id} style={{ margin: '.25rem 0' }}><b>{c.name}</b> {c.role_title ? `· ${c.role_title}` : ''}<br /><span className="muted small">{[c.phone, c.email].filter(Boolean).join(' · ')}</span></p>
          ))}
        </div>
      ) : null}

      {open ? (
        <form action={registerForEvent} className="card">
          <h2>Register</h2>
          <input type="hidden" name="slug" value={event.slug} />
          <label htmlFor="full_name">Full name</label><input id="full_name" name="full_name" required />
          <label htmlFor="email">Email</label><input id="email" name="email" type="email" required />
          <label htmlFor="phone">Phone</label><input id="phone" name="phone" />
          <label htmlFor="company">Company</label><input id="company" name="company" />
          <label htmlFor="job_title">Job title</label><input id="job_title" name="job_title" />
          <p className="muted small">Already have an Eventrix account? Enter your email and any password here. Your existing password stays the same.</p>
          <label htmlFor="password">Choose a password</label><input id="password" name="password" type="password" minLength={8} required autoComplete="new-password" />
          <label htmlFor="confirm">Confirm password</label><input id="confirm" name="confirm" type="password" minLength={8} required autoComplete="new-password" />
          <button>Register</button>
        </form>
      ) : <p className="card muted">Registration for this event is closed.</p>}
    </Shell>
  );
}
