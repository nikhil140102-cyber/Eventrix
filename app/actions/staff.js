'use server';

import { redirect } from 'next/navigation';
import { db } from '@/lib/db.js';
import { guard, str, url } from '@/lib/guard.js';
import { isUuid } from '@/lib/format.js';
import { audit } from '@/lib/audit.js';
import { syncGuestFromRegistration } from '@/lib/guestsync.js';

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
