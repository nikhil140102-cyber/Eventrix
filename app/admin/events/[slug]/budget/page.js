import EventFrame, { Hid, loadAdminEvent } from '@/components/EventFrame.js';
import Act from '@/components/Act.js';
import { Stat } from '@/components/ui.js';
import * as B from '@/app/actions/budget.js';
import { addQuoteToEvent } from '@/app/actions/quotes.js';
import Link from 'next/link';
import { db } from '@/lib/db.js';
import { can } from '@/lib/permissions.js';
import { inr, rupees } from '@/lib/money.js';
import { PAYMENT_MODES, budgetSummary, categoryPivot, paidBySummary } from '@/lib/budget.js';

import { importBudgetLines } from '@/app/actions/imports.js';
import SheetImport from '@/components/SheetImport.js';
import { QUOTE_TABS, OTHER_TAB, tabOfCategory } from '@/lib/quotegroups.js';
export const dynamic = 'force-dynamic';

const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
const num = (v) => (v == null || Number(v) === 0 ? '' : String(Number(v)));

// What the event is expected to cost, what it did cost, and what is left as profit. Mirrors the manager's Estimate Budget, Accounts and Accounting Pivot sheets.
export default async function BudgetTab({ params, searchParams }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { event: e, user } = await loadAdminEvent(slug, 'budget.view');
  const manage = await can(user.id, 'budget.manage', e.id);
  const [lines, expenses, quotes] = await Promise.all([
    db.rows('select * from budget_lines where event_id = $1 order by position, created_at', [e.id]),
    db.rows('select * from budget_expenses where event_id = $1 order by spent_on nulls last, created_at', [e.id]),
    manage ? db.rows('select id, vendor, category, description, amount, unit from vendor_quotes order by category, vendor limit 300') : [],
  ]);
  const sum = budgetSummary(lines, expenses, e.budget_total);
  const pivot = categoryPivot(lines, expenses);
  const payers = paidBySummary(expenses);
  const categories = [...new Set([...lines.map((l) => l.item), ...expenses.map((x) => x.category)].filter(Boolean))];
  const dis = !manage;

  return (
    <EventFrame event={e} tab="budget" sp={sp}>
      <div className="grid stats">
        <Stat value={rupees(sum.budget) || '₹0'} label="Event budget" note="what the client pays" />
        <Stat value={`₹${inr(sum.estimate)}`} label="Estimated spend" note={`₹${inr(sum.immediate)} now, ₹${inr(sum.later)} later`} />
        <Stat value={`₹${inr(sum.spent)}`} label="Spent so far" note={`GST with input ₹${inr(sum.gst)}`} />
        <Stat value={`${sum.profit < 0 ? '-' : ''}₹${inr(Math.abs(sum.profit))}`} label="Gross profit" tone={sum.profit < 0 ? 'red' : undefined} note="budget less spent, minus GST with input" />
      </div>

      <form action={B.saveBudgetTotal} className="card">
        <h2>Event budget</h2>
        <p className="muted small">The amount agreed with the client for this event. Gross profit = event budget − (spent − GST with input).</p>
        <Hid eventId={e.id} tab="budget" />
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div><label htmlFor="bt">Event budget (₹)</label><input id="bt" name="budget_total" inputMode="decimal" defaultValue={num(e.budget_total)} disabled={dis} style={{ width: 200 }} /></div>
          {manage ? <button style={{ marginTop: 0 }}>Save</button> : null}
        </div>
      </form>

      <div className="card tight">
        <div className="toolbar"><b>Estimated budget</b><span className="muted small">What you expect to spend on each item, and how much money is needed straight away and later.</span>
          {manage && lines.length === 0 ? <form action={B.loadStandardLines}><Hid eventId={e.id} tab="budget" /><button className="small secondary" style={{ marginTop: 0 }}>Add the usual items</button></form> : null}
        </div>
        <table className="tbl-pad sticky-first">
          <thead><tr><th>Item</th><th className="num">Needed now</th><th className="num">Needed later</th><th className="num">Total</th><th>Paid by</th>{manage ? <th className="sticky-act">Actions</th> : null}</tr></thead>
          <tbody>
            {lines.map((l) => {
              const fid = `l-${l.id}`;
              return (
                <tr key={l.id}>
                  <td style={{ minWidth: 190 }}><input form={fid} name="item" defaultValue={l.item} disabled={dis} aria-label="Item" style={{ fontWeight: 600 }} /></td>
                  <td className="num"><input form={fid} name="immediate" inputMode="decimal" defaultValue={num(l.immediate)} disabled={dis} aria-label="Needed now" style={{ textAlign: 'right', width: 120 }} /></td>
                  <td className="num"><input form={fid} name="later" inputMode="decimal" defaultValue={num(l.later)} disabled={dis} aria-label="Needed later" style={{ textAlign: 'right', width: 120 }} /></td>
                  <td className="num"><b>{inr(Number(l.immediate) + Number(l.later))}</b></td>
                  <td><input form={fid} name="payment_mode" list="modes" defaultValue={l.payment_mode} disabled={dis} aria-label="Payment mode" style={{ width: 130 }} /></td>
                  {manage ? (
                    <td className="sticky-act"><div className="stack">
                      <form id={fid} action={B.updateLine}><Hid eventId={e.id} tab="budget" id={l.id} /><Act k="save" /></form>
                      <form action={B.deleteLine}><Hid eventId={e.id} tab="budget" id={l.id} /><Act k="remove" /></form>
                    </div></td>
                  ) : null}
                </tr>
              );
            })}
            {lines.length ? <tr className="total"><td><b>Total</b></td><td className="num"><b>{inr(sum.immediate)}</b></td><td className="num"><b>{inr(sum.later)}</b></td><td className="num"><b>{inr(sum.estimate)}</b></td><td></td>{manage ? <td className="sticky-act"></td> : null}</tr> : null}
          </tbody>
        </table>
        {lines.length === 0 ? <div className="empty">No budget lines yet.</div> : null}
        {manage ? (
          <form action={B.addLine} style={{ padding: '0 16px 16px' }}>
            <Hid eventId={e.id} tab="budget" />
            <div className="form-grid">
              <div><label htmlFor="li">Item</label><input id="li" name="item" required placeholder="Photographer" list="cats" /></div>
              <div><label htmlFor="lim">Needed now (₹)</label><input id="lim" name="immediate" inputMode="decimal" /></div>
              <div><label htmlFor="lat">Needed later (₹)</label><input id="lat" name="later" inputMode="decimal" /></div>
              <div><label htmlFor="lpm">Paid by</label><input id="lpm" name="payment_mode" list="modes" placeholder="CC, Cash/UPI, Bank Transfer" /></div>
            </div>
            <button className="small">Add line</button>
          </form>
        ) : null}
      </div>

      {manage ? (
        <SheetImport action={importBudgetLines} fields={{ event_id: e.id }} sampleBase={`/admin/events/${e.slug}/template?kind=budget_lines`}
          title="Import budget lines from Excel" help="One line per row: Item, Needed now, Needed later, Payment mode. Only Item is required. A line that is already here is not added twice." />
      ) : null}

      {manage ? (
        <form action={addQuoteToEvent} className="card">
          <h2>Add from your quotes</h2>
          <p className="muted small">Pick a vendor quote from <Link href="/admin/budget">Budget and quotes</Link> and add it to this event&apos;s estimate.</p>
          <Hid eventId={e.id} tab="budget" />
          {quotes.length === 0 ? <p className="muted">No quotes yet. Add some in <Link href="/admin/budget">Budget and quotes</Link>.</p> : (
            <div className="form-grid">
              <div style={{ gridColumn: 'span 2' }}><label htmlFor="pq">Quote</label>
                <select id="pq" name="quote_id" required defaultValue=""><option value="" disabled>Choose a quote</option>
                  {[...QUOTE_TABS, OTHER_TAB].map((t) => {
                    const mine = quotes.filter((v) => tabOfCategory(v.category) === t.key);
                    return mine.length ? <optgroup key={t.key} label={t.label}>{mine.map((v) => <option key={v.id} value={v.id}>{[v.category, v.vendor, v.description].filter(Boolean).join(' · ')} · ₹{inr(v.amount)}{v.unit ? ` ${v.unit}` : ''}</option>)}</optgroup> : null;
                  })}
                </select></div>
              <div><label htmlFor="pw">Needed</label><select id="pw" name="when" defaultValue="now"><option value="now">Now (immediate)</option><option value="later">Later</option></select></div>
            </div>
          )}
          {quotes.length ? <button className="small">Add to the estimate</button> : null}
        </form>
      ) : null}

      <div className="card tight">
        <div className="toolbar"><b>Expenses</b><span className="muted small">Every payment made for the event. Tick Invoice when you have the bill.</span>
          {expenses.length ? <a className="btn small secondary" href={`/admin/events/${e.slug}/budget/export`}>Download CSV</a> : null}</div>
        <table className="tbl-pad sticky-first">
          <thead><tr><th>Date</th><th>Category</th><th>Sub-category</th><th className="num">Amount</th><th className="num">GST with input</th><th>Payment mode</th><th>Paid by</th><th className="num">Paid back</th><th className="num">TDS</th><th>Card</th><th>Invoice</th><th>Note</th>{manage ? <th className="sticky-act">Actions</th> : null}</tr></thead>
          <tbody>
            {expenses.map((x) => {
              const fid = `x-${x.id}`;
              return (
                <tr key={x.id}>
                  <td><input form={fid} name="spent_on" type="date" defaultValue={day(x.spent_on)} disabled={dis} aria-label="Date" /></td>
                  <td><input form={fid} name="category" list="cats" defaultValue={x.category} disabled={dis} aria-label="Category" style={{ minWidth: 130 }} /></td>
                  <td><input form={fid} name="sub_category" defaultValue={x.sub_category} disabled={dis} aria-label="Sub-category" style={{ minWidth: 150 }} /></td>
                  <td className="num"><input form={fid} name="amount" inputMode="decimal" defaultValue={num(x.amount)} disabled={dis} aria-label="Amount" style={{ textAlign: 'right', width: 110 }} /></td>
                  <td className="num"><input form={fid} name="gst_input" inputMode="decimal" defaultValue={num(x.gst_input)} disabled={dis} aria-label="GST with input" style={{ textAlign: 'right', width: 96 }} /></td>
                  <td><input form={fid} name="payment_mode" list="modes" defaultValue={x.payment_mode} disabled={dis} aria-label="Payment mode" style={{ width: 120 }} /></td>
                  <td><input form={fid} name="paid_by" defaultValue={x.paid_by} disabled={dis} aria-label="Paid by" style={{ width: 120 }} /></td>
                  <td className="num"><input form={fid} name="repaid" inputMode="decimal" defaultValue={num(x.repaid)} disabled={dis} aria-label="Paid back" style={{ textAlign: 'right', width: 96 }} /></td>
                  <td className="num"><input form={fid} name="tds" inputMode="decimal" defaultValue={num(x.tds)} disabled={dis} aria-label="TDS deduction" style={{ textAlign: 'right', width: 90 }} /></td>
                  <td><input form={fid} name="cc_spend" type="checkbox" defaultChecked={x.cc_spend} disabled={dis} aria-label="Company card spend" /></td>
                  <td><input form={fid} name="invoice_added" type="checkbox" defaultChecked={x.invoice_added} disabled={dis} aria-label="Invoice added" /></td>
                  <td><input form={fid} name="note" defaultValue={x.note} disabled={dis} aria-label="Note" style={{ minWidth: 140 }} /></td>
                  {manage ? (
                    <td className="sticky-act"><div className="stack">
                      <form id={fid} action={B.updateExpense}><Hid eventId={e.id} tab="budget" id={x.id} /><Act k="save" /></form>
                      <form action={B.deleteExpense}><Hid eventId={e.id} tab="budget" id={x.id} /><Act k="remove" /></form>
                    </div></td>
                  ) : null}
                </tr>
              );
            })}
            {expenses.length ? <tr className="total"><td colSpan={3}><b>Total</b></td><td className="num"><b>{inr(sum.spent)}</b></td><td className="num"><b>{inr(sum.gst)}</b></td><td colSpan={3}></td><td className="num"><b>{inr(sum.tds)}</b></td><td colSpan={2}>{sum.missingInvoices ? <span className="muted small">{sum.missingInvoices} without invoice</span> : null}</td><td></td>{manage ? <td className="sticky-act"></td> : null}</tr> : null}
          </tbody>
        </table>
        {expenses.length === 0 ? <div className="empty">No expenses yet.</div> : null}
        {manage ? (
          <form action={B.addExpense} style={{ padding: '0 16px 16px' }}>
            <Hid eventId={e.id} tab="budget" />
            <div className="form-grid">
              <div><label htmlFor="xd">Date</label><input id="xd" name="spent_on" type="date" /></div>
              <div><label htmlFor="xc">Category</label><input id="xc" name="category" list="cats" placeholder="Venue" /></div>
              <div><label htmlFor="xs">Sub-category</label><input id="xs" name="sub_category" placeholder="Advance" /></div>
              <div><label htmlFor="xa">Amount (₹)</label><input id="xa" name="amount" inputMode="decimal" required /></div>
              <div><label htmlFor="xg">GST with input (₹)</label><input id="xg" name="gst_input" inputMode="decimal" /></div>
              <div><label htmlFor="xm">Payment mode</label><input id="xm" name="payment_mode" list="modes" /></div>
              <div><label htmlFor="xp">Paid by</label><input id="xp" name="paid_by" placeholder="Name of the person or company" /></div>
              <div><label htmlFor="xr">Paid back (₹)</label><input id="xr" name="repaid" inputMode="decimal" /></div>
              <div><label htmlFor="xt">TDS deduction (₹)</label><input id="xt" name="tds" inputMode="decimal" /></div>
              <div><label htmlFor="xn">Note</label><input id="xn" name="note" /></div>
            </div>
            <div className="row" style={{ marginTop: 6 }}>
              <label className="tog"><input type="checkbox" name="cc_spend" /><i /> Company card spend</label>
              <label className="tog"><input type="checkbox" name="invoice_added" /><i /> Invoice added</label>
            </div>
            <button className="small">Record expense</button>
          </form>
        ) : null}
      </div>

      <div className="grid two">
        <div className="card tight">
          <div className="toolbar"><b>By category</b><span className="muted small">Spent against the estimate</span></div>
          <table className="tbl-pad"><thead><tr><th>Category</th><th className="num">Estimate</th><th className="num">Spent</th><th className="num">Left</th></tr></thead>
            <tbody>
              {pivot.map((c) => <tr key={c.name}><td>{c.name}</td><td className="num">{inr(c.estimate)}</td><td className="num">{inr(c.spent)}</td><td className={`num${c.left < 0 ? ' neg' : ''}`}>{inr(c.left)}</td></tr>)}
              {pivot.length ? <tr className="total"><td><b>Grand total</b></td><td className="num"><b>{inr(sum.estimate)}</b></td><td className="num"><b>{inr(sum.spent)}</b></td><td className="num"><b>{inr(sum.estimate - sum.spent)}</b></td></tr> : null}
            </tbody></table>
          {pivot.length === 0 ? <div className="empty">Nothing to show yet.</div> : null}
        </div>
        <div className="card tight">
          <div className="toolbar"><b>Who paid</b><span className="muted small">And what is still to be paid back</span></div>
          <table className="tbl-pad"><thead><tr><th>Paid by</th><th className="num">Paid</th><th className="num">Paid back</th><th className="num">To pay back</th></tr></thead>
            <tbody>{payers.map((p) => <tr key={p.name}><td>{p.name}</td><td className="num">{inr(p.paid)}</td><td className="num">{inr(p.repaid)}</td><td className="num">{p.owed ? <b>{inr(p.owed)}</b> : '–'}</td></tr>)}</tbody></table>
          {payers.length === 0 ? <div className="empty">Nothing to show yet.</div> : null}
        </div>
      </div>

      <datalist id="cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      <datalist id="modes">{PAYMENT_MODES.map((m) => <option key={m} value={m} />)}</datalist>
    </EventFrame>
  );
}
