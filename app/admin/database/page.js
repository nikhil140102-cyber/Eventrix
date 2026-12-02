import Link from 'next/link';
import Dash from '@/components/Dash.js';
import { Alert, Badge, PageHead, Stat } from '@/components/ui.js';
import { setDoNotContact } from '@/app/actions/people.js';
import { guard, url } from '@/lib/guard.js';
import { can } from '@/lib/permissions.js';
import { db } from '@/lib/db.js';
import { fmtDay } from '@/lib/format.js';
import { PAGE_SIZE, findPeople, parseFilters, peopleStats } from '@/lib/people.js';

export const dynamic = 'force-dynamic';

// The People database: everyone who ever registered or sat on a guest list, one row per email, for promotions and follow-ups.
export default async function DatabasePage({ searchParams }) {
  const sp = await searchParams;
  const user = await guard('database.view');
  const f = parseFilters(sp);
  const [{ rows, total }, stats, events, canExport] = await Promise.all([
    findPeople(f),
    peopleStats(),
    db.rows('select slug, title from events order by starts_at desc nulls last'),
    can(user.id, 'database.export'),
  ]);

  const keep = { q: f.q, event: f.event, source: f.source, attended: f.attended, contact: f.contact };
  const here = url('/admin/database', { ...keep, page: f.page > 1 ? f.page : '' });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const exportHref = url('/admin/database/export', keep);

  return (
    <Dash active="database">
      <PageHead title="People database" sub="Everyone who registered for an event or was on a guest list, in one place. Filter it, download it, and use it for promotions." />
      <Alert error={sp.error} notice={sp.notice} />

      <div className="grid stats">
        <Stat value={stats.total} label="People" note="one row per email" />
        <Stat value={stats.registered} label="Registered at least once" />
        <Stat value={stats.guests_only} label="Guest list only" />
        <Stat value={stats.attended} label="Have attended" />
        <Stat value={stats.dnc} label="Do not contact" tone={stats.dnc ? 'amber' : undefined} />
      </div>

      <div className="card tight">
        <form className="toolbar" method="get">
          <input className="search" name="q" defaultValue={f.q} placeholder="Search name, email or company" />
          <select name="event" defaultValue={f.event} style={{ width: 'auto' }}>
            <option value="">Any event</option>
            {events.map((e) => <option key={e.slug} value={e.slug}>{e.title}</option>)}
          </select>
          <select name="source" defaultValue={f.source} style={{ width: 'auto' }}>
            <option value="">Registered or guest</option>
            <option value="registered">Registered</option>
            <option value="guest">On a guest list</option>
            <option value="both">Both</option>
          </select>
          <select name="attended" defaultValue={f.attended} style={{ width: 'auto' }}>
            <option value="">Attended or not</option>
            <option value="yes">Has attended</option>
            <option value="never">Never attended</option>
          </select>
          <select name="contact" defaultValue={f.contact} style={{ width: 'auto' }}>
            <option value="ok">Can be contacted</option>
            <option value="dnc">Do not contact</option>
            <option value="all">Everyone</option>
          </select>
          <button className="secondary small">Filter</button>
          {f.q || f.event || f.source || f.attended || f.contact !== 'ok' ? <Link className="muted small" href="/admin/database">Clear</Link> : null}
          <span className="tb-right">
            <span className="muted small">{total} {total === 1 ? 'person' : 'people'}</span>
            {canExport ? <Link className="btn secondary small" href={exportHref}>Download CSV</Link> : null}
          </span>
        </form>

        <table className="tbl-pad sticky-first wide-tbl">
          <thead><tr><th>Name</th><th>Phone</th><th>Company</th><th>Where from</th><th>Events</th><th>Last event</th><th>Contact</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.email_key}>
                <td style={{ minWidth: 200 }}><b>{r.full_name || '—'}</b><div className="muted small">{r.email}</div></td>
                <td className="nowrap">{r.phone || <span className="muted">—</span>}</td>
                <td>{r.company || <span className="muted">—</span>}{r.job_title ? <div className="muted small">{r.job_title}</div> : null}</td>
                <td>
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    {r.registered ? <Badge tone="indigo">Registered</Badge> : null}
                    {r.guest ? <Badge>Guest list</Badge> : null}
                  </div>
                </td>
                <td title={r.titles}>
                  <b>{r.events}</b> {r.events === 1 ? 'event' : 'events'}
                  <div className="muted small">{r.attended ? `${r.attended} attended` : 'not attended yet'}</div>
                </td>
                <td className="muted small nowrap">{r.last_event_at ? fmtDay(r.last_event_at) : '—'}</td>
                <td>
                  <form action={setDoNotContact}>
                    <input type="hidden" name="email" value={r.email} />
                    <input type="hidden" name="return_to" value={here} />
                    <input type="hidden" name="do_not_contact" value={r.do_not_contact ? '0' : '1'} />
                    {r.do_not_contact ? <Badge tone="amber">Do not contact</Badge> : null}
                    <button className="small secondary" style={{ marginTop: r.do_not_contact ? 6 : 0 }}>{r.do_not_contact ? 'Allow contact' : 'Do not contact'}</button>
                  </form>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 28 }}>No one matches this filter.</td></tr> : null}
          </tbody>
        </table>

        {pages > 1 ? (
          <div className="toolbar" style={{ borderTop: '1px solid var(--line)', borderBottom: 0 }}>
            {f.page > 1 ? <Link className="btn secondary small" href={url('/admin/database', { ...keep, page: f.page - 1 > 1 ? f.page - 1 : '' })}>← Previous</Link> : null}
            <span className="muted small">Page {f.page} of {pages}</span>
            {f.page < pages ? <Link className="btn secondary small" href={url('/admin/database', { ...keep, page: f.page + 1 })}>Next →</Link> : null}
          </div>
        ) : null}
      </div>

      <div className="card flat">
        <b>Using this for promotions</b>
        <p className="muted small" style={{ marginBottom: 0 }}>
          Cancelled and rejected registrations are not listed, and guests without an email address{stats.noEmail ? ` (${stats.noEmail} right now)` : ''} cannot be contacted, so they are left out.
          The CSV holds exactly what the current filter shows. Someone marked &quot;Do not contact&quot; is hidden by default and left out of the CSV, across every event. Only send promotions to people who agreed to hear from you, and include a way to opt out.
        </p>
      </div>
    </Dash>
  );
}
