import { NextResponse } from 'next/server';
import { db } from '@/lib/db.js';
import { getCurrentUser } from '@/lib/auth.js';
import { can } from '@/lib/permissions.js';
import { csvCell } from '@/lib/format.js';

export const dynamic = 'force-dynamic';

// The expenses of one event as a CSV (needs the budget permission for that event).
export async function GET(_req, { params }) {
  const { slug } = await params;
  const user = await getCurrentUser();
  if (!user || user.must_change_password) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });
  const event = await db.one('select id, slug from events where slug = $1', [slug]);
  if (!event || !(await can(user.id, 'budget.view', event.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const rows = await db.rows('select * from budget_expenses where event_id = $1 order by spent_on nulls last, created_at', [event.id]);
  const head = ['Date', 'Category', 'Sub-category', 'Amount', 'GST with input', 'Payment mode', 'Paid by', 'Paid back', 'TDS deduction', 'Company card', 'Invoice added', 'Note'];
  const lines = [head.join(',')].concat(rows.map((x) => [
    x.spent_on ? new Date(x.spent_on).toISOString().slice(0, 10) : '', x.category, x.sub_category, Number(x.amount), Number(x.gst_input), x.payment_mode, x.paid_by,
    Number(x.repaid), Number(x.tds), x.cc_spend ? 'Yes' : 'No', x.invoice_added ? 'Yes' : 'No', x.note,
  ].map(csvCell).join(',')));
  return new NextResponse(lines.join('\n'), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${event.slug}-expenses.csv"` },
  });
}
