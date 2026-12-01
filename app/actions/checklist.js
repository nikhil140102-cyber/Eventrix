'use server';

import { redirect } from 'next/navigation';
import { db } from '@/lib/db.js';
import { guard, str, url } from '@/lib/guard.js';
import { isUuid } from '@/lib/format.js';
import { eventById } from '@/lib/eventtools.js';
import { PHASES, writeChecklist } from '@/lib/templates.js';
import { TASK_STATUS, isFinished } from '@/lib/plan.js';
import { EXCEL_TEMPLATE } from '@/lib/builtin-templates.js';

// The event-day checklist. Every export is callable from the browser, so each one checks its own permission.

async function checklistEvent(formData) {
  const e = await eventById(str(formData, 'event_id'));
  await guard('plan.manage', e.id);
  return e;
}
const back = (e, p = {}, phase = '') => url(`/admin/events/${e.slug}/checklist`, phase ? { ...p, phase } : p);
const phaseOf = (v) => (PHASES.includes(v) ? v : 'pre');

export async function addChecklistItem(formData) {
  const e = await checklistEvent(formData);
  const phase = phaseOf(str(formData, 'phase'));
  const item = str(formData, 'item').slice(0, 300);
  if (!item) redirect(back(e, { error: 'Please enter the item.' }, phase));
  const asked = str(formData, 'status');
  const status = TASK_STATUS.some(([k]) => k === asked) ? asked : 'pending';
  await db.query(
    `insert into event_checklist (event_id, phase, section, item, owner, status, done, done_at, position)
     values ($1,$2,$3,$4,$5,$6,$7,case when $7::boolean then now() else null end,(select coalesce(max(position),0)+1 from event_checklist where event_id = $1))`,
    [e.id, phase, str(formData, 'section').slice(0, 80), item, str(formData, 'owner').slice(0, 80), status, isFinished(status)]
  );
  redirect(back(e, { notice: 'Item added.' }, phase));
}

export async function updateChecklistItem(formData) {
  const e = await checklistEvent(formData);
  const id = str(formData, 'id');
  const item = str(formData, 'item').slice(0, 300);
  const phase = phaseOf(str(formData, 'phase'));
  if (!isUuid(id) || !item) redirect(back(e, { error: 'An item needs some text.' }, phase));
  const asked = str(formData, 'status');
  const status = TASK_STATUS.some(([k]) => k === asked) ? asked : null;
  await db.query(
    `update event_checklist set item=$3, section=$4, owner=$5,
       status = coalesce($6::text, status),
       done = case when $6::text is null then done else $7::boolean end,
       done_at = case when $6::text is null then done_at when $7::boolean then coalesce(done_at, now()) else null end
     where id=$1 and event_id=$2`,
    [id, e.id, item, str(formData, 'section').slice(0, 80), str(formData, 'owner').slice(0, 80), status, status ? isFinished(status) : false]
  );
  redirect(back(e, { notice: 'Item saved.' }, phase));
}

export async function toggleChecklistItem(formData) {
  const e = await checklistEvent(formData);
  const id = str(formData, 'id');
  if (isUuid(id)) await db.query(`update event_checklist set done = not done, status = case when done then 'pending' else 'done' end, done_at = case when done then null else now() end where id=$1 and event_id=$2`, [id, e.id]);
  redirect(back(e, {}, phaseOf(str(formData, 'phase'))));
}

export async function deleteChecklistItem(formData) {
  const e = await checklistEvent(formData);
  const id = str(formData, 'id');
  if (isUuid(id)) await db.query('delete from event_checklist where id=$1 and event_id=$2', [id, e.id]);
  redirect(back(e, { notice: 'Item removed.' }, phaseOf(str(formData, 'phase'))));
}

// Adds the standard event-flow checklist (from the manager's sheet) to an event that has none yet.
export async function loadStandardChecklist(formData) {
  const e = await checklistEvent(formData);
  const has = await db.one('select count(*)::int as n from event_checklist where event_id = $1', [e.id]);
  if (has.n > 0) redirect(back(e, { error: 'This event already has a checklist.' }));
  const n = await writeChecklist(db, e.id, EXCEL_TEMPLATE.checklist);
  redirect(back(e, { notice: `Standard checklist added (${n} items). Edit anything you like.` }));
}
