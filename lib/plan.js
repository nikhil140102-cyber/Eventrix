// Where a task stands, as in the manager's sheet. "Not required" counts as finished: nothing is left to do.
export const TASK_STATUS = [
  ['pending', 'Pending'],
  ['initiated', 'Initiated'],
  ['in_progress', 'Work in progress'],
  ['almost_done', 'Almost done'],
  ['done', 'Done'],
  ['not_required', 'Not required'],
];
export const statusLabel = (k) => (TASK_STATUS.find(([key]) => key === k) || TASK_STATUS[0])[1];
export const isFinished = (k) => k === 'done' || k === 'not_required';
export const PRIORITIES = [[1, 'Priority 1'], [2, 'Priority 2'], [3, 'Priority 3'], [4, 'Priority 4']];

// The standard plan every new event starts with. Everything in it can be renamed, reordered or removed.
// Kept out of the "use server" action files on purpose.

const STANDARD = [
  { name: 'Plan', description: 'Decide what the event is and lock the basics.', offset: -45, tasks: ['Set goals, budget and target attendance', 'Confirm date and venue', 'Build the agenda and book speakers'] },
  { name: 'Promote', description: 'Open registration and get people in.', offset: -21, tasks: ['Open registration', 'Send invitations and reminders', 'Prepare guest list and support contacts'] },
  { name: 'Run', description: 'Everything for the day itself.', offset: 0, tasks: ['Prepare polls and the feedback form', 'Brief staff and assign check-in', 'Check people in on the day'] },
  { name: 'Wrap up', description: 'Close the loop after the event.', offset: 7, tasks: ['Send a thank-you email', 'Review feedback results', 'Export registrations and close the event'] },
];

// q is db or a transaction client. Does nothing if the event already has stages.
export async function seedStandardPlan(q, eventId, { doneUpTo = 0 } = {}) {
  const has = await q.one('select 1 as x from event_stages where event_id = $1 limit 1', [eventId]);
  if (has) return false;
  const ev = await q.one('select starts_at from events where id = $1', [eventId]);
  let n = 0;
  for (let i = 0; i < STANDARD.length; i++) {
    const s = STANDARD[i];
    const due = ev?.starts_at ? new Date(new Date(ev.starts_at).getTime() + s.offset * 86400000).toISOString().slice(0, 10) : null;
    const stage = await q.one(
      `insert into event_stages (event_id, name, description, due_on, position) values ($1,$2,$3,$4::date,$5) returning id`,
      [eventId, s.name, s.description, due, i + 1]
    );
    for (let j = 0; j < s.tasks.length; j++) {
      const done = n < doneUpTo;
      await q.query(
        `insert into event_tasks (stage_id, event_id, title, due_on, done, done_at, position, status) values ($1,$2,$3,$4::date,$5,$6,$7,$8)`,
        [stage.id, eventId, s.tasks[j], due, done, done ? new Date().toISOString() : null, j + 1, done ? 'done' : 'pending']
      );
      n++;
    }
  }
  return true;
}
