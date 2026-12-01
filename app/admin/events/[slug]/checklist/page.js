import EventFrame, { Hid, loadAdminEvent } from '@/components/EventFrame.js';
import TemplateCard from '@/components/TemplateCard.js';
import * as C from '@/app/actions/checklist.js';
import { can } from '@/lib/permissions.js';
import { db } from '@/lib/db.js';
import { TASK_STATUS } from '@/lib/plan.js';
import { IconSelect } from '@/components/PlanControls.js';
import { Person, Save, StatusIcon, Trash } from '@/components/icons.js';

export const dynamic = 'force-dynamic';

const PHASES = [
  ['pre', 'Before the event', 'Book, print, order and confirm.'],
  ['day', 'Event day', 'Set up, check and hand over on the day.'],
  ['post', 'After the event', 'Collect, close and follow up.'],
];

export default async function ChecklistTab({ params, searchParams }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { event: e, user } = await loadAdminEvent(slug, 'plan.manage');
  const canTemplate = await can(user.id, 'event.create');
  const items = await db.rows('select * from event_checklist where event_id = $1 order by position, created_at', [e.id]);
  const phase = PHASES.some(([k]) => k === sp.phase) ? sp.phase : 'pre';
  const count = (k) => items.filter((i) => i.phase === k);
  const shown = count(phase);
  // Group the shown items by section, keeping the order they were added in.
  const sections = [];
  for (const i of shown) {
    let s = sections.find((x) => x.name === i.section);
    if (!s) { s = { name: i.section, rows: [] }; sections.push(s); }
    s.rows.push(i);
  }
  const sectionNames = [...new Set(items.map((i) => i.section).filter(Boolean))];
  const label = (k) => PHASES.find(([x]) => x === k)[1];

  return (
    <EventFrame event={e} tab="checklist" sp={sp}>
      {items.length === 0 ? (
        <div className="card empty-plan">
          <h2>Start the event-day checklist</h2>
          <p className="muted">One list for the whole event, in three parts: before, on the day and after. Each item has a status and a person managing it. Start from the standard checklist (registration desk, venue, cab, photographer, food and drinks, giveaways) and change anything.</p>
          <form action={C.loadStandardChecklist}><Hid eventId={e.id} tab="checklist" /><button>Use the standard checklist</button></form>
        </div>
      ) : (
        <>
          <div className="phase-tabs">
            {PHASES.map(([k, name]) => {
              const all = count(k); const d = all.filter((i) => i.done).length;
              return <a key={k} href={`/admin/events/${e.slug}/checklist?phase=${k}`} className={k === phase ? 'on' : ''}>{name} <small>{d}/{all.length}</small></a>;
            })}
          </div>
          <p className="muted small" style={{ margin: '0 0 6px' }}>{PHASES.find(([k]) => k === phase)[2]}</p>
          <div className="legend muted small" style={{ margin: '0 0 12px' }}>{TASK_STATUS.map(([k, l]) => <span key={k} className={`st-${k}`}><StatusIcon value={k} size={14} />{l}</span>)}</div>

          {sections.length === 0 ? <div className="card empty">Nothing here yet. Add an item below.</div> : null}
          {sections.map((s) => (
            <section key={s.name || '_'} className="card tight">
              <div className="toolbar"><b>{s.name || 'General'}</b><span className="muted small">{s.rows.filter((i) => i.done).length} of {s.rows.length} done</span></div>
              {s.rows.map((i) => {
                const fid = `c-${i.id}`;
                return (
                  <div key={i.id} className={`task${i.done ? ' is-done' : ''}`}>
                    <form action={C.toggleChecklistItem}><Hid eventId={e.id} tab="checklist" id={i.id} extra={{ phase }} /><button className={`check${i.done ? ' on' : ''}`} aria-label={i.done ? 'Mark as not done' : 'Mark as done'}>{i.done ? '✓' : ''}</button></form>
                    <input form={fid} name="item" defaultValue={i.item} className="task-title" aria-label="Item" />
                    <IconSelect kind="status" form={fid} name="status" defaultValue={i.status} options={TASK_STATUS} label="Status" />
                    <input form={fid} type="hidden" name="section" value={i.section} />
                    <span className="dep who-in" title="Managed by"><Person /><input form={fid} name="owner" defaultValue={i.owner} placeholder="Managed by" aria-label="Managed by" className="task-dep" /></span>
                    <form id={fid} action={C.updateChecklistItem}><Hid eventId={e.id} tab="checklist" id={i.id} extra={{ phase }} /><button className="small secondary ib" aria-label="Save item" title="Save item"><Save /></button></form>
                    <form action={C.deleteChecklistItem}><Hid eventId={e.id} tab="checklist" id={i.id} extra={{ phase }} /><button className="small danger ib" aria-label="Remove item" title="Remove item"><Trash /></button></form>
                  </div>
                );
              })}
            </section>
          ))}
          <datalist id="sections">{sectionNames.map((n) => <option key={n} value={n} />)}</datalist>

          <form action={C.addChecklistItem} className="card">
            <h2>Add to &ldquo;{label(phase)}&rdquo;</h2>
            <Hid eventId={e.id} tab="checklist" extra={{ phase }} />
            <div className="form-grid">
              <div><label htmlFor="ck_item">Item</label><input id="ck_item" name="item" required maxLength={300} /></div>
              <div><label htmlFor="ck_section">Section</label><input id="ck_section" name="section" list="sections" placeholder="e.g. Registration desk" /></div>
              <div><label htmlFor="ck_owner">Managed by</label><input id="ck_owner" name="owner" placeholder="Who will manage it" /></div>
              <div><label htmlFor="ck_status">Status</label><select id="ck_status" name="status" defaultValue="pending">{TASK_STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            </div>
            <button>Add item</button>
          </form>
        </>
      )}
      {canTemplate && items.length > 0 ? <TemplateCard event={e} tab="checklist" /> : null}
    </EventFrame>
  );
}
