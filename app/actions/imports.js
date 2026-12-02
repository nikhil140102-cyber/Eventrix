'use server';

import { redirect } from 'next/navigation';
import { db } from '@/lib/db.js';
import { guard, str, url } from '@/lib/guard.js';
import { isEmail, isUuid } from '@/lib/format.js';
import { audit } from '@/lib/audit.js';
import { registerAttendee } from '@/lib/registration.js';
import { readSheet } from '@/lib/spreadsheet.js';
import { money } from '@/lib/money.js';
import { tabOfCategory } from '@/lib/quotegroups.js';

// Every export here is callable from the browser, so each one checks its own permission.

const MAX_BYTES = 4 * 1024 * 1024; // hosts like Vercel refuse request bodies above about 4.5 MB
const MAX_ROWS = 1000;
const REG_STATUS = ['pending', 'confirmed', 'waitlisted', 'cancelled', 'attended'];
const GUEST_STATUS = ['invited', 'confirmed', 'attended', 'not_attended'];
const guestStatus = (v) => { const t = String(v || '').trim().toLowerCase().replace(/[\s-]+/g, '_'); return t === 'yes' ? 'attended' : t === 'no' ? 'not_attended' : t; };
const yes = (v) => /^(y|yes|true|1|cab)$/i.test(String(v || '').trim());

async function loadEvent(formData) {
  const id = str(formData, 'event_id');
  const e = isUuid(id) ? await db.one('select id, slug, title from events where id = $1', [id]) : null;
  if (!e) redirect('/forbidden');
  return e;
}

// Reads the uploaded file, or redirects back with a clear message.
async function readUpload(formData, backTo, needEmail) {
  const file = formData.get('file');
  if (!file || typeof file === 'string' || !file.size) redirect(url(backTo, { error: 'Please choose an Excel (.xlsx) or CSV file to import.' }));
  if (file.size > MAX_BYTES) redirect(url(backTo, { error: 'That file is larger than 4 MB. Split it into smaller files.' }));
  let sheet;
  try {
    sheet = await readSheet(Buffer.from(await file.arrayBuffer()), file.name);
  } catch (err) {
    redirect(url(backTo, { error: err.message && err.message.startsWith('Please upload') ? err.message : 'We could not read that file. Save it again as .xlsx or .csv and try once more.' }));
  }
  if (sheet.rows.length === 0) redirect(url(backTo, { error: 'The file has no rows below the header row.' }));
  if (sheet.rows.length > MAX_ROWS) redirect(url(backTo, { error: `The file has ${sheet.rows.length} rows. Please import at most ${MAX_ROWS} at a time.` }));
  if (needEmail && !sheet.hasEmail) redirect(url(backTo, { error: 'The first row must contain column names, including an Email column. Download the sample sheet to see the layout.' }));
  return { sheet, filename: file.name };
}

async function saveRun(e, kind, filename, actor, summary) {
  const run = await db.one(
    `insert into import_runs (event_id, kind, filename, summary, created_by) values ($1,$2,$3,$4::jsonb,$5) returning id`,
    [e.id, kind, filename.slice(0, 200), JSON.stringify(summary), actor.id]
  );
  await audit(db, actor.id, `${kind}.imported`, 'event', e.id, { filename, created: summary.created, skipped: summary.skipped, already: summary.already });
  return run.id;
}

/* ---------- Registrations ---------- */

export async function importRegistrations(formData) {
  const e = await loadEvent(formData);
  const actor = await guard('registration.manage', e.id);
  const here = `/admin/events/${e.slug}/registrations`;
  const { sheet, filename } = await readUpload(formData, here, true);
  const sendLogins = str(formData, 'login') !== 'none';
  const defaultStatus = REG_STATUS.includes(str(formData, 'status')) ? str(formData, 'status') : 'confirmed';
  const event = await db.one('select * from events where id = $1', [e.id]);

  const seen = new Set();
  const out = [];
  let created = 0, newAccounts = 0, already = 0, skipped = 0;
  for (const r of sheet.rows) {
    const email = String(r.email || '').trim().toLowerCase();
    const line = { row: r._row, email, name: r.name || '' };
    if (!email) { out.push({ ...line, result: 'skipped', note: 'No email' }); skipped++; continue; }
    if (!isEmail(email)) { out.push({ ...line, result: 'skipped', note: 'Email does not look right' }); skipped++; continue; }
    if (seen.has(email)) { out.push({ ...line, result: 'skipped', note: 'Repeated in this file' }); skipped++; continue; }
    seen.add(email);
    const wanted = String(r.status || '').trim().toLowerCase();
    if (wanted && !REG_STATUS.includes(wanted)) { out.push({ ...line, result: 'skipped', note: `Unknown status "${r.status}"` }); skipped++; continue; }
    const pw = String(r.password || '');
    if (pw && pw.length < 8) { out.push({ ...line, result: 'skipped', note: 'Password is shorter than 8 characters' }); skipped++; continue; }
    const res = await registerAttendee({
      event,
      email,
      fullName: r.name || email.split('@')[0],
      phone: r.phone || '',
      company: r.company || '',
      jobTitle: r.job_title || '',
      status: wanted || defaultStatus,
      actorId: actor.id,
      chosenPassword: pw,
      silent: !sendLogins && !pw,
    });
    if (res.error) {
      if (res.error.includes('already registered')) { out.push({ ...line, result: 'already', note: 'Already registered for this event' }); already++; }
      else { out.push({ ...line, result: 'skipped', note: res.error }); skipped++; }
      continue;
    }
    created++;
    if (res.isNew) newAccounts++;
    out.push({ ...line, result: 'created', note: res.isNew ? 'New account' : 'Existing account, added to the event' });
  }
  const summary = { total: sheet.rows.length, created, newAccounts, already, skipped, ignored: sheet.ignored, sendLogins, rows: out.filter((x) => x.result !== 'created').slice(0, 300) };
  const id = await saveRun(e, 'registrations', filename, actor, summary);
  redirect(url(here, { import: id }));
}

/* ---------- Guests ---------- */

export async function importGuests(formData) { return runGuestImport(formData, 'guests'); }
// The Hosts tab uses the same sheet layout; everyone in it is added as a host.
export async function importHosts(formData) { return runGuestImport(formData, 'hosts'); }

async function runGuestImport(formData, as) {
  const e = await loadEvent(formData);
  const actor = await guard('guest.manage', e.id);
  const here = `/admin/events/${e.slug}/${as}`;
  const { sheet, filename } = await readUpload(formData, here, false);

  const existing = await db.rows('select lower(full_name) as n, lower(company) as c, lower(email) as e from guests where event_id = $1', [e.id]);
  const keys = new Set(existing.map((g) => (g.e ? `e:${g.e}` : `n:${g.n}|${g.c}`)));
  const out = [];
  let created = 0, already = 0, skipped = 0;
  for (const r of sheet.rows) {
    const name = String(r.name || '').trim();
    const email = String(r.email || '').trim().toLowerCase();
    const line = { row: r._row, email, name };
    if (!name) { out.push({ ...line, result: 'skipped', note: 'No name' }); skipped++; continue; }
    if (email && !isEmail(email)) { out.push({ ...line, result: 'skipped', note: 'Email does not look right' }); skipped++; continue; }
    const st = guestStatus(r.status);
    if (st && !GUEST_STATUS.includes(st)) { out.push({ ...line, result: 'skipped', note: `Unknown status "${r.status}"` }); skipped++; continue; }
    const company = String(r.company || '').trim();
    const key = email ? `e:${email}` : `n:${name.toLowerCase()}|${company.toLowerCase()}`;
    if (keys.has(key)) { out.push({ ...line, result: 'already', note: as === 'hosts' ? 'Already on the host or guest list' : 'Already on the guest list' }); already++; continue; }
    keys.add(key);
    const side = as === 'hosts' || /^host/i.test(String(r.side || '').trim()) ? 'host' : 'guest';
    await db.query(
      `insert into guests (event_id, full_name, company, email, phone, status, designation, invited_by, side, needs_cab, pickup_address, drop_address, absence_reason)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [e.id, name, company, email, String(r.phone || '').trim().slice(0, 40), st || 'invited', String(r.job_title || '').trim().slice(0, 80), String(r.invited_by || '').trim().slice(0, 80), side,
        yes(r.cab), String(r.pickup || '').trim().slice(0, 300), String(r.drop || '').trim().slice(0, 300), String(r.reason || '').trim().slice(0, 200)]
    );
    created++;
  }
  const summary = { total: sheet.rows.length, created, already, skipped, ignored: sheet.ignored, rows: out.filter((x) => x.result !== 'created').slice(0, 300) };
  const id = await saveRun(e, 'guests', filename, actor, summary);
  redirect(url(here, { import: id }));
}

/* ---------- Vendor quotes (Budget and quotes) ---------- */

// "2027-03-01", an Excel date, or 01/03/2027 (day first, as people write it in India) -> "2027-03-01", or '' when it is not a date.
function quoteDate(v) {
  const t = String(v || '').trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) { const d = t.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/); if (d) m = [0, d[3], d[2].padStart(2, '0'), d[1].padStart(2, '0')]; }
  if (!m) return '';
  const iso = `${m[1]}-${m[2]}-${m[3]}`;
  const dt = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== iso ? '' : iso;
}

export async function importQuotes(formData) {
  const actor = await guard('budget.manage');
  const tab = ['venue', 'meals', 'gifts', 'other'].includes(str(formData, 'tab')) ? str(formData, 'tab') : 'venue';
  const defaultCat = { venue: 'Venue', meals: 'Catering', gifts: 'Gifts', other: '' }[tab];
  const here = (p = {}) => url('/admin/budget', { tab, ...p });
  const file = formData.get('file');
  if (!file || typeof file === 'string' || !file.size) redirect(here({ error: 'Please choose an Excel (.xlsx) or CSV file to import.' }));
  if (file.size > MAX_BYTES) redirect(here({ error: 'That file is larger than 4 MB. Split it into smaller files.' }));
  let sheet;
  try { sheet = await readSheet(Buffer.from(await file.arrayBuffer()), file.name, 'quotes'); }
  catch (err) { redirect(here({ error: err.message && err.message.startsWith('Please upload') ? err.message : 'We could not read that file. Save it again as .xlsx or .csv and try once more.' })); }
  if (sheet.rows.length === 0) redirect(here({ error: 'The file has no rows below the header row.' }));
  if (sheet.rows.length > MAX_ROWS) redirect(here({ error: `The file has ${sheet.rows.length} rows. Please import at most ${MAX_ROWS} at a time.` }));
  if (!sheet.hasVendor) redirect(here({ error: 'The first row must contain column names, including a Vendor column. Download the sample sheet to see the layout.' }));

  const have = await db.rows('select lower(vendor) as v, lower(category) as c, lower(description) as d, amount from vendor_quotes');
  const keys = new Set(have.map((q) => `${q.v}|${q.c}|${q.d}|${Number(q.amount)}`));
  let created = 0, already = 0;
  const problems = [];
  const landed = {};
  for (const r of sheet.rows) {
    const vendor = String(r.vendor || '').trim().slice(0, 120);
    if (!vendor) { problems.push(`row ${r._row}: no vendor`); continue; }
    const raw = String(r.amount ?? '').trim();
    const amount = raw === '' ? 0 : money(raw);
    if (amount == null || amount < 0) { problems.push(`row ${r._row}: amount "${raw.slice(0, 20)}" is not a number`); continue; }
    const category = (String(r.category || '').trim() || defaultCat).slice(0, 60);
    const description = String(r.description || '').trim().slice(0, 200);
    const key = `${vendor.toLowerCase()}|${category.toLowerCase()}|${description.toLowerCase()}|${Number(amount)}`;
    if (keys.has(key)) { already++; continue; }
    keys.add(key);
    await db.query(
      `insert into vendor_quotes (vendor, category, description, amount, unit, valid_until, contact_name, contact_phone, notes, created_by) values ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,$10)`,
      [vendor, category, description, amount, String(r.unit || '').trim().slice(0, 40), quoteDate(r.valid_until) || null,
        String(r.contact_name || '').trim().slice(0, 80), String(r.contact_phone || '').trim().slice(0, 40), String(r.notes || '').trim().slice(0, 400), actor.id]
    );
    created++;
    const t = tabOfCategory(category); landed[t] = (landed[t] || 0) + 1;
  }
  await audit(db, actor.id, 'quotes.imported', 'vendor_quote', null, { filename: file.name, created, already, skipped: problems.length });
  const names = { venue: 'Venue and hotels', meals: 'Meals and drinks', gifts: 'Gifts', other: 'Other' };
  const where = Object.entries(landed).map(([k, n]) => `${n} in ${names[k]}`).join(', ');
  const parts = [`${created} ${created === 1 ? 'quote' : 'quotes'} imported${where ? ` (${where})` : ''}`];
  if (already) parts.push(`${already} already there`);
  if (problems.length) parts.push(`${problems.length} skipped: ${problems.slice(0, 4).join('; ')}${problems.length > 4 ? '...' : ''}`);
  redirect(here(created || !problems.length ? { notice: `${parts.join('. ')}.` } : { error: `${parts.join('. ')}.` }));
}
