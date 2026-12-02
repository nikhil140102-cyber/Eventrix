import { NextResponse } from 'next/server';
import { db } from '@/lib/db.js';
import { getCurrentUser } from '@/lib/auth.js';
import { can } from '@/lib/permissions.js';
import { buildTemplateCsv, buildTemplateXlsx } from '@/lib/spreadsheet.js';

export const dynamic = 'force-dynamic';

// Sample sheet to fill in: /admin/events/<slug>/template?kind=registrations|guests|hosts|budget_lines|hotel_flights|itinerary&format=xlsx|csv
export async function GET(req, { params }) {
  const { slug } = await params;
  const user = await getCurrentUser();
  if (!user || user.must_change_password) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });
  const event = await db.one('select id, slug from events where slug = $1', [slug]);
  const sp = new URL(req.url).searchParams;
  const NEED = { registrations: 'registration.manage', guests: 'guest.manage', hosts: 'guest.manage', budget_lines: 'budget.manage', hotel_flights: 'travel.manage', itinerary: 'itinerary.manage' };
  const kind = Object.hasOwn(NEED, sp.get('kind')) ? sp.get('kind') : 'registrations';
  const need = NEED[kind];
  if (!event || !(await can(user.id, need, event.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (sp.get('format') === 'csv') {
    return new NextResponse(buildTemplateCsv(kind), {
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="avacast-${kind}-sample.csv"` },
    });
  }
  return new NextResponse(await buildTemplateXlsx(kind), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="avacast-${kind}-sample.xlsx"`,
    },
  });
}
