import { db } from './db.js';

// What an event manager can switch on or off for each event. `on` is the default for an event
// that has never been configured (so existing events keep behaving as before).
// Note: migrations 012 and 013 repeat the list of modules that are on by default (v_event_plan). Change both together.
export const FEATURES = [
  { key: 'plan', label: 'Plan', on: true, note: 'Stages and tasks for the whole event (Plan, Promote, Run, Wrap up), with status, dates and who manages each task.' },
  { key: 'checklist', label: 'Checklist', on: true, note: 'The before the event / event day / after the event list from the manager\'s sheet. Switch on the Plan, the Checklist or both.' },
  { key: 'itinerary', label: 'Itinerary', on: true, note: 'Pickups, transfers, meals and a "what is next" card for each guest.' },
  { key: 'travel', label: 'Guest tickets and stay', on: false, note: 'Flights and hotel details you enter for each guest. Guests see only what you add.' },
  { key: 'hotel_flight', label: 'Hotel and flight options', on: false, note: 'Compare flights and hotels (date, times, distance, price) and mark the one you pick.' },
  { key: 'cab', label: 'Cab list and vendor quotes', on: false, note: 'The list of guests who need a cab, ready to send to the vendor, and the quotes vendors give you.' },
  { key: 'budget', label: 'Budget and expenses', on: true, note: 'Estimate the budget, record every expense with GST and who paid, and see the profit.' },
  { key: 'guest_list', label: 'Guest list', on: true, note: 'Who else is attending, as set by the guest-list visibility on the Details tab.' },
  { key: 'documents', label: 'ID documents (hotel pre-check-in)', on: false, note: 'Guests upload an ID scan with their consent. Sensitive: see the privacy notes.' },
  { key: 'support', label: 'Support contacts', on: true, note: 'A named contact per guest group, WhatsApp, and an escalation contact.' },
  { key: 'feedback', label: 'Feedback', on: true, note: 'The feedback form guests fill in after the event.' },
  { key: 'polls', label: 'Live polls', on: true, note: 'Polls guests vote in during the event.' },
  { key: 'wall', label: 'Social wall and photos', on: false, note: 'Optional. The wall itself arrives in a later phase; the switch is stored now.' },
];

export const FEATURE_KEYS = FEATURES.map((f) => f.key);

// Two kinds of event from the brief: an evening event needs little, a MICE or off-site event needs travel.
export const KINDS = [
  { key: 'evening', label: 'Evening event (cocktail dinner, meetup)', features: ['plan', 'itinerary', 'guest_list', 'support', 'feedback', 'budget'] },
  { key: 'mice', label: 'MICE or off-site (1-2 days, travel managed)', features: ['plan', 'checklist', 'itinerary', 'travel', 'hotel_flight', 'cab', 'budget', 'guest_list', 'documents', 'support', 'feedback', 'polls'] },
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
    if (r.enabled) set.add(r.feature_key);
    else set.delete(r.feature_key);
  }
  return set;
}

export async function writeFeatures(t, eventId, keys) {
  const on = new Set(keys);
  for (const f of FEATURES) {
    await t.query(
      `insert into event_features (event_id, feature_key, enabled) values ($1,$2,$3)
       on conflict (event_id, feature_key) do update set enabled = excluded.enabled`,
      [eventId, f.key, on.has(f.key)]
    );
  }
}
