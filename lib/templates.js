// Saved event templates: the setup of one event kept so a new event can start from it.
// Kept out of the "use server" action files on purpose.

import { FEATURES, KINDS, eventFeatures, presetFor, writeFeatures } from './features.js';
import { formatOf } from './format.js';
import { seedStandardPlan } from './plan.js';

const DAY = 86400000;
const utcDay = (d) => {
  const x = new Date(d);
  return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate());
};
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const VISIBILITY = ['hidden', 'names', 'names_company'];

// Whatever is stored (an object, or JSON text), made safe to use.
export function cleanSettings(raw) {
  let s = raw;
  if (typeof s === 'string') {
    try { s = JSON.parse(s); } catch { s = {}; }
  }
  s = s && typeof s === 'object' ? s : {};
  const kind = KINDS.some((k) => k.key === s.kind) ? s.kind : 'mice';
  const featureKeys = Array.isArray(s.features) ? s.features.filter((k) => FEATURES.some((f) => f.key === k)) : presetFor(kind);
  const plan = (Array.isArray(s.plan) ? s.plan : []).slice(0, 20).map((st) => ({
    name: clip(st?.name, 120) || 'Stage',
    description: clip(st?.description, 400),
    offset: Number.isInteger(st?.offset) ? st.offset : null,
    tasks: (Array.isArray(st?.tasks) ? st.tasks : []).slice(0, 40).map((t) => ({
      title: clip(t?.title, 200) || 'Task',
      offset: Number.isInteger(t?.offset) ? t.offset : null,
    })),
  }));
  const capacity = Number.isInteger(s.capacity) && s.capacity >= 0 ? s.capacity : null;
  return {
    kind,
    kind_other: kind === 'other' ? clip(s.kind_other, 80) : '',
    format: formatOf(s.format),
    capacity,
    description: clip(s.description, 4000),
    guest_list_visibility: VISIBILITY.includes(s.guest_list_visibility) ? s.guest_list_visibility : 'names',
    approval_required: s.approval_required === true,
    features: featureKeys,
    plan,
  };
}

// Reads an event's setup. Plan dates are kept as days before or after the event starts, so the plan fits a new date.
export async function templateFromEvent(q, event) {
  const [on, stages, tasks] = await Promise.all([
    eventFeatures(event.id),
    q.rows('select id, name, description, due_on from event_stages where event_id = $1 order by position, created_at', [event.id]),
    q.rows('select stage_id, title, due_on from event_tasks where event_id = $1 order by position, created_at', [event.id]),
  ]);
  const base = event.starts_at ? utcDay(event.starts_at) : null;
  const off = (d) => (d && base != null ? Math.round((utcDay(d) - base) / DAY) : null);
  return cleanSettings({
    kind: event.kind,
    kind_other: event.kind_other,
    format: event.format,
    capacity: event.capacity,
    description: event.description,
    guest_list_visibility: event.guest_list_visibility,
    approval_required: event.approval_required,
    features: FEATURES.filter((f) => on.has(f.key)).map((f) => f.key),
    plan: stages.map((s) => ({
      name: s.name,
      description: s.description,
      offset: off(s.due_on),
      tasks: tasks.filter((t) => t.stage_id === s.id).map((t) => ({ title: t.title, offset: off(t.due_on) })),
    })),
  });
}

// Gives a new event the features, plan and guest settings of a template. q is db or a transaction client.
export async function applyTemplate(q, eventId, settings, startsAt) {
  await q.query('update events set guest_list_visibility = $2, approval_required = $3 where id = $1', [eventId, settings.guest_list_visibility, settings.approval_required]);
  await writeFeatures(q, eventId, settings.features);
  if (settings.plan.length === 0) return seedStandardPlan(q, eventId);
  const base = startsAt ? utcDay(startsAt) : null;
  const dueOf = (o) => (o != null && base != null ? new Date(base + o * DAY).toISOString().slice(0, 10) : null);
  for (let i = 0; i < settings.plan.length; i++) {
    const s = settings.plan[i];
    const stage = await q.one(
      `insert into event_stages (event_id, name, description, due_on, position) values ($1,$2,$3,$4::date,$5) returning id`,
      [eventId, s.name, s.description, dueOf(s.offset), i + 1]
    );
    for (let j = 0; j < s.tasks.length; j++) {
      await q.query(
        `insert into event_tasks (stage_id, event_id, title, due_on, position) values ($1,$2,$3,$4::date,$5)`,
        [stage.id, eventId, s.tasks[j].title, dueOf(s.tasks[j].offset ?? s.offset), j + 1]
      );
    }
  }
  return true;
}
