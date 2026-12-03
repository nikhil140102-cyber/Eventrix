import { db } from './db.js';

// What an event manager can switch on or off for each event. `on` is the default for an event
// that has never been configured (so existing events keep behaving as before).
// Note: migrations 012 and 013 repeat the list of modules that are on by default (v_event_plan). Change both together.
export const FEATURES = [
  { key: 'plan', label: 'Plan', on: true, note: 'Stages and tasks for the whole event (Plan, Promote, Run, Wrap up), with status, dates and who manages each task.' },
  { key: 'checklist', label: 'Checklist', on: true, note: 'The before the event / event day / after the event list from the manager\'s sheet. Switch on the Plan, the Checklist or both.' },
  { key: 'itinerary', label: 'Itinerary', on: true, note: 'Pickups, transfers, meals and a "what is next" card for each guest.' },
  { key: 'cab', label: 'Cab', on: false, note: 'Part of the Itinerary. Cab bookings with driver details, the list of guests who need a cab for the vendor, and vendor quotes.' },
  { key: 'flight', label: 'Flight', on: false, note: 'Part of the Itinerary. Flights for each guest or host, and flight options to compare and pick.' },
  { key: 'hotel', label: 'Hotel', on: false, note: 'Part of the Itinerary. Hotel stays for each guest or host, and hotel options to compare and pick.' },
  { key: 'budget', label: 'Budget and expenses', on: true, note: 'Estimate the budget, record every expense with GST and who paid, and see the profit.' },
  { key: 'guest_list', label: 'Guest list', on: true, note: 'Who else is attending, as set by the guest-list visibility on the Details tab.' },
  { key: 'documents', label: 'ID documents (hotel pre-check-in)', on: false, note: 'Guests upload an ID scan with their consent. Sensitive: see the privacy notes.' },
  { key: 'support', label: 'Support contacts', on: true, note: 'A named contact per guest group, WhatsApp, and an escalation contact.' },
  { key: 'feedback', label: 'Feedback', on: true, note: 'The feedback form guests fill in after the event.' },
  { key: 'polls', label: 'Live polls', on: true, note: 'Polls guests vote in during the event.' },
  { key: 'wall', label: 'Social wall and photos', on: false, note: 'Optional. The wall itself arrives in a later phase; the switch is stored now.' },
];

// 'travel' (bookings) and 'hotel_flight' (options) are the older names. They are worked out from Cab, Flight and Hotel, so tasks and pages
// that still ask for them keep working, and the older presets and templates that list them switch on Flight and Hotel.
const LEGACY = ['travel', 'hotel_flight'];
export const FEATURE_KEYS = [...FEATURES.map((f) => f.key), ...LEGACY];
const withLegacy = (set) => {
  if (set.has('travel') || set.has('hotel_flight')) { set.add('flight'); set.add('hotel'); }
  set.delete('travel'); set.delete('hotel_flight');
  return set;
};
const derive = (set) => {
  if (set.has('cab') || set.has('flight') || set.has('hotel')) set.add('travel');
  if (set.has('flight') || set.has('hotel')) set.add('hotel_flight');
  return set;
};

// Two kinds of event from the brief: an evening event needs little, a MICE or off-site event needs travel.
export const KINDS = [
  { key: 'evening', label: 'Evening event (dinner, meetup)', features: ['plan', 'itinerary', 'guest_list', 'support', 'feedback', 'budget'] },
  { key: 'mice', label: 'MICE or off-site (1-2 days)', features: ['plan', 'checklist', 'itinerary', 'cab', 'flight', 'hotel', 'budget', 'guest_list', 'documents', 'support', 'feedback', 'polls'] },
  { key: 'other', label: 'Other (please describe)', features: ['plan', 'itinerary', 'guest_list', 'support', 'feedback', 'budget'] },
];

// What the person typed for "Others" (empty for the other kinds).
export const kindOtherFrom = (formData, kind) => (kind === 'other' ? String(formData.get('kind_other') ?? '').trim().slice(0, 80) : '');

export const presetFor = (kind) => (KINDS.find((k) => k.key === kind) || KINDS[1]).features;

// The set of enabled feature keys for an event.
export async function eventFeatures(eventId) {
  const rows = await db.rows('select feature_key, enabled from event_features where event_id = $1', [eventId]);
  const set = new Set(FEATURES.filter((f) => f.on).map((f) => f.key));
  for (const r of rows) {
    if (LEGACY.includes(r.feature_key)) continue;
    if (r.enabled) set.add(r.feature_key);
    else set.delete(r.feature_key);
  }
  return derive(set);
}

export async function writeFeatures(t, eventId, keys) {
  const on = withLegacy(new Set(keys));
  for (const f of [...FEATURES, ...LEGACY.map((key) => ({ key }))]) {
    const isOn = LEGACY.includes(f.key) ? derive(new Set(on)).has(f.key) : on.has(f.key);
    await t.query(
      `insert into event_features (event_id, feature_key, enabled) values ($1,$2,$3)
       on conflict (event_id, feature_key) do update set enabled = excluded.enabled`,
      [eventId, f.key, isOn]
    );
  }
}
