import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth.js';
import { can } from '@/lib/permissions.js';
import { csvCell } from '@/lib/format.js';
import { audit } from '@/lib/audit.js';
import { db } from '@/lib/db.js';
import { findPeople, parseFilters } from '@/lib/people.js';

export const dynamic = 'force-dynamic';

// Names and companies come from public forms, so stop Excel treating a cell that starts with = + - @ as a formula.
const safe = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

// CSV of the people matching the current filter. Same rules as the page, so the file holds exactly what was on screen.
export async function GET(req) {
  const user = await getCurrentUser();
  if (!user || user.must_change_password) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });
  if (!(await can(user.id, 'database.export'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const f = parseFilters(Object.fromEntries(new URL(req.url).searchParams));
  const { rows } = await findPeople(f, null);
  const head = ['Name', 'Email', 'Phone', 'Company', 'Job title', 'Registered', 'On a guest list', 'Events', 'Attended', 'Last event', 'Event names', 'Do not contact'];
  const lines = [head.join(',')].concat(
    rows.map((r) =>
      [
        r.full_name, r.email, r.phone, r.company, r.job_title,
        r.registered ? 'yes' : '', r.guest ? 'yes' : '', r.events, r.attended,
        r.last_event_at ? new Date(r.last_event_at).toISOString().slice(0, 10) : '', r.titles, r.do_not_contact ? 'yes' : '',
      ].map((v) => csvCell(safe(v))).join(',')
    )
  );
  await audit(db, user.id, 'database.exported', 'people', '', { rows: rows.length, filter: { ...f, page: undefined } });
  return new NextResponse('﻿' + lines.join('\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="people-database-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
