import Link from 'next/link';
import Dash from '@/components/Dash.js';
import Act from '@/components/Act.js';
import * as Q from '@/app/actions/quotes.js';
import { Alert, PageHead } from '@/components/ui.js';
import { requireUser } from '@/lib/auth.js';
import { can } from '@/lib/permissions.js';
import { db } from '@/lib/db.js';
import { redirect } from 'next/navigation';
import { inr } from '@/lib/money.js';

export const dynamic = 'force-dynamic';
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
const num = (v) => (v == null ? '' : String(Number(v)));

// "Budget and quotes" in the sidebar: the vendor quotes the team collects once, and every event's budget at a glance.
// An event's Budget tab can add any quote from here to its estimate.
export default async function BudgetHome({ searchParams }) {
  const sp = await searchParams;
  const user = await requireUser();
  if (!(await can(user.id, 'budget.view'))) redirect('/forbidden');
  const manage = await can(user.id, 'budget.manage');
  const cat = String(sp.cat || '').slice(0, 60);
  const q = String(sp.q || '').trim().slice(0, 80);
  const [quotes, cats, events] = await Promise.all([
    db.rows(
      `select v.*, (select count(*) from budget_lines l where l.quote_id = v.id)::int as used
         from vendor_quotes v
        where ($1 = '' or v.category = $1) and ($2 = '' or v.vendor ilike $3 or v.description ilike $3)
        order by v.category, v.vendor, v.created_at limit 300`,
      [cat, q, `%${q}%`]
    ),
    db.rows(`select distinct category from vendor_quotes where category <> '' order by category`),
    db.rows(
      `select e.slug, e.title, e.budget_total,
              coalesce((select sum(l.immediate + l.later) from budget_lines l where l.event_id = e.id), 0) as estimate,
              coalesce((select sum(x.amount) from budget_expenses x where x.event_id = e.id), 0) as spent,
              coalesce((select sum(x.gst_input) from budget_expenses x where x.event_id = e.id), 0) as gst
         from events e order by e.starts_at nulls last, e.created_at desc limit 50`
    ),
  ]);
  const qs = (p) => `/admin/budget?${new URLSearchParams({ ...(cat ? { cat } : {}), ...(q ? { q } : {}), ...p })}`;

  return (
    <Dash active="budget">
      <PageHead title="Budget and quotes" sub="Keep every vendor quote here once. In an event's Budget tab, pick a quote from this list to add it to that event's estimate." />
      <Alert error={sp.error} notice={sp.notice} />

      <div className="card tight">
        <div className="toolbar"><b>Vendor quotes</b><span className="muted small">{quotes.length} {quotes.length === 1 ? 'quote' : 'quotes'}{cat ? ` in ${cat}` : ''}</span></div>
        <form className="toolbar" method="get">
          <input className="search" name="q" defaultValue={q} placeholder="Search vendor or what it covers" />
          <select name="cat" defaultValue={cat} aria-label="Category"><option value="">All categories</option>{cats.map((c) => <option key={c.category}>{c.category}</option>)}</select>
          <button className="secondary small" style={{ marginTop: 0 }}>Filter</button>
          {cat || q ? <Link className="muted small" href="/admin/budget">Clear</Link> : null}
        </form>
        <div className="scroll-x"><table className="tbl-pad sticky-first">
          <thead><tr><th>Vendor</th><th>Category</th><th>What it covers</th><th className="num">Amount (₹)</th><th>Per</th><th>Valid until</th><th>Contact</th><th>Phone</th><th>Notes</th><th>Used</th>{manage ? <th className="sticky-act">Actions</th> : null}</tr></thead>
          <tbody>{quotes.map((v) => {
            const fid = `q-${v.id}`;
            const ro = !manage;
            return (
              <tr key={v.id}>
                <td style={{ minWidth: 160 }}><input form={fid} name="vendor" defaultValue={v.vendor} disabled={ro} style={{ fontWeight: 600 }} aria-label="Vendor" /></td>
                <td><input form={fid} name="category" defaultValue={v.category} disabled={ro} list="qcats" aria-label="Category" /></td>
                <td style={{ minWidth: 180 }}><input form={fid} name="description" defaultValue={v.description} disabled={ro} aria-label="What it covers" /></td>
                <td className="num"><input form={fid} name="amount" inputMode="decimal" defaultValue={num(v.amount)} disabled={ro} style={{ textAlign: 'right', width: 110 }} aria-label="Amount" /></td>
                <td><input form={fid} name="unit" defaultValue={v.unit} disabled={ro} placeholder="per day" style={{ width: 90 }} aria-label="Per" /></td>
                <td><input form={fid} name="valid_until" type="date" defaultValue={day(v.valid_until)} disabled={ro} aria-label="Valid until" /></td>
                <td><input form={fid} name="contact_name" defaultValue={v.contact_name} disabled={ro} aria-label="Contact name" /></td>
                <td><input form={fid} name="contact_phone" defaultValue={v.contact_phone} disabled={ro} aria-label="Contact phone" /></td>
                <td style={{ minWidth: 150 }}><input form={fid} name="notes" defaultValue={v.notes} disabled={ro} aria-label="Notes" /></td>
                <td className="muted small">{v.used ? `${v.used} ${v.used === 1 ? 'line' : 'lines'}` : '-'}</td>
                {manage ? (
                  <td className="sticky-act"><div className="stack">
                    <form id={fid} action={Q.updateQuote}><input type="hidden" name="id" value={v.id} /><Act k="save" /></form>
                    <form action={Q.deleteQuote}><input type="hidden" name="id" value={v.id} /><Act k="remove" /></form>
                  </div></td>
                ) : null}
              </tr>
            );
          })}</tbody>
        </table></div>
        <datalist id="qcats">{['Venue', 'Catering', 'Hotel', 'Cab', 'Flights', 'AV and sound', 'Decor', 'Photography', 'Printing', 'Gifts', 'Talent', ...cats.map((c) => c.category)].filter((v, i, a) => a.indexOf(v) === i).map((c) => <option key={c} value={c} />)}</datalist>
        {quotes.length === 0 ? <div className="empty">{cat || q ? 'No quotes match.' : 'No quotes yet. Add the first one below.'}</div> : null}
      </div>

      {manage ? (
        <form action={Q.addQuote} className="card">
          <h2>Add a quote</h2>
          <div className="form-grid">
            <div><label htmlFor="v_vendor">Vendor</label><input id="v_vendor" name="vendor" required placeholder="Sharma Caterers" /></div>
            <div><label htmlFor="v_cat">Category</label><input id="v_cat" name="category" list="qcats" placeholder="Catering" /></div>
            <div><label htmlFor="v_desc">What it covers</label><input id="v_desc" name="description" placeholder="Lunch and tea for 150" /></div>
            <div><label htmlFor="v_amt">Amount (₹)</label><input id="v_amt" name="amount" inputMode="decimal" placeholder="185000" /></div>
            <div><label htmlFor="v_unit">Per</label><input id="v_unit" name="unit" placeholder="lump sum, per day, per head" /></div>
            <div><label htmlFor="v_valid">Valid until</label><input id="v_valid" name="valid_until" type="date" /></div>
            <div><label htmlFor="v_cn">Contact name</label><input id="v_cn" name="contact_name" /></div>
            <div><label htmlFor="v_cp">Contact phone</label><input id="v_cp" name="contact_phone" /></div>
            <div><label htmlFor="v_notes">Notes</label><input id="v_notes" name="notes" /></div>
          </div>
          <button>Add quote</button>
        </form>
      ) : null}

      <div className="card tight">
        <div className="toolbar"><b>Every event&apos;s budget</b><span className="muted small">Gross profit is the event budget less what was spent (GST with input is taken back).</span></div>
        <table className="tbl-pad">
          <thead><tr><th>Event</th><th className="num">Event budget</th><th className="num">Estimate</th><th className="num">Spent</th><th className="num">Profit</th></tr></thead>
          <tbody>{events.map((ev) => {
            const profit = Number(ev.budget_total || 0) - (Number(ev.spent) - Number(ev.gst));
            return (
              <tr key={ev.slug}>
                <td><Link href={`/admin/events/${ev.slug}/budget`}><b>{ev.title}</b></Link></td>
                <td className="num">{ev.budget_total ? `₹${inr(ev.budget_total)}` : '-'}</td>
                <td className="num">{Number(ev.estimate) ? `₹${inr(ev.estimate)}` : '-'}</td>
                <td className="num">{Number(ev.spent) ? `₹${inr(ev.spent)}` : '-'}</td>
                <td className={`num${profit < 0 ? ' neg' : ''}`}>{ev.budget_total || Number(ev.spent) ? `₹${inr(profit)}` : '-'}</td>
              </tr>
            );
          })}</tbody>
        </table>
        {events.length === 0 ? <div className="empty">No events yet.</div> : null}
      </div>
    </Dash>
  );
}
