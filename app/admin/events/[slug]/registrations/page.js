import Link from 'next/link';
import EventFrame, { Hid, loadAdminEvent } from '@/components/EventFrame.js';
import { Badge } from '@/components/ui.js';
import * as A from '@/app/actions/admin.js';
import { approveAllPending, decideRegistration } from '@/app/actions/approvals.js';
import { importRegistrations } from '@/app/actions/imports.js';
import ImportCard from '@/components/ImportCard.js';
import { toggleCheckIn } from '@/app/actions/staff.js';
import { can } from '@/lib/permissions.js';
import { db } from '@/lib/db.js';
import { fmt } from '@/lib/format.js';

export const dynamic = 'force-dynamic';
const STATUSES = ['pending', 'confirmed', 'waitlisted', 'cancelled', 'attended', 'rejected'];
const PAGE = 50;

export default async function RegistrationsTab({ params, searchParams }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { event: e, user } = await loadAdminEvent(slug, 'registration.view');
  const [manage, exportCsv, resend, checkin, approve] = await Promise.all(
    ['registration.manage', 'registration.export', 'registration.resend_login', 'registration.checkin', 'registration.approve'].map((p) => can(user.id, p, e.id))
  );
  const groups = await db.rows('select id, name from event_groups where event_id = $1 order by position, created_at', [e.id]);
  const pendingCount = (await db.one(`select count(*)::int as n from registrations where event_id = $1 and status = 'pending'`, [e.id])).n;
  const q = String(sp.q || '').trim();
  const status = STATUSES.includes(sp.status) ? sp.status : '';
  const page = Math.max(1, Number(sp.page) || 1);
  const where = `r.event_id = $1 and ($2 = '' or r.status = $2) and ($3 = '' or u.full_name ilike $4 or u.email ilike $4 or u.company ilike $4)`;
  const args = [e.id, status, q, `%${q}%`];
  const total = (await db.one(`select count(*)::int as n from registrations r join users u on u.id = r.user_id where ${where}`, args)).n;
  const regs = await db.rows(
    `select r.id, r.status, r.group_id, r.created_at, u.id as user_id, u.full_name, u.email, u.company, u.phone, u.job_title, u.last_login_at
       from registrations r join users u on u.id = r.user_id where ${where} order by r.created_at desc limit ${PAGE} offset ${(page - 1) * PAGE}`,
    args
  );
  const here = `/admin/events/${e.slug}/registrations`;
  const qs = (p) => `${here}?${new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}), ...p })}`;

  return (
    <EventFrame event={e} tab="registrations" sp={sp}>
      {manage ? <ImportCard event={e} kind="registrations" action={importRegistrations} importId={sp.import} /> : null}
      {approve && pendingCount > 0 ? (
        <div className="card flat row between">
          <div><b>{pendingCount} {pendingCount === 1 ? 'registration is' : 'registrations are'} waiting for approval.</b><div className="muted small">Accepting sends the access email with a calendar invite. Rejecting tells them politely.</div></div>
          <form action={approveAllPending}><Hid eventId={e.id} tab="registrations" /><button style={{ marginTop: 0 }}>Accept all {pendingCount}</button></form>
        </div>
      ) : null}
      <div className="card tight">
        <form className="toolbar" method="get">
          <input className="search" name="q" defaultValue={q} placeholder="Search name, email or company" />
          <select name="status" defaultValue={status} style={{ width: 'auto' }}><option value="">All statuses</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
          <button className="secondary small">Filter</button>
          <span style={{ marginLeft: 'auto' }} className="muted small">{total} {total === 1 ? 'person' : 'people'}</span>
          {exportCsv ? <Link className="btn secondary small" href={`${here.replace('/registrations', '')}/export`}>Download CSV</Link> : null}
        </form>
        <table className="tbl-pad">
          <thead><tr><th>Name</th><th>Email</th><th>Company</th><th>Phone</th><th>Status</th>{groups.length ? <th>Group</th> : null}<th>Check-in</th><th>Last login</th><th>Actions</th></tr></thead>
          <tbody>
            {regs.map((r) => {
              const fid = `r-${r.id}`;
              return (
                <tr key={r.id}>
                  <td style={{ minWidth: 200 }}>
                    <input form={fid} name="full_name" defaultValue={r.full_name} style={{ fontWeight: 600 }} disabled={!manage} />
                  </td>
                  <td className="small" style={{ wordBreak: 'break-all' }}>{r.email}</td>
                  <td><input form={fid} name="company" defaultValue={r.company || ''} disabled={!manage} /></td>
                  <td><input form={fid} name="phone" defaultValue={r.phone || ''} disabled={!manage} /><input form={fid} type="hidden" name="job_title" value={r.job_title || ''} /></td>
                  <td>{manage ? <select form={fid} name="status" defaultValue={r.status}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select> : <Badge>{r.status}</Badge>}</td>
                  {groups.length ? <td>{manage ? <select form={fid} name="group_id" defaultValue={r.group_id || ''}><option value="">–</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select> : <span className="muted small">{groups.find((g) => g.id === r.group_id)?.name || '–'}</span>}</td> : null}
                  <td>
                    {checkin && ['confirmed', 'attended'].includes(r.status) ? (
                      <form action={toggleCheckIn}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="return_to" value={here} />
                        <button className={`small ${r.status === 'attended' ? '' : 'secondary'}`}>{r.status === 'attended' ? '✓ In' : 'Check in'}</button></form>
                    ) : <span className="muted small">{r.status === 'attended' ? '✓ In' : '—'}</span>}
                  </td>
                  <td className="muted small nowrap">{r.last_login_at ? fmt(r.last_login_at) : 'Never'}</td>
                  <td>
                    <div className="stack">
                      {manage ? <form id={fid} action={A.updateRegistration}><Hid eventId={e.id} tab="registrations" id={r.id} /><button className="small">Save</button></form> : null}
                      {approve && ['pending', 'waitlisted', 'rejected'].includes(r.status) ? <form action={decideRegistration}><Hid eventId={e.id} tab="registrations" id={r.id} extra={{ decision: 'approve' }} /><button className="small">Accept</button></form> : null}
                      {approve && ['pending', 'waitlisted', 'confirmed'].includes(r.status) ? <form action={decideRegistration}><Hid eventId={e.id} tab="registrations" id={r.id} extra={{ decision: 'reject' }} /><button className="small secondary">Reject</button></form> : null}
                      {resend ? <form action={A.resendLogin}><Hid eventId={e.id} tab="registrations" extra={{ user_id: r.user_id }} /><button className="small secondary">Resend login</button></form> : null}
                      {manage ? <form action={A.removeRegistration}><Hid eventId={e.id} tab="registrations" id={r.id} /><button className="small danger">Remove</button></form> : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {regs.length === 0 ? <div className="empty">No registrations match.</div> : null}
        {total > PAGE ? (
          <div className="toolbar" style={{ borderTop: '1px solid var(--line)', borderBottom: 0 }}>
            {page > 1 ? <Link className="btn secondary small" href={qs({ page: page - 1 })}>← Previous</Link> : null}
            <span className="muted small">Page {page} of {Math.ceil(total / PAGE)}</span>
            {page * PAGE < total ? <Link className="btn secondary small" href={qs({ page: page + 1 })}>Next →</Link> : null}
          </div>
        ) : null}
      </div>

      {manage ? (
        <form action={A.addRegistration} className="card">
          <h2>Add a registration</h2>
          <p className="muted small">For people who register by phone or at the desk. New people get a temporary login by email, or set a password here and tell them yourself.</p>
          <Hid eventId={e.id} tab="registrations" />
          <div className="form-grid">
            <div><label htmlFor="a_name">Full name</label><input id="a_name" name="full_name" required /></div>
            <div><label htmlFor="a_email">Email</label><input id="a_email" name="email" type="email" required /></div>
            <div><label htmlFor="a_phone">Phone</label><input id="a_phone" name="phone" /></div>
            <div><label htmlFor="a_company">Company</label><input id="a_company" name="company" /></div>
            <div><label htmlFor="a_job">Job title</label><input id="a_job" name="job_title" /></div>
            <div><label htmlFor="a_pw">Password (optional)</label><input id="a_pw" name="password" type="text" minLength={8} autoComplete="off" placeholder="Leave empty to email a temporary one" /></div>
            <div><label htmlFor="a_status">Status</label><select id="a_status" name="status" defaultValue="confirmed">{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></div>
          </div>
          <button>Add registration</button>
        </form>
      ) : null}
    </EventFrame>
  );
}
