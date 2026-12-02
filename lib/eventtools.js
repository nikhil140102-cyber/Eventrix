import { redirect } from 'next/navigation';
import { db } from './db.js';
import { isUuid } from './format.js';
import { str, url } from './guard.js';

// Shared by the event server actions. Not a 'use server' file on purpose: none of this is callable from the browser.

export const EVENT_TABS = [
  'registrations', 'guests', 'hosts', 'contacts', 'polls', 'feedback', 'plan', 'checklist', 'email',
  'setup', 'itinerary', 'travel', 'hotel', 'cab', 'budget', 'documents',
];

export async function eventById(id) {
  if (!isUuid(id)) redirect('/forbidden');
  const e = await db.one('select * from events where id = $1', [id]);
  if (!e) redirect('/forbidden');
  return e;
}

// Where to go after an action: the tab the form was on.
export function backTo(e, formData, params = {}, tab = null) {
  const t = tab ?? str(formData, 'tab');
  return url(`/admin/events/${e.slug}${EVENT_TABS.includes(t) ? `/${t}` : ''}`, params);
}

export const optNum = (v) => (v === '' || v == null ? null : Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : null);

// Is this person registered for the event? (Used so a booking, itinerary item or extra can only target a real guest.)
export async function registeredUser(eventId, userId) {
  if (!isUuid(userId)) return null;
  return db.one(
    `select u.id, u.full_name, u.email from users u join registrations r on r.user_id = u.id where r.event_id = $1 and u.id = $2`,
    [eventId, userId]
  );
}

export async function groupOf(eventId, groupId) {
  if (!isUuid(groupId)) return null;
  return db.one('select id, name from event_groups where id = $1 and event_id = $2', [groupId, eventId]);
}

export function httpUrl(v) {
  try {
    const u = new URL(String(v).trim());
    return ['http:', 'https:'].includes(u.protocol) ? u.toString() : null;
  } catch {
    return null;
  }
}
