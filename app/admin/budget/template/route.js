import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth.js';
import { can } from '@/lib/permissions.js';
import { buildTemplateCsv, buildTemplateXlsx } from '@/lib/spreadsheet.js';

export const dynamic = 'force-dynamic';

// Sample vendor-quote sheet to fill in: /admin/budget/template?tab=venue|meals|gifts|other&format=xlsx|csv
export async function GET(req) {
  const user = await getCurrentUser();
  if (!user || user.must_change_password) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });
  if (!(await can(user.id, 'budget.manage'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  const tab = ['venue', 'meals', 'gifts', 'other'].includes(sp.get('tab')) ? sp.get('tab') : 'venue';
  const kind = `quotes_${tab}`;
  const name = { venue: 'venue-and-hotels', meals: 'meals-and-drinks', gifts: 'gifts', other: 'cabs-and-others' }[tab];
  if (sp.get('format') === 'csv') {
    return new NextResponse(buildTemplateCsv(kind), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="avacast-vendor-quotes-${name}-sample.csv"` } });
  }
  return new NextResponse(await buildTemplateXlsx(kind), {
    headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="avacast-vendor-quotes-${name}-sample.xlsx"` },
  });
}
