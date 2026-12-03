import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import Dash from '@/components/Dash.js';
import { Alert, Badge, PageHead, Progress, Stat } from '@/components/ui.js';
import { requireUser } from '@/lib/auth.js';
import { can } from '@/lib/permissions.js';
import { db } from '@/lib/db.js';
import { fmt, whereText } from '@/lib/format.js';
import { toggleArrival, scanArrival } from '@/app/actions/staff.js';
import QrScanner from '@/components/QrScanner.js';

export const dynamic = 'force-dynamic';

const SHOWS = [['all', 'Everyone'], ['todo', 'Still to arrive'], ['in', 'Arrived'], ['guest', 'Guests'], ['host', 'Hosts']];

// The welcome desk on the event day: every guest and host of the event, one big button each to mark them arrived.
// Only names, companies and designations are shown here, no emails or phone numbers.
export default async function ReceptionEvent({ params, searchParams }) {
  const { slug } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  const event = await db.one('select id, slug, title, status, starts_at, timezone, venue, format, online_url from events where slug = $1', [slug]);
  if (!event) notFound();
  if (!(await can(user.id, 'reception.desk', event.id))) redirect('/forbidden');

  const q = String(sp.q || '').trim().slice(0, 80);
  const show = SHOWS.some(([k]) => k === sp.show) ? sp.show : 'all';
  const everyone = await db.rows(
    `select id, full_name, company, designation, side, status from guests
      where event_id = $1 and ($2 = '' or full_name ilike $3 or company ilike $3)
      order by (status = 'attended'), full_name`,
    [event.id, q, `%${q}%`]
  );
  const all = await db.rows('select side, status from guests where event_id = $1', [event.id]);
  const arrived = all.filter((g) => g.status === 'attended').length;
  const hostsIn = all.filter((g) => g.side === 'host' && g.status === 'attended').length;
  const hostsAll = all.filter((g) => g.side === 'host').length;
  const rows = everyone.filter((g) => (show === 'todo' ? g.status !== 'attended' : show === 'in' ? g.status === 'attended' : show === 'guest' ? g.side === 'guest' : show === 'host' ? g.side === 'host' : true));
  const here = `/reception/${event.slug}`;
  const href = (s) => `${here}?${new URLSearchParams({ ...(q ? { q } : {}), show: s })}`;

  return (
    <Dash active={`event:${event.slug}`}>
      <PageHead crumb={<><Link href="/reception">Reception desk</Link> / {event.title}</>} title={event.title} sub={`${fmt(event.starts_at, event.timezone) || 'Date to be announced'} · ${whereText(event)}`} />
      <Alert error={sp.error} notice={sp.notice} />
      <div className="grid stats">
        <Stat value={arrived} label="Arrived" note={all.length ? `${Math.round((arrived * 100) / all.length)}% of ${all.length}` : null} />
        <Stat value={all.length - arrived} label="Still to arrive" />
        <Stat value={`${hostsIn}/${hostsAll}`} label="Hosts arrived" />
      </div>
      <div className="card flat"><Progress value={arrived} max={all.length} /></div>
      <QrScanner slug={event.slug} scan={scanArrival} />

      <div className="card tight">
        <form className="toolbar" method="get">
          <input className="search" name="q" defaultValue={q} placeholder="Find a name or company" autoComplete="off" />
          <input type="hidden" name="show" value={show} />
          <button className="secondary small" style={{ marginTop: 0 }}>Search</button>
          {q ? <Link className="muted small" href={href(show).replace(/q=[^&]*&?/, '')}>Clear</Link> : null}
        </form>
        <div className="chips-row no-print">{SHOWS.map(([k, l]) => <Link key={k} href={href(k)} className={`chip-link${show === k ? ' act' : ''}`}>{l}</Link>)}</div>
        <table className="tbl-pad desk">
          <thead><tr><th>Name</th><th>Company</th><th>Type</th><th className="right" /></tr></thead>
          <tbody>{rows.map((g) => (
            <tr key={g.id} className={g.status === 'attended' ? 'picked' : ''}>
              <td><b>{g.full_name}</b>{g.designation ? <div className="muted small">{g.designation}</div> : null}</td>
              <td className="muted">{g.company}</td>
              <td><Badge tone={g.side === 'host' ? 'indigo' : 'grey'}>{g.side === 'host' ? 'Host' : 'Guest'}</Badge></td>
              <td className="right">
                {g.status === 'not_attended' ? <span className="muted small">Marked not attending</span> : (
                  <form action={toggleArrival}>
                    <input type="hidden" name="id" value={g.id} /><input type="hidden" name="return_to" value={here} /><input type="hidden" name="q" value={q} /><input type="hidden" name="show" value={show} />
                    <button className={`desk-btn${g.status === 'attended' ? ' secondary' : ''}`}>{g.status === 'attended' ? '✓ Arrived · Undo' : 'Mark arrived'}</button>
                  </form>
                )}
              </td>
            </tr>
          ))}</tbody>
        </table>
        {rows.length === 0 ? <div className="empty">{all.length === 0 ? 'No guests on the list yet.' : 'No one matches.'}</div> : null}
      </div>
    </Dash>
  );
}
