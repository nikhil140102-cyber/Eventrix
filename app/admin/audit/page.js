import Dash from '@/components/Dash.js';
import { PageHead } from '@/components/ui.js';
import { guard } from '@/lib/guard.js';
import { db } from '@/lib/db.js';
import { fmt } from '@/lib/format.js';

export const dynamic = 'force-dynamic';

export default async function AuditPage() {
  await guard('audit.view');
  const rows = await db.rows(`select a.*, u.email as actor from audit_log a left join users u on u.id = a.actor_id order by a.created_at desc limit 200`);
  return (
    <Dash active="audit">
      <PageHead title="Audit log" sub="The latest 200 changes: who did what, and when." />
      <div className="card tight">
        <table className="tbl-pad"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><td className="small nowrap">{fmt(r.created_at)}</td><td>{r.actor || 'System'}</td><td><b>{r.action}</b></td><td className="muted small">{r.entity} {JSON.stringify(r.detail) !== '{}' ? JSON.stringify(r.detail) : ''}</td></tr>)}</tbody></table>
      </div>
    </Dash>
  );
}
