import Link from 'next/link';
import { redirect } from 'next/navigation';
import Dash from '@/components/Dash.js';
import { Badge, PageHead } from '@/components/ui.js';
import { requireUser } from '@/lib/auth.js';
import { userPermissions } from '@/lib/permissions.js';
import { db } from '@/lib/db.js';
import { fmt } from '@/lib/format.js';

export const dynamic = 'force-dynamic';

export default async function PortalHome() {
  const user = await requireUser();
  if (!(await userPermissions(user.id)).has('portal.view')) redirect('/forbidden');
  const events = await db.rows(
    `select * from v_attendee_portal where user_id = $1 and registration_status <> 'cancelled' order by starts_at nulls last`,
    [user.id]
  );
  return (
    <Dash active="portal">
      <PageHead title="My events" sub={`Hello ${user.full_name || user.email}. Your registrations are below.`}>
        <Link className="btn secondary small" href="/">Browse more events</Link>
      </PageHead>
      {events.length === 0 ? <p className="card muted">You are not registered for any events yet. <Link href="/">Browse events</Link>.</p> : null}
      <div className="grid two">
        {events.map((e) => (
          <Link key={e.registration_id} href={`/portal/${e.slug}`} style={{ color: 'inherit', textDecoration: 'none' }}>
            <div className="card hover flat">
              <div className="row between"><h2 style={{ margin: 0 }}>{e.title}</h2><Badge>{e.registration_status}</Badge></div>
              <p className="muted">{fmt(e.starts_at, e.timezone) || 'Date to be announced'}<br />{e.venue || 'Venue to be announced'}</p>
              <span className="btn small" style={{ marginTop: 6 }}>Open event</span>
            </div>
          </Link>
        ))}
      </div>
    </Dash>
  );
}
