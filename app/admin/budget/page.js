import Link from 'next/link';
import Dash from '@/components/Dash.js';
import Act from '@/components/Act.js';
import * as Q from '@/app/actions/quotes.js';
import { importQuotes } from '@/app/actions/imports.js';
import { Alert, PageHead } from '@/components/ui.js';
import { requireUser } from '@/lib/auth.js';
import { can } from '@/lib/permissions.js';
import { db } from '@/lib/db.js';
import { redirect } from 'next/navigation';
import { inr } from '@/lib/money.js';
import { QUOTE_TABS, OTHER_TAB, tabOfCategory, tabByKey } from '@/lib/quotegroups.js';

export const dynamic = 'force-dynamic';
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
const SORTS = {
  category: ['Category, then vendor', 'v.category, v.vendor, v.created_at'],
  vendor: ['Vendor A to Z', 'lower(v.vendor), v.created_at'],
  low: ['Amount, low to high', 'v.amount, lower(v.vendor)'],
  high: ['Amount, high to low', 'v.amount desc, lower(v.vendor)'],
  valid: ['Valid until, soonest first', 'v.valid_until nulls last, lower(v.vendor)'],
  new: ['Newest first', 'v.created_at desc'],
};
const allCats = (c) => (c.length ? c : []);
const num = (v) => (v == null ? '' : String(Number(v)));

// "Budget and quotes" in the sidebar: the vendor quotes the team collects once, and every event's budget at a glance.
// An event's Budget tab can add any quote from here to its estimate.
export default async function BudgetHome({ searchParams }) {
  const sp = await searchParams;
  const user = await requireUser();
  if (!(await can(user.id, 'budget.view'))) redirect('/forbidden');
  const manage = await can(user.id, 'budget.manage');
  const tab = tabByKey(String(sp.tab || 'venue')).key;
  const cat = String(sp.cat || '').slice(0, 60);
  const q = String(sp.q || '').trim().slice(0, 80);
  const sort = SORTS[sp.sort] ? String(sp.sort) : 'category';
  const live = sp.show === 'live';
  const [all, events] = await Promise.all([
    db.rows(
      `select v.*, (select count(*) from budget_lines l where l.quote_id = v.id)::int as used
         from vendor_quotes v
        where ($1 = '' or v.vendor ilike $2 or v.description ilike $2 or v.category ilike $2 or v.contact_name ilike $2)
          and (not $3::boolean or v.valid_until is null or v.valid_until >= current_date)
        order by ${SORTS[sort][1]} limit 600`,
      [q, `%${q}%`, live]
    ),
    db.rows(
      `select e.slug, e.title, e.budget_total,
              coalesce((select sum(l.immediate + l.later) from budget_lines l where l.event_id = e.id), 0) as estimate,
              coalesce((select sum(x.amount) from budget_expenses x where x.event_id = e.id), 0) as spent,
              coalesce((select sum(x.gst_input) from budget_expenses x where x.event_id = e.id), 0) as gst
         from events e order by e.starts_at nulls last, e.created_at desc limit 50`
    ),
  ]);
  // The three sub-tabs, plus "Other" only when some quote does not belong to any of them.
  const counts = {};
  for (const v of all) counts[tabOfCategory(v.category)] = (counts[tabOfCategory(v.category)] || 0) + 1;
  const tabs = counts.other ? [...QUOTE_TABS, OTHER_TAB] : QUOTE_TABS;
  const cur = tabByKey(tab);
  const inTab = all.filter((v) => tabOfCategory(v.category) === cur.key);
  const cats = [...new Set(inTab.map((v) => v.category).filter(Boolean))].sort();
  const quotes = cat ? inTab.filter((v) => v.category === cat) : inTab;
  const choices = cur.key === 'other' ? [] : cur.cats;
  const link = (p) => `/admin/budget?${new URLSearchParams({ tab: cur.key, ...(cat ? { cat } : {}), ...(q ? { q } : {}), ...(sort !== 'category' ? { sort } : {}), ...(live ? { show: 'live' } : {}), ...p })}`;
  const ret = new URLSearchParams({ tab: cur.key, ...(cat ? { cat } : {}), ...(q ? { q } : {}), ...(sort !== 'category' ? { sort } : {}), ...(live ? { show: 'live' } : {}) }).toString();
  const total = quotes.reduce((n, v) => n + Number(v.amount || 0), 0);

  return (
    <Dash active="budget">
      <PageHead title="Budget and quotes" sub="Keep every vendor quote here once. In an event's Budget tab, pick a quote from this list to add it to that event's estimate." />
      <Alert error={sp.error} notice={sp.notice} />

      <nav className="tabs" aria-label="Quote types">
        {tabs.map((t) => (
          <Link key={t.key} href={`/admin/budget?tab=${t.key}`} className={`tab${t.key === cur.key ? ' act' : ''}`}>{t.label}{counts[t.key] ? <span className="muted small"> {counts[t.key]}</span> : null}</Link>
        ))}
      </nav>

      <div className="card tight">
        <div className="toolbar"><b>{cur.label}</b><span className="muted small">{cur.blurb} {quotes.length} {quotes.length === 1 ? 'quote' : 'quotes'}{cat ? ` in ${cat}` : ''}{quotes.length ? ` · ₹${inr(total)} together` : ''}</span></div>
        <form className="toolbar" method="get">
          <input type="hidden" name="tab" value={cur.key} />
          <input className="search" name="q" defaultValue={q} placeholder="Search vendor, what it covers or contact" />
          <select name="cat" defaultValue={cat} aria-label="Category"><option value="">All in this tab</option>{(choices.length ? [...new Set([...choices, ...cats])] : cats).map((c) => <option key={c}>{c}</option>)}</select>
          <select name="sort" defaultValue={sort} aria-label="Sort by">{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>
          <label className="check" style={{ margin: 0 }}><input type="checkbox" name="show" value="live" defaultChecked={live} /> Hide expired</label>
          <button className="secondary small" style={{ marginTop: 0 }}>Apply</button>
          {cat || q || live || sort !== 'category' ? <Link className="muted small" href={`/admin/budget?tab=${cur.key}`}>Clear</Link> : null}
        </form>
        <div className="scroll-x"><table className="tbl-pad sticky-first">
          <thead><tr><th>Vendor</th><th>Category</th><th>What it covers</th><th className="num">Amount (₹)</th><th>Per</th><th>Valid until</th><th>Contact</th><th>Phone</th><th>Notes</th><th>Used</th>{manage ? <th className="sticky-act">Actions</th> : null}</tr></thead>
          <tbody>{quotes.map((v) => {
            const fid = `q-${v.id}`;
            const ro = !manage;
            return (
              <tr key={v.id}>
                <td style={{ minWidth: 160 }}><input form={fid} name="vendor" defaultValue={v.vendor} disabled={ro} style={{ fontWeight: 600 }} aria-label="Vendor" /></td>
                <td>{choices.length === 0 ? <input form={fid} name="category" defaultValue={v.category} disabled={ro} list="qcats" aria-label="Category" /> : <select form={fid} name="category" defaultValue={v.category} disabled={ro} aria-label="Category">{[...new Set([v.category, ...allCats(choices)])].map((c) => <option key={c} value={c}>{c || 'No category'}</option>)}</select>}</td>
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
                    <form id={fid} action={Q.updateQuote}><input type="hidden" name="id" value={v.id} /><input type="hidden" name="ret" value={ret} /><Act k="save" /></form>
                    <form action={Q.deleteQuote}><input type="hidden" name="id" value={v.id} /><input type="hidden" name="ret" value={ret} /><Act k="remove" /></form>
                  </div></td>
                ) : null}
              </tr>
            );
          })}</tbody>
        </table></div>
        <datalist id="qcats">{['Cab', 'Flights', 'AV and sound', 'Decor', 'Photography', 'Printing', 'Talent', ...cats].filter((v, i, a) => a.indexOf(v) === i).map((c) => <option key={c} value={c} />)}</datalist>
        {quotes.length === 0 ? <div className="empty">{cat || q || live ? 'No quotes match these filters.' : `No ${cur.label.toLowerCase()} quotes yet. Add the first one below.`}</div> : null}
      </div>

      {manage ? (
        <details className="card">
          <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Import {cur.label.toLowerCase()} quotes from Excel or CSV</summary>
          <p className="muted small" style={{ marginTop: 10 }}>
            Upload a sheet with one quote per row. The first row must hold the column names (Vendor, Category, What it covers, Amount, Per, Valid until, Contact name, Contact phone, Notes). Only Vendor is required.
            {' '}Rows without a category go into {cur.key === 'other' ? 'Other' : `"${cur.cats[0]}"`}. A quote that is already here is not added twice.
            {' '}<a href={`/admin/budget/template?tab=${cur.key}&format=xlsx`}>Download the sample Excel sheet</a> or <a href={`/admin/budget/template?tab=${cur.key}&format=csv`}>the sample CSV</a>.
          </p>
          <form action={importQuotes} encType="multipart/form-data">
            <input type="hidden" name="tab" value={cur.key} />
            <div className="form-grid"><div><label htmlFor="qimp">File (.xlsx or .csv, up to 1000 rows)</label><input id="qimp" name="file" type="file" accept=".xlsx,.csv" required /></div></div>
            <button>Import quotes</button>
          </form>
        </details>
      ) : null}

      {manage ? (
        <form action={Q.addQuote} className="card">
          <h2>Add a {cur.label.toLowerCase()} quote</h2>
          <input type="hidden" name="ret" value={ret} />
          <div className="form-grid">
            <div><label htmlFor="v_vendor">Vendor</label><input id="v_vendor" name="vendor" required placeholder={cur.key === 'gifts' ? 'Gift House' : cur.key === 'meals' ? 'Sharma Caterers' : 'Hotel Raj Palace'} /></div>
            <div><label htmlFor="v_cat">Category</label>{choices.length ? <select id="v_cat" name="category" defaultValue={cat || choices[0]}>{choices.map((c) => <option key={c}>{c}</option>)}</select> : <input id="v_cat" name="category" list="qcats" placeholder="Cab" />}</div>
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
