'use server';

import { redirect } from 'next/navigation';
import { db } from '@/lib/db.js';
import { guard, str, url } from '@/lib/guard.js';
import { isEmail, isUuid } from '@/lib/format.js';
import { audit } from '@/lib/audit.js';
import { registerAttendee } from '@/lib/registration.js';
import { readSheet } from '@/lib/spreadsheet.js';
import { money, money0 } from '@/lib/money.js';
import { fromInput } from '@/lib/format.js';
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

/* ---------- Budget lines, hotel and flight options, itinerary (per event) ---------- */

// Reads the upload for one of these modules, or redirects back to `here` with a clear message.
async function readModuleUpload(formData, here, mode, needs, needLabel) {
  const file = formData.get('file');
  if (!file || typeof file === 'string' || !file.size) redirect(here({ error: 'Please choose an Excel (.xlsx) or CSV file to import.' }));
  if (file.size > MAX_BYTES) redirect(here({ error: 'That file is larger than 4 MB. Split it into smaller files.' }));
  let sheet;
  try { sheet = await readSheet(Buffer.from(await file.arrayBuffer()), file.name, mode); }
  catch (err) { redirect(here({ error: err.message && err.message.startsWith('Please upload') ? err.message : 'We could not read that file. Save it again as .xlsx or .csv and try once more.' })); }
  if (sheet.rows.length === 0) redirect(here({ error: 'The file has no rows below the header row.' }));
  if (sheet.rows.length > MAX_ROWS) redirect(here({ error: `The file has ${sheet.rows.length} rows. Please import at most ${MAX_ROWS} at a time.` }));
  if (!sheet.has.has(needs)) redirect(here({ error: `The first row must contain column names, including ${needLabel}. Download the sample sheet to see the layout.` }));
  return { sheet, filename: file.name };
}
function finishImport(here, noun, created, already, problems) {
  const parts = [`${created} ${noun}${created === 1 ? '' : 's'} imported`];
  if (already) parts.push(`${already} already there`);
  if (problems.length) parts.push(`${problems.length} skipped: ${problems.slice(0, 4).join('; ')}${problems.length > 4 ? '...' : ''}`);
  redirect(here(created || !problems.length ? { notice: `${parts.join('. ')}.` } : { error: `${parts.join('. ')}.` }));
}
// "2027-03-17", "17/03/2027" or an Excel date -> "2027-03-17" ('' when not a date). Also returns the time part as "HH:MM" when there is one.
function dayAndTime(v) {
  const t = String(v || '').trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s]+(\d{1,2}):(\d{2}))?/);
  let day = '', hh = '', mm = '';
  if (m) { day = `${m[1]}-${m[2]}-${m[3]}`; hh = m[4] || ''; mm = m[5] || ''; }
  else {
    m = t.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:[T\s]+(\d{1,2}):(\d{2}))?/);
    if (m) { day = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; hh = m[4] || ''; mm = m[5] || ''; }
  }
  if (!day) return { day: '', time: '' };
  const dt = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== day) return { day: '', time: '' };
  return { day, time: hh ? `${hh.padStart(2, '0')}:${mm}` : '' };
}
// "07:30", "7:30 PM" or an Excel time cell -> "07:30" ('' when not a time).
function timeOf(v) {
  const m = String(v || '').match(/(\d{1,2}):(\d{2})/);
  if (!m) return '';
  let h = Number(m[1]);
  if (/pm/i.test(String(v)) && h < 12) h += 12;
  if (/am/i.test(String(v)) && h === 12) h = 0;
  return h > 23 || Number(m[2]) > 59 ? '' : `${String(h).padStart(2, '0')}:${m[2]}`;
}

export async function importBudgetLines(formData) {
  const e = await loadEvent(formData);
  const actor = await guard('budget.manage', e.id);
  const here = (p = {}) => url(`/admin/events/${e.slug}/budget`, p);
  const { sheet, filename } = await readModuleUpload(formData, here, 'lines', 'item', 'an Item column');
  const have = await db.rows('select lower(item) as i, immediate, later from budget_lines where event_id = $1', [e.id]);
  const keys = new Set(have.map((l) => `${l.i}|${Number(l.immediate)}|${Number(l.later)}`));
  let created = 0, already = 0;
  const problems = [];
  for (const r of sheet.rows) {
    const item = String(r.item || '').trim().slice(0, 120);
    if (!item) { problems.push(`row ${r._row}: no item`); continue; }
    const amt = (v) => (String(v ?? '').trim() === '' ? 0 : money(v));
    const now = amt(r.immediate), later = amt(r.later);
    if (now == null || later == null) { problems.push(`row ${r._row}: an amount is not a number`); continue; }
    const key = `${item.toLowerCase()}|${now}|${later}`;
    if (keys.has(key)) { already++; continue; }
    keys.add(key);
    await db.query(
      `insert into budget_lines (event_id, item, immediate, later, payment_mode, position) values ($1,$2,$3,$4,$5,(select coalesce(max(position),0)+1 from budget_lines where event_id = $1))`,
      [e.id, item, now, later, String(r.payment_mode || '').trim().slice(0, 40)]
    );
    created++;
  }
  await audit(db, actor.id, 'budget.lines_imported', 'event', e.id, { filename, created, already, skipped: problems.length });
  finishImport(here, 'budget line', created, already, problems);
}

export async function importTravelOptions(formData) {
  const e = await loadEvent(formData);
  const actor = await guard('travel.manage', e.id);
  const here = (p = {}) => url(`/admin/events/${e.slug}/hotel`, p);
  const { sheet, filename } = await readModuleUpload(formData, here, 'options', 'name', 'a Name column (the airline or hotel)');
  const have = await db.rows('select kind, lower(name) as n, lower(leg) as l, flight_no, on_date, check_in from travel_options where event_id = $1', [e.id]);
  const d = (x) => (x ? new Date(x).toISOString().slice(0, 10) : '');
  const keys = new Set(have.map((o) => `${o.kind}|${o.n}|${o.l}|${String(o.flight_no).toLowerCase()}|${d(o.on_date)}|${d(o.check_in)}`));
  let created = 0, already = 0;
  const problems = [];
  for (const r of sheet.rows) {
    const name = String(r.name || '').trim().slice(0, 120);
    if (!name) { problems.push(`row ${r._row}: no name`); continue; }
    const t = String(r.kind || '').trim().toLowerCase();
    const kind = /hotel|stay|room/.test(t) ? 'hotel' : /flight|air/.test(t) ? 'flight' : (r.check_in || r.room_type || r.address) ? 'hotel' : 'flight';
    const price = String(r.price ?? '').trim() === '' ? null : money(r.price);
    if (String(r.price ?? '').trim() !== '' && price == null) { problems.push(`row ${r._row}: price is not a number`); continue; }
    const rooms = Number.parseInt(String(r.rooms || ''), 10);
    const onDate = dayAndTime(r.on_date).day || null, arrOn = dayAndTime(r.arr_on).day || null;
    const ci = dayAndTime(r.check_in).day || null, co = dayAndTime(r.check_out).day || null;
    const leg = String(r.leg || '').trim().slice(0, 80), fno = String(r.flight_no || '').trim().slice(0, 20).toUpperCase();
    const key = `${kind}|${name.toLowerCase()}|${leg.toLowerCase()}|${fno.toLowerCase()}|${onDate || ''}|${ci || ''}`;
    if (keys.has(key)) { already++; continue; }
    keys.add(key);
    await db.query(
      `insert into travel_options (event_id, kind, leg, name, on_date, dep_time, arr_time, distance, price, notes, flight_no, arr_on, check_in, check_out, room_type, rooms, address, contact, position)
       values ($1,$2,$3,$4,$5::date,$6,$7,$8,$9,$10,$11,$12::date,$13::date,$14::date,$15,$16,$17,$18,(select coalesce(max(position),0)+1 from travel_options where event_id = $1 and kind = $2))`,
      [e.id, kind, leg, name, onDate, timeOf(r.dep_time), timeOf(r.arr_time), String(r.distance || '').trim().slice(0, 120), price, String(r.notes || '').trim().slice(0, 300),
        fno, arrOn, ci, co, String(r.room_type || '').trim().slice(0, 80), Number.isFinite(rooms) && rooms > 0 && rooms < 10000 ? rooms : null,
        String(r.address || '').trim().slice(0, 200), String(r.contact || '').trim().slice(0, 80)]
    );
    created++;
  }
  await audit(db, actor.id, 'travel.options_imported', 'event', e.id, { filename, created, already, skipped: problems.length });
  finishImport(here, 'flight or hotel option', created, already, problems);
}

const ITEM_TYPES = ['session', 'flight', 'pickup', 'transfer', 'hotel', 'meal', 'other'];
export async function importItinerary(formData) {
  const e = await loadEvent(formData);
  const actor = await guard('itinerary.manage', e.id);
  const here = (p = {}) => url(`/admin/events/${e.slug}/itinerary`, p);
  const { sheet, filename } = await readModuleUpload(formData, here, 'itinerary', 'title', 'a Title column');
  const have = await db.rows('select type, lower(title) as t, starts_at from itinerary_items where event_id = $1 and user_id is null and group_id is null', [e.id]);
  const keys = new Set(have.map((i) => `${i.type}|${i.t}|${i.starts_at ? new Date(i.starts_at).toISOString() : ''}`));
  let created = 0, already = 0;
  const problems = [];
  for (const r of sheet.rows) {
    const title = String(r.title || '').trim().slice(0, 200);
    if (!title) { problems.push(`row ${r._row}: no title`); continue; }
    const type = String(r.type || '').trim().toLowerCase() || 'session';
    if (!ITEM_TYPES.includes(type)) { problems.push(`row ${r._row}: unknown type "${type.slice(0, 20)}"`); continue; }
    const when = (v) => { const x = dayAndTime(v); return x.day ? fromInput(`${x.day}T${x.time || '00:00'}`) : null; };
    const startsRaw = String(r.starts_at || '').trim(), endsRaw = String(r.ends_at || '').trim();
    const starts = when(startsRaw), ends = when(endsRaw);
    if ((startsRaw && !starts) || (endsRaw && !ends)) { problems.push(`row ${r._row}: the date is not written like 2027-03-17 08:00`); continue; }
    const key = `${type}|${title.toLowerCase()}|${starts || ''}`;
    if (keys.has(key)) { already++; continue; }
    keys.add(key);
    await db.query(
      `insert into itinerary_items (event_id, user_id, group_id, type, title, starts_at, ends_at, location, notes) values ($1,null,null,$2,$3,$4,$5,$6,$7)`,
      [e.id, type, title, starts, ends, String(r.location || '').trim().slice(0, 200), String(r.notes || '').trim().slice(0, 500)]
    );
    created++;
  }
  await audit(db, actor.id, 'itinerary.imported', 'event', e.id, { filename, created, already, skipped: problems.length });
  finishImport(here, 'itinerary item', created, already, problems);
}
