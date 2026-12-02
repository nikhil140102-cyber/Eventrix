import Link from 'next/link';
import Dash from '@/components/Dash.js';
import { Alert, Badge, PageHead, Progress } from '@/components/ui.js';
import { createEvent, deleteTemplate } from '@/app/actions/admin.js';
import { guard } from '@/lib/guard.js';
import { can } from '@/lib/permissions.js';
import { db } from '@/lib/db.js';
import { fmt, FORMATS, formatLabel, formatOf } from '@/lib/format.js';
import { cleanSettings } from '@/lib/templates.js';
import NewEventForm from '@/components/NewEventForm.js';
import { KINDS } from '@/lib/features.js';

export const dynamic = 'force-dynamic';

export default async function EventsList({ searchParams }) {
  const sp = await searchParams;
  const user = await guard('event.edit', null);
  const events = await db.rows('select d.*, p.stages, p.tasks, p.done_tasks, ev.kind, ev.kind_other, ev.format from v_event_dashboard d join v_event_plan p on p.event_id = d.event_id join events ev on ev.id = d.event_id order by d.starts_at nulls last');
  const canCreate = await can(user.id, 'event.create');
  const templates = canCreate
    ? (await db.rows('select id, name, settings, updated_at from event_templates order by name')).map((t) => {
        const settings = cleanSettings(t.settings);
        const tasks = settings.plan.reduce((n, st) => n + st.tasks.length, 0);
        const kind = KINDS.find((k) => k.key === settings.kind);
        const type = settings.kind === 'other' && settings.kind_other ? settings.kind_other : (kind?.label || '').replace(/ \(.*\)$/, '');
        const summary = `${type} · ${formatLabel(settings.format).replace(/ \(.*\)$/, '')} · ${settings.plan.length} stage${settings.plan.length === 1 ? '' : 's'}, ${tasks} task${tasks === 1 ? '' : 's'} · ${settings.features.length} feature${settings.features.length === 1 ? '' : 's'}`;
        return { id: t.id, name: t.name, settings, summary, updated_at: t.updated_at };
      })
    : [];
  return (
    <Dash active="events">
      <PageHead title="Events" sub="Create an event, then work through its plan stage by stage.">{canCreate ? <a className="btn" href="#new" style={{ marginTop: 0 }}>+ New event</a> : null}</PageHead>
      <Alert error={sp.error} notice={sp.notice} />
      <div className="grid two">
        {events.map((e) => (
          <Link key={e.event_id} href={`/admin/events/${e.slug}`} style={{ color: 'inherit', textDecoration: 'none' }}>
            <div className="card hover flat">
              <div className="row between"><h2 style={{ margin: 0 }}>{e.title}</h2><Badge>{e.status}</Badge></div>
              <p className="muted small">{e.starts_at ? fmt(e.starts_at) : 'Date to be announced'}{` · ${formatLabel(e.format).replace(/ \(.*\)$/, '')}`}{e.kind === 'other' && e.kind_other ? ` · ${e.kind_other}` : ''}</p>
              <div className="row" style={{ gap: 22, margin: '12px 0' }}>
                <div><b className="big">{e.registrations}</b><div className="muted small">registered</div></div>
                <div><b className="big">{e.attended}</b><div className="muted small">checked in</div></div>
                <div><b className="big">{e.done_tasks}/{e.tasks}</b><div className="muted small">plan tasks</div></div>
              </div>
              {e.tasks ? <Progress value={e.done_tasks} max={e.tasks} /> : null}
            </div>
          </Link>
        ))}
      </div>
      {canCreate ? <NewEventForm action={createEvent} kinds={KINDS} formats={FORMATS} templates={templates.map((t) => ({ id: t.id, name: t.name, settings: t.settings }))} /> : null}
      {canCreate && templates.length > 0 ? (
        <div className="card tight">
          <div className="toolbar"><b>Saved templates</b><span className="muted small">To save one, open an event, go to its Setup tab and choose &quot;Save as a template&quot;.</span></div>
          <table className="tbl-pad sticky-first wide-tbl">
            <thead><tr><th>Name</th><th>What it holds</th><th>Saved</th><th>Actions</th></tr></thead>
            <tbody>
              {templates.map((t) => (
                <tr key={t.id}>
                  <td><b>{t.name}</b></td>
                  <td className="muted small">{t.summary}</td>
                  <td className="muted small">{fmt(t.updated_at)}</td>
                  <td><form action={deleteTemplate}><input type="hidden" name="id" value={t.id} /><button className="small danger">Delete</button></form></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Dash>
  );
}
