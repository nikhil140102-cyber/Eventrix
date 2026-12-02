'use server';

import { redirect } from 'next/navigation';
import { db } from '@/lib/db.js';
import { registerAttendee } from '@/lib/registration.js';
import { str, url } from '@/lib/guard.js';
import { isEmail } from '@/lib/format.js';
import { recordFailure, tooMany } from '@/lib/ratelimit.js';
import { getSetting } from '@/lib/settings.js';

export async function registerForEvent(formData) {
  const slug = str(formData, 'slug');
  const back = `/e/${slug}`;
  const email = str(formData, 'email').toLowerCase();

  const event = await db.one(`select * from events where slug = $1 and status = 'open'`, [slug]);
  if (!event) redirect(url(back, { error: 'Registration for this event is closed.' }));
  if ((await getSetting('public_registration_enabled')) !== '1') redirect(url(back, { error: 'Registration is paused for now. Please contact the organiser.' }));
  if (!isEmail(email)) redirect(url(back, { error: 'Please enter a valid email address.' }));

  // Light protection against someone flooding one address with emails.
  const key = `register:${email}`;
  if (await tooMany(key, 5, 60 * 60 * 1000)) redirect(url(back, { error: 'Too many attempts. Please try again later.' }));
  await recordFailure(key);

  const pw = formData.get('password') ? String(formData.get('password')) : '';
  if (pw.length < 8) redirect(url(back, { error: 'Please choose a password of at least 8 characters.' }));
  if (pw !== String(formData.get('confirm') || '')) redirect(url(back, { error: 'The two passwords do not match.' }));

  const r = await registerAttendee({
    chosenPassword: pw,
    event,
    email,
    fullName: str(formData, 'full_name'),
    phone: str(formData, 'phone'),
    company: str(formData, 'company'),
    jobTitle: str(formData, 'job_title'),
    status: event.approval_required ? 'pending' : 'confirmed',
  });
  if (r.error) redirect(url(back, { error: r.error.includes('already') ? `${r.error} Log in to see your details.` : r.error }));
  redirect(url(back, event.approval_required ? { registered: '1', pending: '1' } : { registered: '1' }));
}
