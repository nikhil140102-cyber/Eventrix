import EventFrame, { Hid, loadAdminEvent } from '@/components/EventFrame.js';
import * as A from '@/app/actions/admin.js';
import { db } from '@/lib/db.js';
import TemplateCard from '@/components/TemplateCard.js';
import { can } from '@/lib/permissions.js';
import { TASK_STATUS, PRIORITIES } from '@/lib/plan.js';
import { IconSelect, PersonSelect, DateSelect } from '@/components/PlanControls.js';
import { Link as LinkIcon, Plus, Save, StatusIcon, Trash } from '@/components/icons.js';

export const dynamic = 'force-dynamic';

const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
const pretty = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');

export default async function PlanTab({ params, searchParams }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { event: e, user } = await loadAdminEvent(slug, 'plan.manage');
  const canTemplate = await can(user.id, 'event.create');
  const [stages, tasks, team] = await Promise.all([
    db.rows('select * from event_stages where event_id = $1 order by position, created_at', [e.id]),
    db.rows('select * from event_tasks where event_id = $1 order by position, created_at', [e.id]),
    db.rows(`select distinct u.id, coalesce(nullif(u.full_name,''), u.email) as name from users u join memberships m on m.user_id = u.id join roles r on r.id = m.role_id where r.key <> 'attendee' and u.status = 'active' order by 2`),
  ]);
  const byStage = (id) => tasks.filter((t) => t.stage_id === id);
  const total = tasks.length;
  const done = tasks.filter((t) => t.done).length;
  const current = stages.find((s) => byStage(s.id).some((t) => !t.done)) || null;
  const today = new Date().toISOString().slice(0, 10);
  const overdue = tasks.filter((t) => !t.done && t.due_on && day(t.due_on) < today).length;
  const dueSoon = tasks.filter((t) => !t.done && t.due_on && day(t.due_on) >= today && day(t.due_on) <= new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)).length;
  const counts = TASK_STATUS.map(([k, label]) => [k, label, tasks.filter((t) => t.status === k).length]).filter(([, , n]) => n > 0);

  return (
    <EventFrame event={e} tab="plan" sp={sp}>
      {stages.length === 0 ? (
        <div className="card empty-plan">
          <h2>Start your plan</h2>
          <p className="muted">A plan is a few stages (Plan, Promote, Run, Wrap up) with a checklist in each. Start from the standard one and change anything.</p>
          <form action={A.startStandardPlan}><Hid eventId={e.id} tab="plan" /><button>Use the standard plan</button></form>
        </div>
      ) : (
        <>
          <div className="plan-top">
            <div>
              <div className="plan-count"><b>{done}</b> of {total} tasks done{canTemplate ? <a href="#save-template" className="small tpl-link">Save as template</a> : null}</div>
              <div className="prog wide"><i style={{ width: `${total ? Math.round((done * 100) / total) : 0}%` }} /></div>
              <div className="chips">{overdue ? <span className="chip st-late">Overdue {overdue}</span> : null}{dueSoon ? <span className="chip st-soon">Due in 7 days {dueSoon}</span> : null}{counts.map(([k, label, n]) => <span key={k} className={`chip st-${k}`}>{label} {n}</span>)}</div>
              <div className="legend muted small">{TASK_STATUS.map(([k, label]) => <span key={k} className={`st-${k}`}><StatusIcon value={k} size={14} />{label}</span>)}</div>
            </div>
            <ol className="steps">
              {stages.map((s, i) => {
                const ts = byStage(s.id);
                const d = ts.filter((t) => t.done).length;
                const complete = ts.length > 0 && d === ts.length;
                return (
                  <li key={s.id} className={complete ? 'done' : current?.id === s.id ? 'now' : ''}>
                    <span className="dotn">{complete ? '✓' : i + 1}</span>
                    <b>{s.name}</b>
                    <small>{d}/{ts.length}{s.due_on ? ` · ${pretty(s.due_on)}` : ''}</small>
                  </li>
                );
              })}
            </ol>
          </div>

          {stages.map((s, i) => {
            const ts = byStage(s.id);
            const d = ts.filter((t) => t.done).length;
            const fid = `st-${s.id}`;
            return (
              <section key={s.id} className="card stage">
                <div className="stage-head">
                  <span className="dotn big">{i + 1}</span>
                  <div className="stage-fields">
                    <input form={fid} name="name" defaultValue={s.name} className="stage-name" aria-label="Stage name" />
                    <input form={fid} name="description" defaultValue={s.description} placeholder="What this stage is for" aria-label="Description" />
                  </div>
                  <IconSelect kind="prio" form={fid} name="priority" defaultValue={s.priority} options={PRIORITIES} label="Priority" />
                  <DateSelect form={fid} name="due_on" defaultValue={day(s.due_on)} label="Stage due date" />
                  <input form={fid} name="position" type="number" defaultValue={s.position} aria-label="Order" className="w-num" title="Order" />
                  <form id={fid} action={A.updateStage}><Hid eventId={e.id} tab="plan" id={s.id} /><button className="small ib" aria-label="Save stage" title="Save stage"><Save /></button></form>
                  <form action={A.deleteStage}><Hid eventId={e.id} tab="plan" id={s.id} /><button className="small danger ib" aria-label="Remove stage" title="Remove stage"><Trash /></button></form>
                </div>
                <div className="stage-prog"><div className="prog"><i style={{ width: `${ts.length ? Math.round((d * 100) / ts.length) : 0}%` }} /></div><span className="muted small">{d} of {ts.length} done</span></div>

                {ts.map((t) => {
                  const tf = `t-${t.id}`;
                  const late = !t.done && t.due_on && day(t.due_on) < today;
                  return (
                    <div key={t.id} className={`task${t.done ? ' is-done' : ''}`}>
                      <form action={A.toggleTask}><Hid eventId={e.id} tab="plan" id={t.id} /><button className={`check${t.done ? ' on' : ''}`} aria-label={t.done ? 'Mark as not done' : 'Mark as done'}>{t.done ? '✓' : ''}</button></form>
                      <input form={tf} name="title" defaultValue={t.title} className="task-title" aria-label="Task" />
                      <IconSelect kind="status" form={tf} name="status" defaultValue={t.status} options={TASK_STATUS} label="Status" />
                      <span className="dep" title={t.depends_on ? `Depends on: ${t.depends_on}` : 'Depends on (client, vendor...)'}><LinkIcon /><input form={tf} name="depends_on" defaultValue={t.depends_on} aria-label="Depends on" className="task-dep" /></span>
                      <PersonSelect form={tf} name="assignee_id" defaultValue={t.assignee_id || ''} people={team} />
                      <DateSelect form={tf} name="due_on" defaultValue={day(t.due_on)} late={!!late} />
                      <form id={tf} action={A.updateTask}><Hid eventId={e.id} tab="plan" id={t.id} /><button className="small secondary ib" aria-label="Save task" title="Save task"><Save /></button></form>
                      <form action={A.deleteTask}><Hid eventId={e.id} tab="plan" id={t.id} /><button className="small danger ib" aria-label="Remove task" title="Remove task"><Trash /></button></form>
                    </div>
                  );
                })}

                <form action={A.addTask} className="task add">
                  <Hid eventId={e.id} tab="plan" extra={{ stage_id: s.id }} />
                  <span className="check ghost">+</span>
                  <input name="title" placeholder="Add a task" aria-label="New task" required className="task-title" />
                  <span className="dep" title="Depends on (client, vendor...)"><LinkIcon /><input name="depends_on" aria-label="Depends on" className="task-dep" /></span>
                  <PersonSelect name="assignee_id" defaultValue="" people={team} />
                  <DateSelect name="due_on" defaultValue="" />
                  <button className="small ib" aria-label="Add task" title="Add task"><Plus /></button>
                </form>
              </section>
            );
          })}
        </>
      )}

      <form action={A.addStage} className="card">
        <h2>Add a stage</h2>
        <Hid eventId={e.id} tab="plan" />
        <div className="form-grid">
          <div><label htmlFor="g_name">Stage name</label><input id="g_name" name="name" required placeholder="e.g. Sponsors" /></div>
          <div><label htmlFor="g_desc">What it is for</label><input id="g_desc" name="description" /></div>
          <div><label htmlFor="g_prio">Priority</label><select id="g_prio" name="priority" defaultValue="2">{PRIORITIES.map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select></div>
          <div><label htmlFor="g_due">Due</label><input id="g_due" name="due_on" type="date" /></div>
        </div>
        <button>Add stage</button>
      </form>

      {canTemplate && stages.length > 0 ? <div id="save-template"><TemplateCard event={e} tab="plan" /></div> : null}
    </EventFrame>
  );
}
