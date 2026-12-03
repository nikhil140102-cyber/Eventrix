'use server';

import { redirect } from 'next/navigation';
import { db } from '@/lib/db.js';
import { guard, str, url } from '@/lib/guard.js';
import { isUuid } from '@/lib/format.js';
import { audit } from '@/lib/audit.js';
import { syncGuestFromRegistration } from '@/lib/guestsync.js';
import { readPass } from '@/lib/qrpass.js';

// Check a person in (or undo it) on event day.
export async function toggleCheckIn(formData) {
  const id = str(formData, 'id');
  const returnTo = str(formData, 'return_to');
  const safe = /^\/(staff|admin\/events)\/[a-z0-9-]+/.test(returnTo) ? returnTo.split('?')[0] : '/staff';
  if (!isUuid(id)) redirect('/forbidden');
  const reg = await db.one('select id, event_id, status from registrations where id = $1', [id]);
  if (!reg) redirect('/forbidden');
  const user = await guard('registration.checkin', reg.event_id);
  const q = str(formData, 'q');
  if (!['confirmed', 'attended'].includes(reg.status)) {
    redirect(url(safe, { error: 'Only confirmed registrations can be checked in.', q }));
  }
  const checkingIn = reg.status === 'confirmed';
  await db.query(`update registrations set status = $2, checked_in_at = ${checkingIn ? 'now()' : 'null'} where id = $1`, [id, checkingIn ? 'attended' : 'confirmed']);
  await syncGuestFromRegistration(db, id);
  await audit(db, user.id, checkingIn ? 'registration.checked_in' : 'registration.check_in_undone', 'registration', id);
  redirect(url(safe, { q }));
}

// Reception desk: mark a guest or host as arrived (or undo it). Works on the guest list, so it covers hosts too.
export async function toggleArrival(formData) {
  const id = str(formData, 'id');
  const returnTo = str(formData, 'return_to');
  const safe = /^\/(reception|staff)\/[a-z0-9-]+/.test(returnTo) ? returnTo.split('?')[0] : '/reception';
  if (!isUuid(id)) redirect('/forbidden');
  const g = await db.one('select id, event_id, status, registration_id, full_name from guests where id = $1', [id]);
  if (!g) redirect('/forbidden');
  const user = await guard('reception.desk', g.event_id);
  const extra = { q: str(formData, 'q'), show: str(formData, 'show') };
  if (g.status === 'not_attended') redirect(url(safe, { ...extra, error: `${g.full_name} is marked "not attended". Ask the event team to change that first.` }));
  const arriving = g.status !== 'attended';
  await db.tx(async (t) => {
    await t.query('update guests set status = $2 where id = $1', [g.id, arriving ? 'attended' : 'confirmed']);
    // Keep the registration in step when this guest came from one.
    if (g.registration_id) {
      await t.query(
        `update registrations set status = $2, checked_in_at = ${arriving ? 'now()' : 'null'} where id = $1 and status in ('confirmed','attended')`,
        [g.registration_id, arriving ? 'attended' : 'confirmed']
      );
    }
    await audit(t, user.id, arriving ? 'guest.arrived' : 'guest.arrival_undone', 'guest', g.id, { event: g.event_id });
  });
  redirect(url(safe, extra));
}

// Reception desk: a scanned (or typed) QR pass marks the person as arrived. It answers with a small result the scanner shows on screen.
// Scanning someone who is already in never undoes anything; it just says so.
export async function scanArrival(slug, code) {
  const event = await db.one('select id from events where slug = $1', [String(slug || '')]);
  if (!event) return { ok: false, kind: 'invalid', message: 'Event not found.' };
  const user = await guard('reception.desk', event.id);
  const id = readPass(code);
  if (!id) return { ok: false, kind: 'invalid', message: 'This is not a valid pass.' };
  const g = await db.one('select id, event_id, status, registration_id, full_name, company, designation, side from guests where id = $1', [id]);
  if (!g) return { ok: false, kind: 'invalid', message: 'This pass is not on any guest list.' };
  if (g.event_id !== event.id) return { ok: false, kind: 'other_event', message: 'This pass is for a different event.' };
  const who = { name: g.full_name, company: g.company || '', designation: g.designation || '', side: g.side };
  if (g.status === 'not_attended') return { ok: false, kind: 'not_attending', ...who, message: `${g.full_name} is marked "not attended". Ask the event team.` };
  if (g.status === 'attended') return { ok: true, kind: 'already', ...who, message: `${g.full_name} has already arrived.` };
  await db.tx(async (t) => {
    await t.query("update guests set status = 'attended' where id = $1", [g.id]);
    if (g.registration_id) await t.query("update registrations set status = 'attended', checked_in_at = now() where id = $1 and status in ('confirmed','attended')", [g.registration_id]);
    await audit(t, user.id, 'guest.arrived', 'guest', g.id, { event: g.event_id, via: 'qr' });
  });
  return { ok: true, kind: 'arrived', ...who, message: `${g.full_name} is in.` };
}
